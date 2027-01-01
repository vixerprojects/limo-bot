const { downloadContentFromMessage } = require('@whiskeysockets/baileys');

const MAX_MSG_CACHE = 250;
const MAX_STATUS_CACHE = 30;
const MAX_VO_CACHE = 40;
const MAX_MEDIA_BYTES = 5 * 1024 * 1024;

const msgCache = new Map();
const statusCache = new Map();
const viewOnceCache = new Map();

function pruneMap(map, limit) {
  while (map.size > limit) {
    const firstKey = map.keys().next().value;
    map.delete(firstKey);
  }
}

async function downloadBuffer(mediaMsg, type) {
  const stream = await downloadContentFromMessage(mediaMsg, type);
  const chunks = [];
  let total = 0;
  for await (const chunk of stream) {
    total += chunk.length;
    if (total > MAX_MEDIA_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function unwrapMessage(m) {
  let cur = m;
  for (let i = 0; i < 5 && cur; i++) {
    if (cur.ephemeralMessage?.message) {
      cur = cur.ephemeralMessage.message;
    } else if (cur.deviceSentMessage?.message) {
      cur = cur.deviceSentMessage.message;
    } else if (cur.documentWithCaptionMessage?.message) {
      cur = cur.documentWithCaptionMessage.message;
    } else {
      break;
    }
  }
  return cur;
}

function unwrapViewOnce(m) {
  const cur = unwrapMessage(m);
  if (!cur) return null;
  if (cur.viewOnceMessageV2?.message) return unwrapMessage(cur.viewOnceMessageV2.message);
  if (cur.viewOnceMessageV2Extension?.message) return unwrapMessage(cur.viewOnceMessageV2Extension.message);
  if (cur.viewOnceMessage?.message) return unwrapMessage(cur.viewOnceMessage.message);
  if (cur.imageMessage?.viewOnce || cur.videoMessage?.viewOnce || cur.audioMessage?.viewOnce) return cur;
  return null;
}

function extractContent(m) {
  if (!m) return { text: '', mediaType: null, mediaMsg: null };
  const text =
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    '';
  if (m.imageMessage) return { text, mediaType: 'image', mediaMsg: m.imageMessage };
  if (m.videoMessage) return { text, mediaType: 'video', mediaMsg: m.videoMessage };
  if (m.audioMessage) return { text, mediaType: 'audio', mediaMsg: m.audioMessage };
  return { text, mediaType: null, mediaMsg: null };
}

async function cacheIncomingMessage(msg, db) {
  if (!msg.message || !msg.key?.id) return;
  const from = msg.key.remoteJid;
  const sender = msg.key.participant || msg.key.remoteJid;
  const isStatus = from === 'status@broadcast';

  if (msg.message.protocolMessage?.type === 0) return;

  // Cache incoming View-Once messages while mediaKey is still intact!
  const vo = unwrapViewOnce(msg.message);
  if (vo) {
    const voMsg = vo.imageMessage || vo.videoMessage;
    const voType = vo.imageMessage ? 'image' : vo.videoMessage ? 'video' : null;
    if (voMsg && voType && voMsg.mediaKey && voMsg.mediaKey.length > 0) {
      let voBuf = null;
      try {
        voBuf = await downloadBuffer(voMsg, voType);
      } catch {
        voBuf = null;
      }
      viewOnceCache.set(msg.key.id, {
        mediaMsg: voMsg,
        mediaType: voType,
        caption: voMsg.caption || '',
        buffer: voBuf
      });
      pruneMap(viewOnceCache, MAX_VO_CACHE);
    }
  }

  const { text, mediaType, mediaMsg } = extractContent(msg.message);
  if (!text && !mediaMsg) return;

  const record = {
    id: msg.key.id,
    from,
    sender,
    text,
    mediaType,
    mimetype: mediaMsg?.mimetype || null,
    buffer: null,
    timestamp: Date.now()
  };

  const shouldCacheMedia =
    (isStatus && db.antistatus) || (!isStatus && db.antidelete?.[from]);

  if (shouldCacheMedia && mediaMsg && (mediaType === 'image' || mediaType === 'video')) {
    try {
      record.buffer = await downloadBuffer(mediaMsg, mediaType);
    } catch {
      record.buffer = null;
    }
  }

  if (isStatus) {
    statusCache.set(msg.key.id, record);
    pruneMap(statusCache, MAX_STATUS_CACHE);
  } else {
    msgCache.set(msg.key.id, record);
    pruneMap(msgCache, MAX_MSG_CACHE);
  }
}

async function handleAntiDelete(sock, msg, db, botName = 'Limo Bot') {
  const proto = msg.message?.protocolMessage;
  if (!proto || proto.type !== 0 || !proto.key?.id) return false;

  const targetId = proto.key.id;
  const targetFrom = proto.key.remoteJid;
  const isStatus = targetFrom === 'status@broadcast';

  if (isStatus) {
    if (!db.antistatus) return false;
    const saved = statusCache.get(targetId);
    if (!saved) return false;
    const ownerJid = sock.user?.id?.replace(/:.*@/, '@');
    if (!ownerJid) return false;

    const header =
      `👁️ *Anti-Delete Status*\n` +
      `━━━━━━━━━━━━━━━━\n` +
      `👤 From: @${saved.sender.split('@')[0]}\n` +
      (saved.text ? `📝 Caption: ${saved.text}\n` : '') +
      `✨ Recovered by *${botName}*`;

    if (saved.buffer && saved.mediaType === 'image') {
      await sock.sendMessage(ownerJid, { image: saved.buffer, caption: header, mentions: [saved.sender] });
    } else if (saved.buffer && saved.mediaType === 'video') {
      await sock.sendMessage(ownerJid, { video: saved.buffer, caption: header, mentions: [saved.sender] });
    } else {
      await sock.sendMessage(ownerJid, { text: header, mentions: [saved.sender] });
    }
    return true;
  }

  if (!db.antidelete?.[targetFrom]) return false;
  const saved = msgCache.get(targetId);
  if (!saved || saved.sender === sock.user?.id) return false;

  const header =
    `🗑️ *Anti-Delete Message*\n` +
    `━━━━━━━━━━━━━━━━\n` +
    `👤 Sender: @${saved.sender.split('@')[0]}\n` +
    (saved.text ? `💬 Message: ${saved.text}\n` : '') +
    `✨ Recovered by *${botName}*`;

  if (saved.buffer && saved.mediaType === 'image') {
    await sock.sendMessage(targetFrom, { image: saved.buffer, caption: header, mentions: [saved.sender] });
  } else if (saved.buffer && saved.mediaType === 'video') {
    await sock.sendMessage(targetFrom, { video: saved.buffer, caption: header, mentions: [saved.sender] });
  } else {
    await sock.sendMessage(targetFrom, { text: header, mentions: [saved.sender] });
  }
  return true;
}

async function handleExtraCommand({ sock, from, msg, reply, cmd, args, db, saveDB, botName }) {
  if (cmd === 'vv' || cmd === 'viewonce') {
    const ctx = msg.message.extendedTextMessage?.contextInfo;
    const stanzaId = ctx?.stanzaId;
    const quoted = ctx?.quotedMessage;

    let voEntry = stanzaId ? viewOnceCache.get(stanzaId) : null;
    let mediaMsg = voEntry?.mediaMsg || null;
    let mediaType = voEntry?.mediaType || null;
    let captionText = voEntry?.caption || '';
    let buffer = voEntry?.buffer || null;

    if (!buffer && !mediaMsg) {
      const unwrapped = unwrapViewOnce(quoted);
      if (!unwrapped) {
        return reply('💡 Reply to an *unopened View-Once* photo or video with *.vv*');
      }
      mediaMsg = unwrapped.imageMessage || unwrapped.videoMessage;
      mediaType = unwrapped.imageMessage ? 'image' : unwrapped.videoMessage ? 'video' : null;
      captionText = mediaMsg?.caption || '';
    }

    if (!buffer && (!mediaMsg?.mediaKey || mediaMsg.mediaKey.length === 0)) {
      return reply(
        '⚠️ *Cannot extract this View-Once*\n' +
        '━━━━━━━━━━━━━━━━\n' +
        'WhatsApp removed the `mediaKey` (already opened, expired, or sent before the bot was running).\n' +
        'Try replying to a *new* View-Once before opening it on your phone!'
      );
    }

    await reply('🔓 *Extracting View-Once media...*');
    try {
      if (!buffer) {
        const stream = await downloadContentFromMessage(mediaMsg, mediaType);
        const chunks = [];
        for await (const chunk of stream) chunks.push(chunk);
        buffer = Buffer.concat(chunks);
      }

      const caption =
        `👁️ *View-Once Exported*\n` +
        `━━━━━━━━━━━━━━━━\n` +
        (captionText ? `📝 ${captionText}\n` : '') +
        `✨ Exported by *${botName}*`;

      if (mediaType === 'image') {
        await sock.sendMessage(from, { image: buffer, caption }, { quoted: msg });
      } else {
        await sock.sendMessage(from, { video: buffer, caption }, { quoted: msg });
      }
    } catch (err) {
      await reply(`❌ Failed to export View-Once: _${err.message}_`);
    }
    return true;
  }

  if (cmd === 'antidelete') {
    if (!db.antidelete) db.antidelete = {};
    const opt = args.toLowerCase();
    if (opt === 'on') {
      db.antidelete[from] = true;
      saveDB(db);
      return reply('🛡️ *Anti-Delete Messages* is now *ON* in this chat.');
    }
    if (opt === 'off') {
      db.antidelete[from] = false;
      saveDB(db);
      return reply('🛡️ *Anti-Delete Messages* is now *OFF* in this chat.');
    }
    return reply('💡 Usage: *.antidelete on* or *.antidelete off*');
  }

  if (cmd === 'antistatus') {
    const opt = args.toLowerCase();
    if (opt === 'on') {
      db.antistatus = true;
      saveDB(db);
      return reply('👁️ *Anti-Delete Status* is now *ON* (recovered statuses are sent to your own chat).');
    }
    if (opt === 'off') {
      db.antistatus = false;
      saveDB(db);
      return reply('👁️ *Anti-Delete Status* is now *OFF*.');
    }
    return reply('💡 Usage: *.antistatus on* or *.antistatus off*');
  }

  return false;
}

module.exports = { cacheIncomingMessage, handleAntiDelete, handleExtraCommand };
