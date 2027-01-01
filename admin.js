const os = require('os');

function formatUptime(ms) {
  const sec = Math.floor(ms / 1000) % 60;
  const min = Math.floor(ms / 60000) % 60;
  const hr = Math.floor(ms / 3600000) % 24;
  const day = Math.floor(ms / 86400000);
  return `${day}d ${hr}h ${min}m ${sec}s`;
}

function getSecretCode() {
  return (process.env.ADMIN_CODE || 'VS99').trim().toLowerCase();
}

function badge(val) {
  return val ? '🟢 ON' : '🔴 OFF';
}

async function handleAdminCommand({
  sock,
  from,
  msg,
  sender,
  reply,
  cmd,
  args,
  db,
  saveDB,
  isBotOwner,
  normalizeNumber,
  startTime,
  botName,
  prefix
}) {
  if (cmd !== 'admin' && cmd !== 'panel') return false;

  const parts = args.trim().split(/\s+/).filter(Boolean);
  const first = (parts[0] || '').toLowerCase();
  const secret = getSecretCode();
  const isOwner = isBotOwner(msg, sender);

  if (!Array.isArray(db.admins)) db.admins = [];

  // Secret code bootstrap (works even if sender @lid isn't added yet!)
  if (first === secret) {
    const action = (parts[1] || '').toLowerCase();
    const quotedSender = msg.message?.extendedTextMessage?.contextInfo?.participant;

    // .admin VS99 me
    if (action === 'me') {
      const myId = sender.split('@')[0];
      if (!db.admins.includes(myId)) {
        db.admins.push(myId);
        saveDB(db);
      }
      await reply(`✅ Added you as *Bot Admin*!\n🆔 \`${myId}\`\n\nNow type *${prefix}admin* to open the panel.`);
      return true;
    }

    // Reply to someone + .admin VS99
    if (!action && quotedSender) {
      const qId = quotedSender.split('@')[0];
      if (!db.admins.includes(qId)) {
        db.admins.push(qId);
        saveDB(db);
      }
      await reply(`✅ Added replied user as *Bot Admin*!\n🆔 \`${qId}\``);
      return true;
    }

    // .admin VS99 <number>
    if (action && action !== 'list' && action !== 'del' && action !== 'remove') {
      const num = normalizeNumber(parts[1]);
      if (!num || num.length < 9) {
        await reply(`💡 Usage: *${prefix}admin ${secret.toUpperCase()} me* or *<number>*`);
        return true;
      }
      if (!db.admins.map(normalizeNumber).includes(num)) {
        db.admins.push(num);
        saveDB(db);
        await reply(`✅ *${num}* added as *Bot Admin*!`);
      } else {
        await reply(`ℹ️ *${num}* is already a Bot Admin.`);
      }
      return true;
    }
  } else if (!isOwner) {
    // Non-admin with wrong/no secret code -> silent ignore
    return true;
  }

  const subParts = first === secret ? parts.slice(1) : parts;
  const sub = (subParts[0] || '').toLowerCase();
  const val = subParts.slice(1).join(' ').trim();
  const valLow = val.toLowerCase();
  const activeName = db.botName || botName;
  const activePrefix = db.prefix || prefix;

  if (!sub || sub === 'panel' || sub === 'help') {
    const memMB = (process.memoryUsage().rss / 1024 / 1024).toFixed(1);
    const panel =
      `🛡️ *${activeName.toUpperCase()} — ADMIN PANEL*\n` +
      `━━━━━━━━━━━━━━━━\n` +
      `⏱️ Uptime: ${formatUptime(Date.now() - startTime)}\n` +
      `💾 RAM: ${memMB} MB | Node: ${process.version}\n` +
      `👥 Admins: ${db.admins.length}\n\n` +
      `*📊 Current Chat & Global Features*\n` +
      `• Gemini AI: ${badge(db.autoai?.[from])}\n` +
      `• Anti-Delete: ${badge(db.antidelete?.[from])}\n` +
      `• Anti-Status: ${badge(db.antistatus)}\n` +
      `• Anti-Link: ${badge(db.antilink?.[from])}\n` +
      `• Welcome: ${badge(db.welcome?.[from])}\n` +
      `• Auto-Bio: ${badge(db.autobio)}\n` +
      `• Presence: *${db.presence || 'off'}*\n` +
      `• Auto-Voice: ${badge(db.autovoice !== false)}\n\n` +
      `*⚙️ Control Commands*\n` +
      `• ${activePrefix}admin ai on/off\n` +
      `• ${activePrefix}admin antidelete on/off\n` +
      `• ${activePrefix}admin antistatus on/off\n` +
      `• ${activePrefix}admin antilink on/off\n` +
      `• ${activePrefix}admin welcome on/off\n` +
      `• ${activePrefix}admin autobio on/off\n` +
      `• ${activePrefix}admin voice on/off\n` +
      `• ${activePrefix}admin presence typing/recording/off\n` +
      `• ${activePrefix}admin botname <name>\n` +
      `• ${activePrefix}admin admins\n` +
      `• ${activePrefix}admin add <number | me>\n` +
      `• ${activePrefix}admin del <number>\n` +
      `• ${activePrefix}admin restart`;
    await reply(panel);
    return true;
  }

  const toggleChat = async (key, label) => {
    if (!db[key]) db[key] = {};
    if (valLow === 'on') {
      db[key][from] = true;
      saveDB(db);
      await reply(`✅ *${label}* is now *ON* in this chat.`);
    } else if (valLow === 'off') {
      db[key][from] = false;
      saveDB(db);
      await reply(`🛑 *${label}* is now *OFF* in this chat.`);
    } else {
      await reply(`💡 Usage: *${activePrefix}admin ${sub} on* or *off*`);
    }
  };

  switch (sub) {
    case 'status': {
      const memMB = (process.memoryUsage().rss / 1024 / 1024).toFixed(1);
      const totalMem = (os.totalmem() / 1024 / 1024).toFixed(0);
      await reply(
        `📊 *${activeName} System Status*\n` +
        `━━━━━━━━━━━━━━━━\n` +
        `⏱️ Uptime: ${formatUptime(Date.now() - startTime)}\n` +
        `💾 Bot RAM: ${memMB} MB / ${totalMem} MB\n` +
        `🟢 Node: ${process.version}\n` +
        `👥 Saved Admins: ${db.admins.length}`
      );
      break;
    }

    case 'ai':
    case 'autoai':
      await toggleChat('autoai', 'Gemini Auto-Reply');
      break;

    case 'antidelete':
      await toggleChat('antidelete', 'Anti-Delete Messages');
      break;

    case 'antilink':
      await toggleChat('antilink', 'Anti-Link');
      break;

    case 'welcome':
      await toggleChat('welcome', 'Welcome Messages');
      break;

    case 'antistatus':
      if (valLow === 'on' || valLow === 'off') {
        db.antistatus = valLow === 'on';
        saveDB(db);
        await reply(`${db.antistatus ? '✅' : '🛑'} *Anti-Delete Status* is now *${valLow.toUpperCase()}*.`);
      } else {
        await reply(`💡 Usage: *${activePrefix}admin antistatus on/off*`);
      }
      break;

    case 'autobio':
      if (valLow === 'on' || valLow === 'off') {
        db.autobio = valLow === 'on';
        saveDB(db);
        await reply(`${db.autobio ? '✅' : '🛑'} *Auto-Bio* is now *${valLow.toUpperCase()}*.`);
      } else {
        await reply(`💡 Usage: *${activePrefix}admin autobio on/off*`);
      }
      break;

    case 'voice':
    case 'autovoice':
      if (valLow === 'on' || valLow === 'off') {
        db.autovoice = valLow === 'on';
        saveDB(db);
        await reply(`${db.autovoice ? '✅' : '🛑'} *Auto-Voice* is now *${valLow.toUpperCase()}*.`);
      } else {
        await reply(`💡 Usage: *${activePrefix}admin voice on/off*`);
      }
      break;

    case 'presence':
      if (['typing', 'recording', 'off'].includes(valLow)) {
        db.presence = valLow;
        saveDB(db);
        await reply(`✅ *Presence* set to *${valLow}*.`);
      } else {
        await reply(`💡 Usage: *${activePrefix}admin presence typing/recording/off*`);
      }
      break;

    case 'botname':
      if (!val) {
        await reply(`💡 Usage: *${activePrefix}admin botname <new name>*`);
      } else {
        db.botName = val.slice(0, 30);
        saveDB(db);
        await reply(`✅ Bot name updated to *${db.botName}*`);
      }
      break;

    case 'admins':
    case 'list':
      if (!db.admins.length) {
        await reply('📭 Saved admins list එක දැනට හිස්.');
      } else {
        const list = db.admins.map((n, i) => `${i + 1}. \`${n}\``).join('\n');
        await reply(`👥 *Bot Admins (${db.admins.length})*\n━━━━━━━━━━━━━━━━\n${list}`);
      }
      break;

    case 'add': {
      const quotedSender = msg.message?.extendedTextMessage?.contextInfo?.participant;
      let idToAdd = '';
      if (valLow === 'me') {
        idToAdd = sender.split('@')[0];
      } else if (!val && quotedSender) {
        idToAdd = quotedSender.split('@')[0];
      } else {
        idToAdd = normalizeNumber(val);
      }
      if (!idToAdd || idToAdd.length < 9) {
        await reply(`💡 Usage: *${activePrefix}admin add <number | me>* (or reply to a user)`);
      } else if (!db.admins.includes(idToAdd)) {
        db.admins.push(idToAdd);
        saveDB(db);
        await reply(`✅ Added Bot Admin: \`${idToAdd}\``);
      } else {
        await reply(`ℹ️ \`${idToAdd}\` is already a Bot Admin.`);
      }
      break;
    }

    case 'del':
    case 'remove': {
      const targetId = normalizeNumber(val) || val.split('@')[0];
      if (!targetId) {
        await reply(`💡 Usage: *${activePrefix}admin del <number or id>*`);
      } else {
        const before = db.admins.length;
        db.admins = db.admins.filter((n) => n !== targetId && normalizeNumber(n) !== targetId);
        saveDB(db);
        if (db.admins.length < before) {
          await reply(`🗑️ Removed Bot Admin: \`${targetId}\``);
        } else {
          await reply(`❌ \`${targetId}\` not found in admins list.`);
        }
      }
      break;
    }

    case 'restart':
      await reply('🔄 *Restarting bot...* Please wait a few seconds.');
      setTimeout(() => process.exit(0), 1000);
      break;

    default:
      await reply(`❓ Unknown admin option: *${sub}*\nType *${activePrefix}admin* to see the panel.`);
      break;
  }

  return true;
}

module.exports = { handleAdminCommand };