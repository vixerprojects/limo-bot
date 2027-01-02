const fs = require('fs');
const path = require('path');
const https = require('https');
const axios = require('axios');
const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const { geminiPool } = require('./key_pool');

const STICKER_DIR = path.join(__dirname, 'stickers');
const COOLDOWN_MS = 5000; // Spam / bot-loop නවත්තන්න (තත්පර 5)
const MAX_AI_BYTES = 1.5 * 1024 * 1024; // RAM ඉතුරු කරන්න (1.5MB ට අඩු static stickers විතරක් AI එකට යවනවා)

const DEFAULT_MOODS = ['happy', 'sad', 'love', 'funny', 'angry', 'surprised', 'cute', 'default'];
const lastReplyMap = new Map();

const MODELS = [
  process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  ...(process.env.GEMINI_FALLBACK_MODELS || '')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean),
].filter((v, i, a) => a.indexOf(v) === i);

const geminiClient = axios.create({
  baseURL: 'https://generativelanguage.googleapis.com/v1beta/models',
  timeout: 15000,
  httpsAgent: new https.Agent({ keepAlive: true, maxSockets: 10 }),
});

function sanitizeMoodName(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 24);
}

function ensureStickerRoot() {
  if (!fs.existsSync(STICKER_DIR)) fs.mkdirSync(STICKER_DIR, { recursive: true });
}

function ensureMoodDir(mood = 'default') {
  ensureStickerRoot();
  const safeMood = sanitizeMoodName(mood) || 'default';
  const dir = path.join(STICKER_DIR, safeMood);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return { dir, mood: safeMood };
}

function getAvailableMoods() {
  ensureStickerRoot();
  const folders = fs
    .readdirSync(STICKER_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => sanitizeMoodName(d.name))
    .filter(Boolean);

  return [...new Set([...folders, ...DEFAULT_MOODS])];
}

function getStickersInMood(mood) {
  const safeMood = sanitizeMoodName(mood) || 'default';
  const dir = path.join(STICKER_DIR, safeMood);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.toLowerCase().endsWith('.webp'))
    .map((f) => path.join(dir, f));
}

function getAllSavedStickers() {
  const moods = getAvailableMoods();
  const all = [];
  for (const mood of moods) {
    all.push(...getStickersInMood(mood));
  }
  return all;
}

function pickStickerForMood(mood) {
  const exact = getStickersInMood(mood);
  if (exact.length) return exact[Math.floor(Math.random() * exact.length)];

  const fallbackDefault = getStickersInMood('default');
  if (fallbackDefault.length) return fallbackDefault[Math.floor(Math.random() * fallbackDefault.length)];

  const any = getAllSavedStickers();
  return any.length ? any[Math.floor(Math.random() * any.length)] : null;
}

function getQuotedStickerMessage(msg) {
  const ctx = msg.message?.extendedTextMessage?.contextInfo;
  if (!ctx?.quotedMessage?.stickerMessage) return null;
  return {
    key: {
      remoteJid: msg.key.remoteJid,
      id: ctx.stanzaId,
      participant: ctx.participant,
    },
    message: ctx.quotedMessage,
  };
}

function parseMoodFromAi(rawText, availableMoods) {
  const cleaned = String(rawText || '')
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();
  const parsed = JSON.parse(cleaned);
  const rawMood = sanitizeMoodName(parsed.mood || 'default');
  return availableMoods.includes(rawMood) ? rawMood : 'default';
}

async function detectStickerMoodWithGemini(buffer, availableMoods) {
  if (!geminiPool.size) return 'default';

  const base64Data = buffer.toString('base64');
  const body = {
    systemInstruction: {
      parts: [
        {
          text:
            `Look at this WhatsApp sticker and detect its emotion, intent, or meaning. ` +
            `Choose ONE mood strictly from this list: ${availableMoods.join(', ')}. ` +
            `Respond ONLY in valid JSON: {"mood":"<mood>"}`,
        },
      ],
    },
    contents: [
      {
        role: 'user',
        parts: [
          { text: 'Return the single best matching mood.' },
          { inlineData: { mimeType: 'image/webp', data: base64Data } },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.3,
      maxOutputTokens: 40,
      responseMimeType: 'application/json',
    },
  };

  for (const model of MODELS) {
    try {
      const rawText = await geminiPool.run(async (apiKey) => {
        const res = await geminiClient.post(`/${model}:generateContent`, body, {
          params: { key: apiKey },
        });
        return (
          res.data?.candidates?.[0]?.content?.parts
            ?.map((p) => p.text || '')
            .join('')
            .trim() || ''
        );
      });
      if (rawText) return parseMoodFromAi(rawText, availableMoods);
    } catch (err) {
      const status = err.response?.status;
      if (status === 429 || status === 503 || status === 404 || err.code === 'ECONNABORTED') {
        continue;
      }
      console.error('[Sticker Gemini Error]:', err.response?.data?.error?.message || err.message);
      break;
    }
  }
  return 'default';
}

// 1. Incoming sticker -> Sticker එකකින් විතරක් reply කරනවා (text කිසිවක් යවන්නේ නැහැ)
async function handleAutoSticker({ sock, msg, from, isGroup, db }) {
  if (msg.key.fromMe) return false;
  const stickerMeta = msg.message?.stickerMessage;
  if (!stickerMeta) return false;

  const isExplicitlyOff = db.autosticker?.[from] === false;
  const isOn = db.autosticker?.[from] === true;
  if (isGroup ? !isOn : isExplicitlyOff) return false;

  const now = Date.now();
  const lastTime = lastReplyMap.get(from) || 0;
  if (now - lastTime < COOLDOWN_MS) return true;

  // Saved stickers කිසිවක් නැත්නම් කිසිම reply එකක් යවන්නේ නැහැ
  if (!getAllSavedStickers().length) return true;

  lastReplyMap.set(from, now);

  try {
    const availableMoods = getAvailableMoods();
    let mood = 'default';
    const isAnimated = Boolean(stickerMeta.isAnimated);

    if (!isAnimated && geminiPool.size) {
      const inBuffer = await downloadMediaMessage(
        msg,
        'buffer',
        {},
        { logger: console, reuploadRequest: sock.updateMediaMessage }
      );
      if (inBuffer && inBuffer.length <= MAX_AI_BYTES) {
        mood = await detectStickerMoodWithGemini(inBuffer, availableMoods);
      }
    }

    const chosenStickerPath = pickStickerForMood(mood);
    if (chosenStickerPath) {
      const stickerBuf = fs.readFileSync(chosenStickerPath);
      await sock.sendMessage(from, { sticker: stickerBuf }, { quoted: msg });
    }
    return true;
  } catch (err) {
    console.error('[AutoSticker AI Error]:', err.message);
    return true;
  }
}

// 2. Commands (.autosticker on/off, .addsticker <any_mood>, .stickers)
async function handleStickerReplyCommand({
  sock,
  msg,
  from,
  sender,
  reply,
  cmd,
  args,
  db,
  saveDB,
  isBotOwner
}) {
  if (cmd === 'autosticker' || cmd === 'addsticker') {
    if (typeof isBotOwner === 'function' && !isBotOwner(msg, sender)) {
      return reply('🔒 මේ command එක පාවිච්චි කරන්න පුළුවන් *Bot Owner / Admin* ලට විතරයි.');
    }
  }

  // ... ඉතිරි if (cmd === 'autosticker') code එක එහෙමම තියන්න

  if (cmd === 'autosticker') {
    if (!db.autosticker) db.autosticker = {};
    const opt = String(args || '').trim().toLowerCase();

    if (opt === 'on') {
      const total = getAllSavedStickers().length;
      const moods = getAvailableMoods();
      db.autosticker[from] = true;
      saveDB(db);
      return reply(
        `🎀 *AI Auto Sticker* දැන් *ON* කරා! ✨\n` +
        `🧠 Gemini mood detection: *${geminiPool.size ? 'Active' : 'No API Key'}*\n` +
        `📦 Saved stickers: *${total}*\n\n` +
        `_Active moods: ${moods.join(', ')}_`
      );
    }

    if (opt === 'off') {
      db.autosticker[from] = false;
      saveDB(db);
      return reply('😴 *AI Auto Sticker* දැන් *OFF* කරා.');
    }

    return reply('💡 Usage: *.autosticker on* / *.autosticker off*');
  }

  if (cmd === 'addsticker') {
    const quoted = getQuotedStickerMessage(msg);
    if (!quoted) {
      return reply(
        `🥺 Sticker එකකට *reply* කරලා *.addsticker <mood>* කියලා එවන්න!\n` +
        `ඕනම අලුත් word එකක් දාන්න පුළුවන් (Ex: *.addsticker sleepy*, *.addsticker thanks*)`
      );
    }

    const reqMood = sanitizeMoodName(args) || 'default';

    try {
      const { dir, mood } = ensureMoodDir(reqMood);
      const buffer = await downloadMediaMessage(
        quoted,
        'buffer',
        {},
        { logger: console, reuploadRequest: sock.updateMediaMessage }
      );

      const fileName = `stk_${Date.now()}.webp`;
      fs.writeFileSync(path.join(dir, fileName), buffer);
      const moodCount = getStickersInMood(mood).length;

      return reply(
        `✅ *Sticker එක save වුණා!* 💕\n` +
        `🏷 Mood: *${mood}* (${moodCount} sticker${moodCount > 1 ? 's' : ''})`
      );
    } catch (err) {
      console.error('[AddSticker Error]:', err.message);
      return reply(`❌ *Sticker save කරන්න බැරි වුණා:*\n_${err.message}_`);
    }
  }

  if (cmd === 'stickers' || cmd === 'stickercount') {
    const moods = getAvailableMoods();
    const lines = moods
      .map((m) => ({ m, count: getStickersInMood(m).length }))
      .filter((item) => item.count > 0 || DEFAULT_MOODS.includes(item.m))
      .map((item) => `• *${item.m}*: ${item.count}`);
    return reply(`📦 *Saved Auto-Reply Stickers*\n━━━━━━━━━━━━━━━━\n${lines.join('\n')}`);
  }

  return false;
}

module.exports = { handleAutoSticker, handleStickerReplyCommand };

