const axios = require('axios');

let bioTimer = null;

function formatUptime(ms) {
  const min = Math.floor(ms / 60000) % 60;
  const hr = Math.floor(ms / 3600000) % 24;
  const day = Math.floor(ms / 86400000);
  return `${day}d ${hr}h ${min}m`;
}

function getSriLankaTimeShort() {
  return new Date().toLocaleTimeString('en-LK', {
    timeZone: 'Asia/Colombo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
}

function syncAutoBio(sock, db, startTime, botName = 'Limo Bot') {
  if (bioTimer) {
    clearInterval(bioTimer);
    bioTimer = null;
  }
  if (!db.autobio) return;

  const updateBio = async () => {
    try {
      const text = `🤖 ${botName} | ⏱️ ${formatUptime(Date.now() - startTime)} | 🕒 ${getSriLankaTimeShort()} LK`;
      await sock.updateProfileStatus(text);
    } catch (err) {
      console.error('AutoBio update error:', err.message);
    }
  };

  updateBio();
  bioTimer = setInterval(updateBio, 10 * 60 * 1000);
}

async function applyPresence(sock, from, db, isAudioReply = false) {
  const mode = db.presence || 'off';
  if (mode === 'off') return;
  try {
    const state = isAudioReply || mode === 'recording' ? 'recording' : 'composing';
    await sock.sendPresenceUpdate(state, from);
  } catch {
    // Ignore transient presence errors
  }
}

async function fetchTTSBuffer(text, lang = 'en') {
  const cleanText = String(text || '').trim().slice(0, 200);
  if (!cleanText) throw new Error('Text is empty.');
  const res = await axios.get('https://translate.google.com/translate_tts', {
    params: {
      ie: 'UTF-8',
      client: 'tw-ob',
      tl: lang,
      q: cleanText
    },
    responseType: 'arraybuffer',
    timeout: 15000,
    headers: { 'User-Agent': 'Mozilla/5.0' }
  });
  return Buffer.from(res.data);
}

async function handleSmartCommand({ sock, from, msg, reply, cmd, args, db, saveDB, startTime, botName }) {
  if (cmd === 'presence') {
    const opt = args.toLowerCase();
    if (opt === 'typing' || opt === 'recording' || opt === 'off') {
      db.presence = opt;
      saveDB(db);
      return reply(`✨ *Presence Indicator* set to: *${opt.toUpperCase()}*`);
    }
    return reply('💡 Usage:\n• *.presence typing*\n• *.presence recording*\n• *.presence off*');
  }

  if (cmd === 'autobio') {
    const opt = args.toLowerCase();
    if (opt === 'on') {
      db.autobio = true;
      saveDB(db);
      syncAutoBio(sock, db, startTime, botName);
      return reply('📝 *Auto-Bio* is now *ON* (updates every 10 minutes with uptime & Sri Lanka time).');
    }
    if (opt === 'off') {
      db.autobio = false;
      saveDB(db);
      syncAutoBio(sock, db, startTime, botName);
      return reply('📝 *Auto-Bio* is now *OFF*.');
    }
    return reply('💡 Usage: *.autobio on* or *.autobio off*');
  }

  if (cmd === 'tts') {
    if (!args) {
      return reply(
        '🗣️ *Text-to-Speech (TTS)*\n' +
        '━━━━━━━━━━━━━━━━\n' +
        '• *.tts Hello everyone* (English)\n' +
        '• *.tts si Kohomada* (Sinhala)\n' +
        '• *.tts ta Vanakkam* (Tamil)\n' +
        '_(Max 200 characters)_'
      );
    }

    const parts = args.trim().split(/\s+/);
    const knownLangs = new Set(['en', 'si', 'ta', 'hi', 'es', 'fr', 'de', 'ja', 'ko', 'ar', 'ru']);
    let lang = 'en';
    let text = args;
    if (parts.length > 1 && knownLangs.has(parts[0].toLowerCase())) {
      lang = parts[0].toLowerCase();
      text = parts.slice(1).join(' ');
    }

    try {
      await sock.sendPresenceUpdate('recording', from);
      const audioBuf = await fetchTTSBuffer(text, lang);
      await sock.sendMessage(from, {
        audio: audioBuf,
        mimetype: 'audio/mpeg',
        ptt: true
      }, { quoted: msg });
      await sock.sendPresenceUpdate('paused', from);
    } catch (err) {
      await reply(`❌ TTS failed: _${err.message.split('\n')[0]}_`);
    }
    return true;
  }

  return false;
}

module.exports = { syncAutoBio, applyPresence, handleSmartCommand };