// gemini.js — Upgraded with Multi-Key Rotation, Low-RAM History Cap & Voice Note Support
const https = require('https');
const axios = require('axios');
const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const { geminiPool } = require('./key_pool');

const MAX_HISTORY = 4;
const MAX_CHATS = 60;
const MAX_AUDIO_BYTES = 4 * 1024 * 1024; // RAM ඉතුරු කරන්න (4MB limit)
const MAX_AUDIO_SECONDS = 60; // තත්පර 60 ට අඩු voice notes විතරක්
const chatHistories = new Map();

const MODELS = [
  process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  ...(process.env.GEMINI_FALLBACK_MODELS || '')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean),
].filter((v, i, a) => a.indexOf(v) === i);

const geminiClient = axios.create({
  baseURL: 'https://generativelanguage.googleapis.com/v1beta/models',
  timeout: 20000,
  httpsAgent: new https.Agent({ keepAlive: true, maxSockets: 10 }),
});

const LIMO_SYSTEM_PROMPT =
  `You are Limo, a sweet, friendly, and slightly playful girl WhatsApp assistant. ` +
  `Talk naturally like a close friend—keep replies short, cute, and helpful. ` +
  `Use light, fitting emojis at the end of short sentences (like 😁, 🤞💕, 🎀, 😊) without overdoing them. ` +
  `Never sound robotic or overly formal and use short replies. If the user writes or speaks in Sinhala, Singlish, or English, reply warmly in the same style. ` +
  `If something fails or you can't hear/do it, apologize sweetly and offer to help another way.`;

const QUICK_REPLIES = {
  hi: 'Hey',
  hello: 'Heyy',
  hey: 'Hey! 😊',
  kohomada: 'fine😊 how are you?',
  mk: 'Nothing, are you?',
  'oya kawda': 'Mn Limoo',
  thanks: 'Welcome😊',
  'thank you': 'You’re welcome🙌',
  tnx: 'Welcome😊',
  bye: 'Bye👋 Passe katha karamu.',
  gm: 'Good Morning!',
  gn: 'Good Night🌙',
};

function getQuickReply(text) {
  const clean = text.trim().toLowerCase().replace(/[.!?]+$/g, '');
  return QUICK_REPLIES[clean] || null;
}

function getHistory(jid) {
  if (!chatHistories.has(jid)) {
    if (chatHistories.size >= MAX_CHATS) {
      const oldest = chatHistories.keys().next().value;
      chatHistories.delete(oldest);
    }
    chatHistories.set(jid, []);
  }
  return chatHistories.get(jid);
}

function pushHistory(jid, role, text) {
  const hist = getHistory(jid);
  hist.push({ role, parts: [{ text: String(text).slice(0, 400) }] });
  while (hist.length > MAX_HISTORY) hist.shift();
}

function normalizeAudioMime(rawMime) {
  const clean = String(rawMime || 'audio/ogg')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (clean === 'audio/opus') return 'audio/ogg';
  const allowed = new Set([
    'audio/ogg',
    'audio/mpeg',
    'audio/mp3',
    'audio/mp4',
    'audio/m4a',
    'audio/aac',
    'audio/wav',
    'audio/flac',
    'audio/webm',
  ]);
  return allowed.has(clean) ? clean : 'audio/ogg';
}

async function runGeminiRequest(body) {
  let lastErr;
  for (const model of MODELS) {
    try {
      return await geminiPool.run(async (apiKey) => {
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
    } catch (err) {
      lastErr = err.response?.data?.error?.message || err.message;
      const status = err.response?.status;
      if (status === 429 || status === 503 || status === 404 || err.code === 'ECONNABORTED') {
        continue;
      }
      break;
    }
  }
  throw new Error(lastErr || 'All Gemini models/keys are busy right now.');
}

async function askGemini(jid, prompt) {
  if (!geminiPool.size) {
    throw new Error('Add GEMINI_KEYS=key1,key2 (or GEMINI_API_KEY) to config.env');
  }

  pushHistory(jid, 'user', prompt);
  const body = {
    systemInstruction: { parts: [{ text: LIMO_SYSTEM_PROMPT }] },
    contents: getHistory(jid),
    generationConfig: {
      temperature: 0.6,
      maxOutputTokens: 160,
    },
  };

  try {
    const replyText = (await runGeminiRequest(body)) || 'No response from Gemini.';
    pushHistory(jid, 'model', replyText);
    return replyText;
  } catch (err) {
    const hist = getHistory(jid);
    if (hist.length && hist[hist.length - 1].role === 'user') hist.pop();
    throw err;
  }
}

async function askGeminiWithVoice(jid, audioBuffer, mimeType) {
  if (!geminiPool.size) {
    throw new Error('Add GEMINI_KEYS=key1,key2 (or GEMINI_API_KEY) to config.env');
  }

  const base64Data = audioBuffer.toString('base64');
  const contents = [
    ...getHistory(jid),
    {
      role: 'user',
      parts: [
        {
          text:
            'Listen to this voice message (it may be in Sinhala, Singlish, or English). ' +
            'Return ONLY valid JSON: {"transcript":"<what user said>","reply":"<short sweet Limo reply in same language/style>"}',
        },
        {
          inlineData: {
            mimeType,
            data: base64Data,
          },
        },
      ],
    },
  ];

  const body = {
    systemInstruction: { parts: [{ text: LIMO_SYSTEM_PROMPT }] },
    contents,
    generationConfig: {
      temperature: 0.6,
      maxOutputTokens: 220,
      responseMimeType: 'application/json',
    },
  };

  const rawText = await runGeminiRequest(body);
  const cleaned = String(rawText || '')
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();

  let transcript = '';
  let replyText = '';
  try {
    const parsed = JSON.parse(cleaned);
    transcript = String(parsed.transcript || '').trim();
    replyText = String(parsed.reply || '').trim();
  } catch {
    replyText = cleaned;
  }

  if (!replyText) {
    replyText = '🥺 හඬ ටිකක් පැහැදිලි මදි, ආයෙත් කියන්න පුළුවන්ද?';
  }

  // Voice එකේ කියපු දේත් chat memory එකට save කරනවා
  pushHistory(jid, 'user', transcript ? `[Voice]: ${transcript}` : '[Voice message]');
  pushHistory(jid, 'model', replyText);
  return replyText;
}

async function handleGeminiAutoReply({ sock, msg, from, text, isGroup, db, botName }) {
  const isExplicitlyOff = db.autoai?.[from] === false;
  const isOn = db.autoai?.[from] === true;
  if (isGroup ? !isOn : isExplicitlyOff) return false;
  if (msg.key.fromMe) return false;
  if (!geminiPool.size) return false;

  const audioMeta = msg.message?.audioMessage;
  const hasText = Boolean(text && text.trim());
  const hasVoice = Boolean(audioMeta);
  if (!hasText && !hasVoice) return false;

  if (isGroup) {
    const botJid = sock.user?.id?.replace(/:.*@/, '@');
    const ctx = msg.message?.extendedTextMessage?.contextInfo;
    const mentioned = ctx?.mentionedJid || [];
    const repliedToBot = ctx?.participant && botJid && ctx.participant === botJid;
    const taggedBot = botJid && mentioned.includes(botJid);
    if (!repliedToBot && !taggedBot) return false;
  }

  // 1. Voice Note එකක් ආවොත්
  if (hasVoice) {
    const seconds = Number(audioMeta.seconds || 0);
    if (seconds > MAX_AUDIO_SECONDS) {
      await sock.sendMessage(
        from,
        { text: `🥺 Voice note එක ටිකක් දිගයි (${seconds}s). තත්පර ${MAX_AUDIO_SECONDS} ට අඩු එකක් එවන්නකෝ 💕` },
        { quoted: msg }
      );
      return true;
    }

    try {
      await sock.sendPresenceUpdate('composing', from);
      const audioBuffer = await downloadMediaMessage(
        msg,
        'buffer',
        {},
        { logger: console, reuploadRequest: sock.updateMediaMessage }
      );
      if (!audioBuffer || !audioBuffer.length || audioBuffer.length > MAX_AUDIO_BYTES) {
        return false;
      }

      const mimeType = normalizeAudioMime(audioMeta.mimetype);
      const answer = await askGeminiWithVoice(from, audioBuffer, mimeType);
      await sock.sendMessage(from, { text: answer }, { quoted: msg });
      return true;
    } catch (err) {
      console.error('Gemini voice auto-reply error:', err.message);
      return false;
    } finally {
      await sock.sendPresenceUpdate('paused', from).catch(() => {});
    }
  }

  // 2. Normal Text message එකක් ආවොත්
  const quick = getQuickReply(text);
  if (quick) {
    await sock.sendMessage(from, { text: quick }, { quoted: msg });
    return true;
  }

  try {
    await sock.sendPresenceUpdate('composing', from);
    const answer = await askGemini(from, text.trim(), botName);
    await sock.sendMessage(from, { text: answer }, { quoted: msg });
    return true;
  } catch (err) {
    console.error('Gemini auto-reply error:', err.message);
    return false;
  } finally {
    await sock.sendPresenceUpdate('paused', from).catch(() => {});
  }
}

async function handleGeminiCommand({ sock, from, msg, reply, cmd, args, db, saveDB, botName }) {
  if (cmd === 'autoai') {
    if (!db.autoai) db.autoai = {};
    const opt = String(args || '').toLowerCase();
    if (opt === 'on') {
      if (!geminiPool.size) {
        return reply('⚠️ First add `GEMINI_KEYS=key1,key2` (or `GEMINI_API_KEY=...`) to `config.env` and restart the bot.');
      }
      db.autoai[from] = true;
      saveDB(db);
      return reply('🤖 *Gemini Auto-Reply* is now *ON* (Text + Voice) in this chat!\n_(In groups, tag or reply to me to trigger a reply.)_');
    }
    if (opt === 'off') {
      db.autoai[from] = false;
      saveDB(db);
      return reply('🤖 *Gemini Auto-Reply* is now *OFF* in this chat.');
    }
    return reply('💡 Usage: *.autoai on* or *.autoai off*');
  }

  if (cmd === 'aireset') {
    chatHistories.delete(from);
    return reply('🧹 *Gemini conversation memory cleared* for this chat.');
  }

  if (cmd === 'gemini' || cmd === 'ai') {
    if (!args) {
      const kCount = geminiPool.size;
      return reply(
        `🤖 *${botName} Gemini AI*\n` +
        `━━━━━━━━━━━━━━━━\n` +
        `🔑 Active Key Pool: *${kCount}* key(s)\n` +
        `• *.gemini <question>* — Ask anything\n` +
        `• *.autoai on/off* — Auto-reply text & voice notes\n` +
        `• *.aireset* — Clear chat memory`
      );
    }
    try {
      await sock.sendPresenceUpdate('composing', from);
      const answer = await askGemini(from, args, botName);
      await reply(`🤖 ${answer}`);
    } catch (err) {
      await reply(`❌ *Gemini Error:*\n_${err.message.split('\n')[0]}_`);
    } finally {
      await sock.sendPresenceUpdate('paused', from).catch(() => {});
    }
    return true;
  }

  return false;
}

module.exports = { handleGeminiAutoReply, handleGeminiCommand };
