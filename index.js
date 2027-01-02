const fs = require('fs');
const path = require('path');
const os = require('os');
const readline = require('readline');
const { execFile } = require('child_process');
const { promisify } = require('util');
const axios = require('axios');
const yts = require('yt-search');
const pino = require('pino');
const qrcode = require('qrcode-terminal');
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  downloadContentFromMessage,
  Browsers
} = require('@whiskeysockets/baileys');
const { handleDownloadCommand } = require('./downloader');
const { cacheIncomingMessage, handleAntiDelete, handleExtraCommand } = require('./extras');
const { handlePinterestCommand } = require('./pinterest');
const { handleSearchCommand } = require('./search');
const { handleGeminiAutoReply, handleGeminiCommand } = require('./gemini');
const { handleAdminCommand } = require('./admin');
const { handleSocialCommand } = require('./instagram');
const { handleTikTokCommand } = require('./tiktok');
const { getCloudMenu, getHelpMenu, sendTapMenu, handleTapMenuReply } = require('./cloud_menu');
const { handleExtrasCommand } = require('./extras_all');
const { handleExtrasMore } = require('./extras_more');
const { handleCloudFileCommand } = require('./cloud_files');
const { handleAutoSticker, handleStickerReplyCommand } = require('./autosticker');
const { handleAutoPhotoEdit } = require('./photo_editor');
const { handleQualityReply } = require('./replyStore');
const { handleQualityReply } = require('./replyStore');

process.on('unhandledRejection', (err) => {
  console.error('Handled rejection:', err?.message || err);
});
process.on('uncaughtException', (err) => {
  console.error('Handled exception:', err?.message || err);
});

if (fs.existsSync('./config.env')) require('dotenv').config({ path: './config.env' });

const execFileAsync = promisify(execFile);

const BOT_NAME = process.env.BOT_NAME || 'Limo Bot';
const OWNER_NAME = process.env.OWNER_NAME || 'Sami';
const PREFIX = process.env.PREFIX || '.';
const AUTO_VOICE = (process.env.AUTO_VOICE || 'true').toLowerCase() === 'true';
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || '';
const START_TIME = Date.now();

const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const VOICE_DIR = path.join(__dirname, 'VoiceClip');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

function loadDB() {
  try {
    if (fs.existsSync(DB_FILE)) return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch {}
  return { antilink: {}, welcome: {}, notes: {}, afk: {} };
}

function unwrapMessage(message) {
  let m = message;
  while (m) {
    if (m.ephemeralMessage?.message) {
      m = m.ephemeralMessage.message;
    } else if (m.viewOnceMessage?.message) {
      m = m.viewOnceMessage.message;
    } else if (m.viewOnceMessageV2?.message) {
      m = m.viewOnceMessageV2.message;
    } else if (m.viewOnceMessageV2Extension?.message) {
      m = m.viewOnceMessageV2Extension.message;
    } else {
      break;
    }
  }
  return m || {};
}

function normalizeNumber(num) {
  const digits = String(num || '').replace(/\D/g, '');
  if (digits.startsWith('0') && digits.length === 10) return '94' + digits.slice(1);
  return digits;
}

function isBotOwner(msg, sender) {
  if (msg.key?.fromMe) return true;
  const envOwners = (process.env.OWNER_NUMBER || '')
    .split(',')
    .map(normalizeNumber)
    .filter(Boolean);
  const dbAdmins = (db.admins || []).map(normalizeNumber).filter(Boolean);
  const owners = [...new Set([...envOwners, ...dbAdmins])];
  if (!owners.length) return false;

  const candidates = [
    sender,
    msg.key?.participantAlt,
    msg.key?.remoteJidAlt
  ].filter(Boolean);

  return candidates.some((jid) => owners.includes(normalizeNumber(jid.split('@')[0])));
}

let dbSaveTimer = null;
function saveDB(db) {
  if (dbSaveTimer) clearTimeout(dbSaveTimer);
  dbSaveTimer = setTimeout(() => {
    fs.promises.writeFile(DB_FILE, JSON.stringify(db, null, 2), 'utf8').catch(() => {});
  }, 800);
}

const db = loadDB();

const JOKES = [
  'Why do programmers prefer dark mode? Because light attracts bugs!',
  'Why did the developer go broke? Because he used up all his cache.',
  'There are 10 types of people: those who understand binary, and those who do not.',
  'Debugging: Being the detective in a crime movie where you are also the murderer.'
];

const QUOTES = [
  'Success is built one small consistent step at a time.',
  'Do something today that your future self will thank you for.',
  'Stay curious, keep building, and keep learning.',
  'Focus on progress, not perfection.'
];

function formatUptime(ms) {
  const sec = Math.floor(ms / 1000) % 60;
  const min = Math.floor(ms / 60000) % 60;
  const hr = Math.floor(ms / 3600000) % 24;
  const day = Math.floor(ms / 86400000);
  return `${day}d ${hr}h ${min}m ${sec}s`;
}

function getSriLankaTime() {
  return new Date().toLocaleString('en-LK', {
    timeZone: 'Asia/Colombo',
    dateStyle: 'medium',
    timeStyle: 'medium'
  });
}

function safeCalc(expr) {
  if (!/^[0-9+\-*/().\s%]+$/.test(expr)) return null;
  const result = Function(`"use strict"; return (${expr})`)();
  return Number.isFinite(result) ? result : null;
}

function convertUnit(val, from, to) {
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  const f = from.toLowerCase();
  const t = to.toLowerCase();
  if (f === 'km' && t === 'mi') return `${(n * 0.621371).toFixed(3)} mi`;
  if (f === 'mi' && t === 'km') return `${(n * 1.60934).toFixed(3)} km`;
  if (f === 'kg' && t === 'lb') return `${(n * 2.20462).toFixed(3)} lb`;
  if (f === 'lb' && t === 'kg') return `${(n * 0.453592).toFixed(3)} kg`;
  if (f === 'm' && t === 'ft') return `${(n * 3.28084).toFixed(3)} ft`;
  if (f === 'ft' && t === 'm') return `${(n * 0.3048).toFixed(3)} m`;
  if (f === 'cm' && t === 'in') return `${(n * 0.393701).toFixed(3)} in`;
  if (f === 'in' && t === 'cm') return `${(n * 2.54).toFixed(3)} cm`;
  if (f === 'c' && t === 'f') return `${((n * 9) / 5 + 32).toFixed(2)} °F`;
  if (f === 'f' && t === 'c') return `${(((n - 32) * 5) / 9).toFixed(2)} °C`;
  return null;
}

async function downloadMediaBuffer(mediaMsg, mediaType) {
  const stream = await downloadContentFromMessage(mediaMsg, mediaType);
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

let voiceCache = { time: 0, files: [] };
function getCachedVoiceFiles() {
  if (Date.now() - voiceCache.time < 30000 && voiceCache.files.length) return voiceCache.files;
  if (!fs.existsSync(VOICE_DIR)) return [];
  voiceCache = { time: Date.now(), files: fs.readdirSync(VOICE_DIR) };
  return voiceCache.files;
}

function getVoiceClip(text) {
  if (!AUTO_VOICE || db.autovoice === false || !fs.existsSync(VOICE_DIR)) return null;
  const clean = text.trim().toLowerCase();
  if (!clean || clean.length > 25) return null;
  const files = fs.readdirSync(VOICE_DIR);
  const match = files.find((f) => path.basename(f, path.extname(f)).toLowerCase() === clean && f.toLowerCase().endsWith('.mp3'));
  return match ? path.join(VOICE_DIR, match) : null;
}

function listVoiceClips() {
  if (!fs.existsSync(VOICE_DIR)) return [];
  const exts = ['.mp3', '.ogg', '.wav', '.m4a', '.opus'];
  return fs
    .readdirSync(VOICE_DIR)
    .filter((f) => exts.includes(path.extname(f).toLowerCase()))
    .sort();
}

// --- Auto-cleanup timer for stale Limo temp files (runs every 1 hour) ---
const TEMP_MAX_AGE_MS = 30 * 60 * 1000;
const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

function cleanOldTempFiles() {
  try {
    const tmpDir = os.tmpdir();
    const now = Date.now();
    const entries = fs.readdirSync(tmpDir);
    let removed = 0;

    for (const name of entries) {
      if (!name.startsWith('limo_')) continue;
      const fullPath = path.join(tmpDir, name);
      try {
        const stat = fs.statSync(fullPath);
        if (now - stat.mtimeMs > TEMP_MAX_AGE_MS) {
          fs.rmSync(fullPath, { recursive: true, force: true });
          removed++;
        }
      } catch {}
    }

    if (removed > 0) {
      console.log(`[Auto-Cleanup] Removed ${removed} old temp item(s)`);
    }
  } catch (err) {
    console.error('[Auto-Cleanup] Error:', err.message);
  }
}

setTimeout(cleanOldTempFiles, 2 * 60 * 1000).unref();
setInterval(cleanOldTempFiles, CLEANUP_INTERVAL_MS).unref();

// --- Auto QR -> Pairing Code Fallback Config ---
const USE_PAIRING_FIRST = (process.env.USE_PAIRING_CODE || 'false').toLowerCase() === 'true';
const MAX_QR_ATTEMPTS = Number(process.env.MAX_QR_ATTEMPTS || 3);
const MAX_UNREGISTERED_ERRORS = Number(process.env.MAX_UNREGISTERED_ERRORS || 2);

let authMode = USE_PAIRING_FIRST ? 'pairing' : 'qr';
let qrAttempts = 0;
let unregisteredErrors = 0;
let reconnectTimer = null;

function getConfiguredPairingNumber() {
  const raw = process.env.PAIRING_NUMBER || (process.env.OWNER_NUMBER || '').split(',')[0] || '';
  return normalizeNumber(raw);
}

function promptPairingNumber() {
  return new Promise((resolve) => {
    if (!process.stdin.isTTY) return resolve('');
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question('\n[Pairing] Enter WhatsApp number (e.g. 947XXXXXXXX): ', (ans) => {
      rl.close();
      resolve(normalizeNumber(ans));
    });
  });
}

async function resolvePairingNumber() {
  const fromEnv = getConfiguredPairingNumber();
  if (fromEnv) return fromEnv;
  return await promptPairingNumber();
}

function scheduleRestart(delayMs = 3000) {
  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    startLimoBot().catch((err) => console.error('[Restart Error]:', err?.message || err));
  }, delayMs);
}

function switchToPairingMode(reason) {
  if (authMode === 'pairing') return;
  authMode = 'pairing';
  qrAttempts = 0;
  console.log(`\n[Auth Fallback] Switching to Pairing Code mode! Reason: ${reason}`);
}

async function startLimoBot() {
  const { state, saveCreds } = await useMultiFileAuthState('./auth_info');
  const { version } = await fetchLatestBaileysVersion();

  const sock = makeWASocket({
    version,
    logger: pino({ level: 'silent' }),
    auth: state,
    browser: Browsers.ubuntu('Chrome'),
    printQRInTerminal: false
  });

  sock.ev.on('creds.update', saveCreds);

  let pairingRequested = false;

  async function triggerPairingCode() {
    if (pairingRequested || sock.authState.creds.registered) return;
    pairingRequested = true;

    const phone = await resolvePairingNumber();
    if (!phone) {
      console.error('[Pairing] No phone number found! Set PAIRING_NUMBER or OWNER_NUMBER in config.env');
      pairingRequested = false;
      return;
    }

    try {
      const code = await sock.requestPairingCode(phone);
      const formatted = code?.match(/.{1,4}/g)?.join('-') || code;
      console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
      console.log(`🔑 PAIRING CODE FOR +${phone}: ${formatted}`);
      console.log('WhatsApp -> Linked Devices -> Link a Device -> Link with phone number instead');
      console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
    } catch (err) {
      console.error('[Pairing Error]:', err?.message || err);
      pairingRequested = false;
    }
  }

  if (!sock.authState.creds.registered && authMode === 'pairing') {
    setTimeout(() => {
      triggerPairingCode().catch((err) => console.error('[Pairing Trigger Error]:', err?.message || err));
    }, 3000);
  }

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr && !sock.authState.creds.registered) {
      if (authMode === 'pairing') {
        triggerPairingCode();
      } else {
        qrAttempts++;
        console.log(`\nWhatsApp -> Linked Devices -> Link a Device -> Scan this QR (${qrAttempts}/${MAX_QR_ATTEMPTS}):\n`);
        try {
          qrcode.generate(qr, { small: true });
        } catch (err) {
          console.error('[QR Error]:', err?.message || err);
          switchToPairingMode('QR render failed');
          sock.end?.(new Error('Switch to pairing code'));
          scheduleRestart(2500);
          return;
        }

        if (qrAttempts >= MAX_QR_ATTEMPTS) {
          switchToPairingMode(`QR not scanned after ${MAX_QR_ATTEMPTS} attempts`);
          sock.end?.(new Error('Switch to pairing code'));
          scheduleRestart(2500);
          return;
        }
      }
    }

    if (connection === 'close') {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const reasonMsg = lastDisconnect?.error?.message || 'unknown';
      const isLoggedOut = statusCode === DisconnectReason.loggedOut;
      const isRestartRequired = statusCode === DisconnectReason.restartRequired;

      if (isLoggedOut) {
        console.log('[Auth] Logged out (401). Delete ./auth_info folder and restart to relink.');
        return;
      }

      if (!sock.authState.creds.registered && !isRestartRequired) {
        unregisteredErrors++;
        console.log(`[Connection] Unregistered disconnect (${statusCode || reasonMsg}) [${unregisteredErrors}/${MAX_UNREGISTERED_ERRORS}]`);
        if (authMode === 'qr' && unregisteredErrors >= MAX_UNREGISTERED_ERRORS) {
          switchToPairingMode(`Unexpected error/disconnect: ${statusCode || reasonMsg}`);
        }
      } else {
        console.log(`Connection closed (${statusCode || reasonMsg}). Reconnecting...`);
      }

      scheduleRestart(3000);
    } else if (connection === 'open') {
      qrAttempts = 0;
      unregisteredErrors = 0;
      authMode = 'qr';
      console.log(`${BOT_NAME} successfully connected to WhatsApp!`);
    }
  });

  sock.ev.on('group-participants.update', async (ev) => {
    try {
      if (!db.welcome[ev.id]) return;
      const meta = await sock.groupMetadata(ev.id);
      for (const participant of ev.participants) {
        const tag = `@${participant.split('@')[0]}`;
        if (ev.action === 'add') {
          await sock.sendMessage(ev.id, {
            text: `👋 Welcome ${tag} to *${meta.subject}*!`,
            mentions: [participant]
          });
        } else if (ev.action === 'remove') {
          await sock.sendMessage(ev.id, {
            text: `👋 Goodbye ${tag}!`,
            mentions: [participant]
          });
        }
      }
    } catch (err) {
      console.error('Welcome handler error:', err.message);
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const msg of messages) {
      handleSingleMessage(sock, msg).catch((err) => console.error('Msg error:', err.message));
    }
  });

  async function handleSingleMessage(sock, msg) {
    if (!msg?.message) return;
    if (await handleAntiDelete(sock, msg, db, BOT_NAME)) return;
    await cacheIncomingMessage(msg, db);
    if (msg.key.remoteJid === 'status@broadcast') return;

    const innerMsg = unwrapMessage(msg.message);
    const effectiveMsg = innerMsg === msg.message ? msg : { ...msg, message: innerMsg };

    const from = msg.key.remoteJid;
    const isGroup = from.endsWith('@g.us');
    const sender = msg.key.participant || msg.key.remoteJid;
    const text =
      innerMsg.conversation ||
      innerMsg.extendedTextMessage?.text ||
      innerMsg.imageMessage?.caption ||
      innerMsg.videoMessage?.caption ||
      '';

    const reply = (content, extra = {}) =>
      sock.sendMessage(from, { text: content, ...extra }, { quoted: msg });

    if (db.afk[sender] && !text.startsWith(`${PREFIX}afk`)) {
      delete db.afk[sender];
      saveDB(db);
      await reply('✨ Welcome back! Your AFK mode is now *OFF*.');
    }

    const mentioned = innerMsg.extendedTextMessage?.contextInfo?.mentionedJid || [];
    for (const jid of mentioned) {
      if (db.afk[jid]) {
        await reply(`💤 @${jid.split('@')[0]} is currently AFK.\n📝 Reason: ${db.afk[jid].reason}`, { mentions: [jid] });
      }
    }

    if (isGroup && db.antilink[from] && /chat\.whatsapp\.com\/[A-Za-z0-9]+/i.test(text) && !msg.key.fromMe) {
      try {
        const meta = await sock.groupMetadata(from);
        const admins = meta.participants.filter((p) => p.admin).map((p) => p.id);
        if (!admins.includes(sender)) {
          await sock.sendMessage(from, { delete: msg.key });
          await sock.sendMessage(from, {
            text: `🚫 @${sender.split('@')[0]}, group links are not allowed here!`,
            mentions: [sender]
          });
          return;
        }
      } catch (err) {
        console.error('Antilink error:', err.message);
      }
    }

    const isTap = await handleTapMenuReply(sock, from, effectiveMsg, {
      botName: BOT_NAME,
      prefix: PREFIX,
      startTime: START_TIME
    });
    if (isTap) return;
   if (await handleQualityReply(sock, effectiveMsg)) return;

    if (!text.startsWith(PREFIX)) {
      if (await handleAutoPhotoEdit({
        sock,
        msg: effectiveMsg,
        from,
        isGroup,
        db,
        downloadMedia: (m) => downloadMediaBuffer(m.message?.imageMessage || m, 'image')
      })) return;

      if (await handleAutoSticker({ sock, msg: effectiveMsg, from, isGroup, db })) return;

      const clipPath = getVoiceClip(text);
      if (clipPath) {
        await sock.sendMessage(from, {
          audio: fs.readFileSync(clipPath),
          mimetype: 'audio/mpeg',
          ptt: true
        }, { quoted: msg });
      }

      await handleGeminiAutoReply({
        sock,
        msg: effectiveMsg,
        from,
        text,
        isGroup,
        db,
        botName: BOT_NAME
      });
      return;
    }

    const parts = text.slice(PREFIX.length).trim().split(/\s+/);
    const cmd = (parts[0] || '').toLowerCase();
    const args = parts.slice(1).join(' ');
    const quoted = innerMsg.extendedTextMessage?.contextInfo?.quotedMessage;

    try {
      switch (cmd) {
        case 'alive':
        case 'hi':
          await reply(
            `🎀 *Hiii! ${BOT_NAME} is right here for you~* ✨\n━━━━━━\n💖 Owner: ${OWNER_NAME}\n⏱️ Awake for: ${formatUptime(Date.now() - START_TIME)}\n📖 Type *${PREFIX}menu* and see what I can do! 🌸`
          );
          break;

        case 'ping': {
          const t0 = Date.now();
          await reply(`⚡ *Pong!* Answered you in ${Date.now() - t0}ms~ 😊💕`);
          break;
        }

        case 'owner':
          await reply(`👤 *Owner:* ${OWNER_NAME}\n🤖 *Bot:* ${BOT_NAME}`);
          break;

        case 'runtime':
        case 'uptime':
          await reply(`⏱️ *${BOT_NAME} Uptime:* ${formatUptime(Date.now() - START_TIME)}`);
          break;

        case 'time':
          await reply(`🕒 *Sri Lanka Time:* ${getSriLankaTime()}`);
          break;

        case 'info': {
          const usedMb = (process.memoryUsage().rss / 1024 / 1024).toFixed(1);
          await reply(
            `📊 *${BOT_NAME} Info*\n━━━━━━━━\n• Node.js: ${process.version}\n• RAM Used: ${usedMb} MB\n• Uptime: ${formatUptime(Date.now() - START_TIME)}\n• Auto Voice: ${AUTO_VOICE ? 'ON' : 'OFF'}`
          );
          break;
        }

        case 'echo':
        case 'say':
          if (!args) return reply(`💡 Usage: ${PREFIX}${cmd} Hello`);
          await sock.sendMessage(from, { text: args });
          break;

        case 'calc': {
          if (!args) return reply(`💡 Usage: ${PREFIX}calc 25 * 4 + 10`);
          const res = safeCalc(args);
          if (res === null) return reply('❌ Invalid math expression.');
          await reply(`🧮 ${args} = *${res}*`);
          break;
        }

        case 'unit': {
          const m = args.match(/^([0-9.]+)\s+([a-zA-Z]+)\s+to\s+([a-zA-Z]+)$/);
          if (!m) return reply(`💡 Usage: ${PREFIX}unit 10 km to mi\nSupported: km/mi, kg/lb, m/ft, cm/in, c/f`);
          const out = convertUnit(m[1], m[2], m[3]);
          if (!out) return reply('❌ Unsupported unit pair. Try: km/mi, kg/lb, m/ft, cm/in, c/f');
          await reply(`📐 ${m[1]} ${m[2]} = *${out}*`);
          break;
        }

        case 'joke':
          await reply(`😂 ${JOKES[Math.floor(Math.random() * JOKES.length)]}`);
          break;

        case 'quote':
          await reply(`✨ "${QUOTES[Math.floor(Math.random() * QUOTES.length)]}"`);
          break;

        case 'flip':
          await reply(`🪙 Coin flip: *${Math.random() < 0.5 ? 'Heads' : 'Tails'}*`);
          break;

        case 'dice':
          await reply(`🎲 Dice rolled: *${Math.floor(Math.random() * 6) + 1}*`);
          break;

        case 'afk':
          db.afk[sender] = { reason: args || 'Busy right now', since: Date.now() };
          saveDB(db);
          await reply(`💤 AFK mode *ON*.\n📝 Reason: ${db.afk[sender].reason}`);
          break;

        case 'note': {
          const sub = (parts[1] || '').toLowerCase();
          const body = parts.slice(2).join(' ');
          if (!db.notes[from]) db.notes[from] = [];
          if (sub === 'add' && body) {
            db.notes[from].push(body);
            saveDB(db);
            await reply('✅ Note saved!');
          } else if (sub === 'list') {
            if (!db.notes[from].length) return reply('📭 No notes saved yet.');
            await reply('📝 *Saved Notes:*\n' + db.notes[from].map((n, i) => `${i + 1}. ${n}`).join('\n'));
          } else if (sub === 'clear') {
            db.notes[from] = [];
            saveDB(db);
            await reply('🗑️ All notes cleared.');
          } else {
            await reply(`💡 Usage:\n• ${PREFIX}note add <text>\n• ${PREFIX}note list\n• ${PREFIX}note clear`);
          }
          break;
        }

        case 'antilink': {
          if (!isGroup) return reply('❌ This command only works in groups.');
          if (args.toLowerCase() === 'on') {
            db.antilink[from] = true;
            saveDB(db);
            await reply('🛡️ Anti-link is now *ON* for this group.');
          } else if (args.toLowerCase() === 'off') {
            db.antilink[from] = false;
            saveDB(db);
            await reply('🛡️ Anti-link is now *OFF* for this group.');
          } else {
            await reply(`💡 Usage: ${PREFIX}antilink on / off`);
          }
          break;
        }

        case 'welcome': {
          if (!isGroup) return reply('❌ This command only works in groups.');
          if (args.toLowerCase() === 'on') {
            db.welcome[from] = true;
            saveDB(db);
            await reply('👋 Welcome/Goodbye messages are now *ON*.');
          } else if (args.toLowerCase() === 'off') {
            db.welcome[from] = false;
            saveDB(db);
            await reply('👋 Welcome/Goodbye messages are now *OFF*.');
          } else {
            await reply(`💡 Usage: ${PREFIX}welcome on / off`);
          }
          break;
        }

        case 'groupinfo': {
          if (!isGroup) return reply('❌ This command only works in groups.');
          const meta = await sock.groupMetadata(from);
          await reply(
            `👥 *Group Info*\n━━━━━━━━━━━━━━━━\n• Name: ${meta.subject}\n• Members: ${meta.participants.length}\n• Description: ${meta.desc || 'None'}`
          );
          break;
        }

        case 'tagall': {
          if (!isGroup) return reply('❌ This command only works in groups.');
          const meta = await sock.groupMetadata(from);
          const mentions = meta.participants.map((p) => p.id);
          const list = mentions.map((id) => `@${id.split('@')[0]}`).join('\n');
          await sock.sendMessage(from, { text: (args ? `${args}\n\n` : `📢 *${BOT_NAME} Tag All*\n\n`) + list, mentions }, { quoted: msg });
          break;
        }

        case 'hidetag': {
          if (!isGroup) return reply('❌ This command only works in groups.');
          const meta = await sock.groupMetadata(from);
          const mentions = meta.participants.map((p) => p.id);
          await sock.sendMessage(from, { text: args || `${BOT_NAME} notification`, mentions });
          break;
        }

        case 'tr': {
          const lang = parts[1];
          const trText = parts.slice(2).join(' ');
          if (!lang || !trText) return reply(`💡 Usage: ${PREFIX}tr si Hello friend\n(si = Sinhala, en = English, ta = Tamil)`);
          const { data } = await axios.get('https://api.mymemory.translated.net/get', {
            params: { q: trText, langpair: `autodetect|${lang}` },
            timeout: 10000
          });
          await reply(`🌐 ${data?.responseData?.translatedText || 'Translation failed.'}`);
          break;
        }

        case 'weather': {
          if (!args) return reply(`💡 Usage: ${PREFIX}weather Colombo`);
          const { data } = await axios.get(`https://wttr.in/${encodeURIComponent(args)}?format=j1`, { timeout: 10000 });
          const cur = data?.current_condition?.[0];
          if (!cur) return reply('❌ City not found.');
          await reply(
            `🌤️ *Weather in ${args}*\n━━━━━━━━━━━━━━━━\n• Temp: ${cur.temp_C}°C (feels ${cur.FeelsLikeC}°C)\n• Condition: ${cur.weatherDesc?.[0]?.value}\n• Humidity: ${cur.humidity}%\n• Wind: ${cur.windspeedKmph} km/h`
          );
          break;
        }

        case 'dict': {
          if (!args) return reply(`💡 Usage: ${PREFIX}dict hello`);
          const { data } = await axios.get(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(args)}`, { timeout: 10000 });
          const entry = data?.[0];
          const def = entry?.meanings?.[0]?.definitions?.[0]?.definition;
          const pos = entry?.meanings?.[0]?.partOfSpeech || '';
          if (!def) return reply('❌ Definition not found.');
          await reply(`📖 *${entry.word}* (${pos})\n${def}`);
          break;
        }

        case 'short': {
          if (!args || !/^https?:\/\//i.test(args)) return reply(`💡 Usage: ${PREFIX}short https://example.com`);
          const { data } = await axios.get(`https://tinyurl.com/api-create.php?url=${encodeURIComponent(args)}`, { timeout: 10000 });
          await reply(`🔗 Short URL: ${data}`);
          break;
        }

        case 'yts': {
          if (!args) return reply(`💡 Usage: ${PREFIX}yts <search query>`);
          const res = await yts(args);
          const videos = (res.videos || []).slice(0, 5);
          if (!videos.length) return reply('❌ No YouTube results found.');
          await reply('🔎 *YouTube Results:*\n\n' + videos.map((v, i) => `${i + 1}. *${v.title}* (${v.timestamp})\n${v.url}`).join('\n\n'));
          break;
        }

        case 'sticker':
        case 's': {
          const targetImg = innerMsg.imageMessage || quoted?.imageMessage;
          const targetVid = innerMsg.videoMessage || quoted?.videoMessage;
          if (!targetImg && !targetVid) return reply(`💡 Reply to an image or short video with *${PREFIX}sticker*`);
          const tmpIn = path.join(os.tmpdir(), `limo_in_${Date.now()}`);
          const tmpOut = path.join(os.tmpdir(), `limo_out_${Date.now()}.webp`);
          try {
            const buf = await downloadMediaBuffer(targetImg || targetVid, targetImg ? 'image' : 'video');
            fs.writeFileSync(tmpIn, buf);
            await execFileAsync('ffmpeg', [
              '-y', '-i', tmpIn,
              '-vf', 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000',
              '-vcodec', 'libwebp', '-lossless', '1', '-loop', '0', '-an', '-vsync', '0',
              tmpOut
            ]);
            await sock.sendMessage(from, { sticker: fs.readFileSync(tmpOut) }, { quoted: msg });
          } catch (e) {
            await reply('⚠️ Sticker failed. Make sure `ffmpeg` is installed on the server.');
          } finally {
            if (fs.existsSync(tmpIn)) fs.unlinkSync(tmpIn);
            if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
          }
          break;
        }

        case 'toimg': {
          const targetSticker = quoted?.stickerMessage;
          if (!targetSticker) return reply(`💡 Reply to a static sticker with *${PREFIX}toimg*`);
          const tmpIn = path.join(os.tmpdir(), `limo_st_${Date.now()}.webp`);
          const tmpOut = path.join(os.tmpdir(), `limo_img_${Date.now()}.png`);
          try {
            const buf = await downloadMediaBuffer(targetSticker, 'sticker');
            fs.writeFileSync(tmpIn, buf);
            await execFileAsync('ffmpeg', ['-y', '-i', tmpIn, tmpOut]);
            await sock.sendMessage(from, { image: fs.readFileSync(tmpOut), caption: `🖼️ Converted by *${BOT_NAME}*` }, { quoted: msg });
          } catch (e) {
            await reply('⚠️ Conversion failed. Make sure `ffmpeg` is installed on the server.');
          } finally {
            if (fs.existsSync(tmpIn)) fs.unlinkSync(tmpIn);
            if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
          }
          break;
        }

        case 'song':
        case 'play':
        case 'spotify':
        case 'mp3':
        case 'yta':
        case 'video':
        case 'mp4':
        case 'ytv':
        case 'photo':
        case 'img':
        case 'thumb':
        case 'ytinfo':
          await handleDownloadCommand({ sock, from, msg: effectiveMsg, reply, cmd, args, botName: BOT_NAME });
          break;

        case 'vv':
        case 'viewonce':
        case 'antidelete':
        case 'antistatus':
          await handleExtraCommand({ sock, from, msg: effectiveMsg, reply, cmd, args, db, saveDB, botName: BOT_NAME });
          break;

        case 'pin':
        case 'pinterest':
          await handlePinterestCommand({ sock, from, msg: effectiveMsg, reply, args, botName: BOT_NAME });
          break;

        case 'google':
        case 'g':
        case 'wiki':
          await handleSearchCommand({ sock, from, msg: effectiveMsg, reply, args, botName: BOT_NAME });
          break;

        case 'autosticker':
        case 'addsticker':
        case 'stickers':
        case 'stickercount':
          await handleStickerReplyCommand({
            sock,
            msg: effectiveMsg,
            from,
            sender,
            reply,
            cmd,
            args,
            db,
            saveDB,
            isBotOwner
          });
          break;

        case 'gemini':
        case 'ai':
        case 'autoai':
        case 'aireset':
          await handleGeminiCommand({
            sock,
            from,
            msg: effectiveMsg,
            sender,
            reply,
            cmd,
            args,
            db,
            saveDB,
            isBotOwner,
            botName: BOT_NAME
          });
          break;

        case 'vs99': {
          if (!isBotOwner(msg, sender)) {
            console.log('vs99 denied for:', sender);
            break;
          }

          const clips = listVoiceClips();
          if (!clips.length) {
            await reply('📭 *VoiceClip* folder එකේ දැනට voice clips නැහැ.');
            break;
          }

          if (!args) {
            const lines = clips.map((f, i) => `${i + 1}. ${path.basename(f, path.extname(f))}`);
            await reply(
              `🔒 *Voice Clips (${clips.length})*\n` +
              `━━━━━━━━━━━━━━━━\n` +
              `${lines.join('\n')}\n\n` +
              `▶️ Play: *${PREFIX}vs99 <number හෝ name>*`
            );
            break;
          }

          const idx = parseInt(args, 10);
          let file;
          if (!Number.isNaN(idx) && String(idx) === args.trim()) {
            file = clips[idx - 1];
          } else {
            const q = args.trim().toLowerCase();
            file = clips.find((f) => path.basename(f, path.extname(f)).toLowerCase() === q);
          }

          if (!file) {
            await reply(`❌ "${args}" කියන voice clip එක හම්බුනේ නැහැ.`);
            break;
          }

          const ext = path.extname(file).toLowerCase();
          const mimeMap = {
            '.mp3': 'audio/mpeg',
            '.ogg': 'audio/ogg; codecs=opus',
            '.opus': 'audio/ogg; codecs=opus',
            '.wav': 'audio/wav',
            '.m4a': 'audio/mp4'
          };
          await sock.sendMessage(
            from,
            {
              audio: fs.readFileSync(path.join(VOICE_DIR, file)),
              mimetype: mimeMap[ext] || 'audio/mpeg',
              ptt: true
            },
            { quoted: msg }
          );
          break;
        }

        case 'admin':
        case 'panel':
          await handleAdminCommand({
            sock,
            from,
            msg: effectiveMsg,
            sender,
            reply,
            cmd,
            args,
            db,
            saveDB,
            isBotOwner,
            normalizeNumber,
            startTime: START_TIME,
            botName: BOT_NAME,
            prefix: PREFIX
          });
          break;

        case 'menu':
          await sock.sendMessage(
            from,
            {
              text: getHelpMenu(args, { botName: BOT_NAME, prefix: PREFIX, startTime: START_TIME }) +
                `\n\n📌 *Categories:*\n` +
                `• *${PREFIX}dlmn*  • *${PREFIX}musicdl*  • *${PREFIX}socialdl*  • *${PREFIX}filedl*\n` +
                `• *${PREFIX}mediamn*  • *${PREFIX}automn*  • *${PREFIX}infomn*  • *${PREFIX}toolsmn*  • *${PREFIX}mainmn*\n\n` +
                `Send .help1 for downloader✨\n` +
                `Send .help2 for System and privacy🎐\n` +
                `Send .help3 for AI and search Etc.🎀\n` +
                `\n` +
                `Ummaaaaa❤️😘`
            },
            { quoted: msg }
          );
          break;

        case 'help':
          await sock.sendMessage(
            from,
            {
              text: getHelpMenu(args, { botName: BOT_NAME, prefix: PREFIX, startTime: START_TIME })
            },
            { quoted: msg }
          );
          break;

        case 'help1':
          await sock.sendMessage(
            from,
            {
              text: getHelpMenu('1', { botName: BOT_NAME, prefix: PREFIX, startTime: START_TIME })
            },
            { quoted: msg }
          );
          break;

        case 'help2':
          await sock.sendMessage(
            from,
            {
              text: getHelpMenu('2', { botName: BOT_NAME, prefix: PREFIX, startTime: START_TIME })
            },
            { quoted: msg }
          );
          break;

        case 'help3':
          await sock.sendMessage(
            from,
            {
              text: getHelpMenu('3', { botName: BOT_NAME, prefix: PREFIX, startTime: START_TIME })
            },
            { quoted: msg }
          );
          break;

        case 'mainmn':
        case 'dlmn':
        case 'socialdl':
        case 'musicdl':
        case 'filedl':
        case 'infomn':
        case 'toolsmn':
        case 'groupmn':
        case 'mediamn':
        case 'automn':
        case 'callsmn': {
          const menuText = getCloudMenu(cmd, {
            botName: BOT_NAME,
            prefix: PREFIX,
            startTime: START_TIME
          });
          if (menuText) await sock.sendMessage(from, { text: menuText }, { quoted: msg });
          break;
        }

        case 'ig':
        case 'insta':
        case 'instagram':
        case 'fb':
        case 'facebook':
        case 'fbvideo':
        case 'threads':
        case 'thread':
        case 'th':
        case 'reddit':
        case 'rd':
        case 'story':
        case 'igstory':
        case 'stories':

          await handleSocialCommand({ sock, from, msg: effectiveMsg, reply, cmd, args, botName: BOT_NAME });
          break;

        case 'tt':
        case 'tiktok':
          await handleTikTokCommand({ sock, from, msg: effectiveMsg, reply, cmd, args, botName: BOT_NAME });
          break;

        case 'mediafire':
        case 'mf':
        case 'gdrive':
        case 'gd':
        case 'drive':
        case 'pixeldrain':
        case 'pd':
        case 'catbox':
          await handleCloudFileCommand({ sock, from, msg: effectiveMsg, reply, cmd, args, botName: BOT_NAME });
          break;

        default: {
          const handledMore = await handleExtrasMore({
            sock,
            from,
            msg: effectiveMsg,
            reply,
            cmd,
            args,
            db: typeof db !== 'undefined' ? db : undefined,
            saveDB: typeof saveDB !== 'undefined' ? saveDB : undefined,
            startTime: START_TIME,
            botName: typeof BOT_NAME !== 'undefined' ? BOT_NAME : 'Limo Bot',
            prefix: typeof PREFIX !== 'undefined' ? PREFIX : '.',
          });
          if (!handledMore) {
            await handleExtrasCommand({ sock, from, msg: effectiveMsg, reply, cmd, args });
          }
          break;
        }
      }
    } catch (err) {
      console.error('Command error:', err.message);
      await reply(`❌ Error: ${err.message}`);
    }
  }
}

startLimoBot().catch((err) => console.error('[Startup Error]:', err?.message || err));
