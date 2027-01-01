const https = require('https');
const axios = require('axios');

const MAX_HISTORY = 4;
const chatHistories = new Map();

const MODELS = [
  process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  ...(process.env.GEMINI_FALLBACK_MODELS || 'gemini-3.8-flash')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean)
].filter((v, i, a) => a.indexOf(v) === i);

const geminiClient = axios.create({
  baseURL: 'https://generativelanguage.googleapis.com/v1beta/models',
  timeout: 15000,
  httpsAgent: new https.Agent({ keepAlive: true, maxSockets: 10 })
});

const QUICK_REPLIES = {
  hi: 'Hey',
  hello: 'Heyy',
  hey: 'Hey! 😊',
  kohomada: ' fine😊 how are you?',
  mk: 'Nothing, are you?',
  'oya kawda': 'Mn Limoo',
  thanks: 'Welcome😊',
  'thank you': 'You’re welcome🙌',
  tnx: 'Welcome😊',
  bye: 'Bye👋 Passe katha karamu.',
  gm: 'Good Morning!',
  gn: 'Good Night🌙'
};

function getQuickReply(text) {
  const clean = text.trim().toLowerCase().replace(/[.!?]+$/g, '');
  return QUICK_REPLIES[clean] || null;
}

function getHistory(jid) {
  if (!chatHistories.has(jid)) chatHistories.set(jid, []);
  return chatHistories.get(jid);
}

function pushHistory(jid, role, text) {
  const hist = getHistory(jid);
  hist.push({ role, parts: [{ text: String(text).slice(0, 400) }] });
  while (hist.length > MAX_HISTORY) hist.shift();
}

async function askGemini(jid, prompt, botName = 'Limo Bot') {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is missing in config.env');
  }

  pushHistory(jid, 'user', prompt);
  const body = {
 systemInstruction: {
      parts: [
        {
          text:
            `You are 'limoo'. ` +
            `Chat naturally and casually like a friendly person in 1-3 short sentences using the user's language (Sinhala, Singlish, or English). ` +
            `Do NOT introduce yourself or mention your name unless the user asks who you are. ` +
            `Do NOT mention ${process.env.PREFIX || '.'}menu or suggest commands unless the user explicitly asks what you can do or asks for a specific tool (available: song/play/mp3, spotify, video/mp4, photo/thumb, pin, google/wiki, vv, antidelete, antistatus, sticker, toimg, tts, tr, weather, dict, calc).`
        }
      ]
    },
    contents: getHistory(jid),
    generationConfig: {
      temperature: 0.6,
      maxOutputTokens: 160
    }
  };

  let lastErr;
  for (const model of MODELS) {
    try {
      const res = await geminiClient.post(`/${model}:generateContent`, body, {
        params: { key: apiKey }
      });

      const replyText =
        res.data?.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || '')
          .join('')
          .trim() || 'No response from Gemini.';

      pushHistory(jid, 'model', replyText);
      return replyText;
    } catch (err) {
      lastErr = err.response?.data?.error?.message || err.message;
      const status = err.response?.status;
      if (status === 429 || status === 503 || status === 404 || err.code === 'ECONNABORTED') {
        continue;
      }
      break;
    }
  }

  const hist = getHistory(jid);
  if (hist.length && hist[hist.length - 1].role === 'user') hist.pop();
  throw new Error(lastErr || 'All Gemini models are busy right now.');
}

async function handleGeminiAutoReply({ sock, msg, from, text, isGroup, db, botName }) {
  if (!db.autoai?.[from]) return false;
  if (msg.key.fromMe) return false;
  if (!text || !text.trim()) return false;
  if (!process.env.GEMINI_API_KEY) return false;

  // In groups, only reply if the bot is tagged or replied to (prevents spam!)
  if (isGroup) {
    const botJid = sock.user?.id?.replace(/:.*@/, '@');
    const ctx = msg.message?.extendedTextMessage?.contextInfo;
    const mentioned = ctx?.mentionedJid || [];
    const repliedToBot = ctx?.participant && botJid && ctx.participant === botJid;
    const taggedBot = botJid && mentioned.includes(botJid);
    if (!repliedToBot && !taggedBot) return false;
  }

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
    const opt = args.toLowerCase();
    if (opt === 'on') {
      if (!process.env.GEMINI_API_KEY) {
        return reply('⚠️ First add `GEMINI_API_KEY=...` to `config.env` and restart the bot.');
      }
      db.autoai[from] = true;
      saveDB(db);
      return reply('🤖 *Gemini Auto-Reply* is now *ON* in this chat!\n_(In groups, tag or reply to me to trigger a reply.)_');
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
      return reply(
        `🤖 *${botName} Gemini AI*\n` +
        `━━━━━━━━━━━━━━━━\n` +
        `• *.gemini <question>* — Ask anything\n` +
        `• *.autoai on/off* — Auto-reply normal messages\n` +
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
