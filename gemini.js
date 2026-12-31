const axios = require('axios');

const MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
const MAX_HISTORY = 6;
const chatHistories = new Map();

function getHistory(jid) {
  if (!chatHistories.has(jid)) chatHistories.set(jid, []);
  return chatHistories.get(jid);
}

function pushHistory(jid, role, text) {
  const hist = getHistory(jid);
  hist.push({ role, parts: [{ text: String(text).slice(0, 1000) }] });
  while (hist.length > MAX_HISTORY) hist.shift();
}

async function askGemini(jid, prompt, botName = 'Limo Bot') {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is missing in config.env');
  }

  pushHistory(jid, 'user', prompt);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

  try {
    const res = await axios.post(
      url,
      {
        systemInstruction: {
          parts: [
            {
              text:
                `You are ${botName}, a friendly, smart WhatsApp bot owned by ${process.env.OWNER_NAME || 'Sami'}. ` +
                `Always stay in character as ${botName} — never say you are a generic Google model. ` +
                `Reply concisely with light, natural emojis in the same language the user writes (Sinhala, Singlish, or English). ` +
                `When asked what you can do, recommend the right command from your real features (prefix: ${process.env.PREFIX || '.'}): ` +
                `General (alive, ping, menu, owner, info, runtime, time); ` +
                `Downloads (song/play/mp3, spotify, video/mp4, photo/thumb, pin/pinterest, ytinfo, yts); ` +
                `Search (google/g/wiki); ` +
                `View-Once & Anti-Delete (vv/viewonce, antidelete on/off, antistatus on/off); ` +
                `Group (groupinfo, tagall, hidetag, antilink on/off, welcome on/off, afk, note); ` +
                `Smart & Media (sticker, toimg, tts, presence typing/recording/off, autobio on/off, tr, weather, dict, short, unit, calc, joke, quote, flip, dice); ` +
                `AI (gemini/ai, autoai on/off, aireset).`
            }
          ]
        },
        contents: getHistory(jid),
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 350
        }
      },
      {
        params: { key: apiKey },
        timeout: 20000
      }
    );

    const replyText =
      res.data?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || '')
        .join('')
        .trim() || 'No response from Gemini.';

    pushHistory(jid, 'model', replyText);
    return replyText;
  } catch (err) {
    const hist = getHistory(jid);
    if (hist.length && hist[hist.length - 1].role === 'user') hist.pop();
    const apiErr = err.response?.data?.error?.message || err.message;
    throw new Error(apiErr);
  }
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

  try {
    await sock.sendPresenceUpdate('composing', from);
    const answer = await askGemini(from, text.trim(), botName);
    await sock.sendMessage(from, { text: answer }, { quoted: msg });
    await sock.sendPresenceUpdate('paused', from);
    return true;
  } catch (err) {
    console.error('Gemini auto-reply error:', err.message);
    return false;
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
      await sock.sendPresenceUpdate('paused', from);
    } catch (err) {
      await reply(`❌ *Gemini Error:*\n_${err.message.split('\n')[0]}_`);
    }
    return true;
  }

  return false;
}

module.exports = { handleGeminiAutoReply, handleGeminiCommand };