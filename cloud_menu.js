// cloud_menu.js — Clean Mobile-Friendly Menu (Emoji titles + dot bullets, no boxy borders, no footer)
// Includes all working commands + extras_all.js + extras_more.js
// CommonJS | Safe for Bot-Hosting 256 MB RAM

let activeDownloads = 0;
const MAX_CONCURRENT_DL = 2;
const dlWaitQueue = [];

function runInQueue(taskFn) {
  return new Promise((resolve, reject) => {
    const exec = async () => {
      activeDownloads++;
      try {
        resolve(await taskFn());
      } catch (err) {
        reject(err);
      } finally {
        activeDownloads--;
        const next = dlWaitQueue.shift();
        if (next) next();
      }
    };
    if (activeDownloads < MAX_CONCURRENT_DL) exec();
    else dlWaitQueue.push(exec);
  });
}

function fmtUptime(startTime) {
  const sec = Math.max(0, Math.floor((Date.now() - (startTime || Date.now())) / 1000));
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return [d ? `${d}d` : '', h ? `${h}h` : '', `${m}m`].filter(Boolean).join(' ');
}

function header(botName, title, startTime) {
  const ram = (process.memoryUsage().rss / 1024 / 1024).toFixed(1);
  return (
    `✨ *${botName}* ✨\n` +
    `*${title}*\n` +
    `🧠 RAM: ${ram} MB  •  ⏱️ Up: ${fmtUptime(startTime)}\n\n`
  );
}

function getHelpMenu(arg, { botName = 'Limo Bot', prefix = '.', startTime } = {}) {
  const p = prefix;
  const choice = String(arg || '').trim().toLowerCase();
  const h = (t) => header(botName, t, startTime);

  if (['1', 'dl', 'download', 'downloads'].includes(choice)) {
    return (
      h('📥 Downloads 📥') +
      [
        `*🎵 MUSIC & AUDIO*`,
        `• *${p}song* — Download song by name`,
        `• *${p}play* — Play and download song`,
        `• *${p}spotify* — Download Spotify music track`,
        `• *${p}mp3* — Download YouTube MP3 audio`,
        `• *${p}yta* — Download YouTube audio file`,
        `• *${p}itunes* — Get iTunes song preview`,
        `• *${p}deezer* — Get Deezer song preview`,
        `• *${p}audius* — Search Audius music tracks`,
        `• *${p}lyrics* — Find full song lyrics`,
        ``,
        `*🎬 VIDEO & YOUTUBE*`,
        `• *${p}video* — Download video by name`,
        `• *${p}mp4* — Download YouTube MP4 video`,
        `• *${p}ytv* — Download YouTube video file`,
        `• *${p}ytinfo* — Show YouTube video details`,
        `• *${p}peertube* — Search PeerTube video list`,
        `• *${p}photo* — Search and download photo`,
        `• *${p}img* — Download image by query`,
        `• *${p}thumb* — Download YouTube video thumbnail`,
        ``,
        `*📱 SOCIAL MEDIA*`,
        `• *${p}ig* — Download Instagram media post`,
        `• *${p}fb* — Download Facebook public video`,
        `• *${p}tt* — Download TikTok video media`,
        `• *${p}thread* — Download Threads media post`,
        `• *${p}reddit* — Download Reddit post media`,
        `• *${p}pin* — Search Pinterest image pins`,
        ``,
        `*☁️ CLOUD FILES*`,
        `• *${p}mediafire* — Download MediaFire public file`,
        `• *${p}gdrive* — Download Google Drive file`,
        `• *${p}pixeldrain* — Download Pixeldrain direct file`,
        `• *${p}catbox* — Download Catbox hosted file`,
        `• *${p}resolve* — Reveal direct download link`,
        `• *${p}unshorten* — Expand shortened web link`,
      ].join('\n')
    );
  }

  if (['2', 'ai', 'bot', 'system', 'privacy'].includes(choice)) {
    return (
      h('🤖 AI & System ⚙️') +
      [
        `*🤖 GEMINI AI*`,
        `• *${p}gemini* — Ask Gemini AI anything`,
        `• *${p}ai* — Quick Gemini AI question`,
        `• *${p}autoai* — Toggle automatic AI replies`,
        `• *${p}aireset* — Clear AI chat memory`,
        ``,
        `*🛡️ PRIVACY & AUTO*`,
        `• *${p}vv* — Save view-once photo video`,
        `• *${p}viewonce* — Recover view-once media message`,
        `• *${p}antidelete* — Toggle anti-delete message guard`,
        `• *${p}antistatus* — Toggle anti-status saver guard`,
        ``,
        `*⚙️ SYSTEM & ADMIN*`,
        `• *${p}menu* — Show main category menu`,
        `• *${p}help* — Show quick command guide`,
        `• *${p}ping* — Check speed RAM uptime`,
        `• *${p}alive* — Check bot online status`,
        `• *${p}hi* — Quick bot greeting check`,
        `• *${p}owner* — Show owner contact details`,
        `• *${p}system* — Show server Node info`,
        `• *${p}stats* — Show bot usage stats`,
        `• *${p}jid* — Show current chat JID`,
        `• *${p}admin* — Open owner control panel`,
        `• *${p}panel* — Open bot settings panel`,
        `• *${p}apisites* — Check live API status`,
      ].join('\n')
    );
  }

  if (['3', 'info', 'tools', 'search'].includes(choice)) {
    return (
      h('🔎 Info & Tools 🛠️') +
      [
        `*🔎 SEARCH & SRI LANKA INFO*`,
        `• *${p}google* — Search web via Google`,
        `• *${p}g* — Quick Google search shortcut`,
        `• *${p}wiki* — Search Wikipedia article summary`,
        `• *${p}news* — Latest Sri Lanka news`,
        `• *${p}newsread* — Read full news article`,
        `• *${p}poya* — Upcoming Poya day dates`,
        `• *${p}holidays* — Sri Lanka public holidays`,
        `• *${p}postcode* — Find city postal code`,
        `• *${p}phone* — Check LK mobile network`,
        `• *${p}prayer* — Daily prayer times lookup`,
        `• *${p}horoscope* — Get daily zodiac horoscope`,
        `• *${p}crypto* — Check live crypto price`,
        `• *${p}weather* — Check live city weather`,
        `• *${p}nic* — Decode Sri Lanka NIC`,
        `• *${p}define* — Get English word definition`,
        `• *${p}dict* — Look up dictionary meaning`,
        `• *${p}country* — Show country facts info`,
        `• *${p}github* — Look up GitHub profile`,
        `• *${p}npm* — Check npm package info`,
        `• *${p}pypi* — Check Python package info`,
        `• *${p}book* — Search books by title`,
        `• *${p}recipe* — Find meal cooking recipe`,
        `• *${p}time* — Check world timezone clock`,
        `• *${p}sun* — Check sunrise sunset times`,
        `• *${p}earthquake* — Show recent big earthquakes`,
        `• *${p}iss* — Track live ISS position`,
        ``,
        `*🛠️ UTILITY & DEV TOOLS*`,
        `• *${p}qr* — Generate QR code image`,
        `• *${p}barcode* — Generate barcode image fast`,
        `• *${p}short* — Shorten long web URL`,
        `• *${p}currency* — Convert live currency rates`,
        `• *${p}calc* — Calculate BMI or age`,
        `• *${p}health* — Estimate daily BMR calories`,
        `• *${p}unit* — Convert measurement units fast`,
        `• *${p}color* — Convert HEX to RGB`,
        `• *${p}genpass* — Generate strong random password`,
        `• *${p}uuid* — Generate unique random UUID`,
        `• *${p}hash* — Hash text securely`,
        `• *${p}encode* — Encode or decode text`,
        `• *${p}text* — Transform or count text`,
        `• *${p}json* — Format raw JSON text`,
        `• *${p}regex* — Test regex pattern matches`,
        `• *${p}cron* — Explain cron schedule text`,
        `• *${p}validate* — Validate email URL IP`,
        `• *${p}emoji* — Show emoji unicode codepoint`,
        `• *${p}ip* — Look up IP location`,
        `• *${p}dns* — Check domain DNS records`,
        `• *${p}ssl* — Check domain SSL expiry`,
        `• *${p}og* — Fetch webpage meta tags`,
        `• *${p}rss* — Read any RSS feed`,
        `• *${p}headers* — Inspect HTTP response headers`,
        `• *${p}remind* — Set timed chat reminder`,
        `• *${p}reminders* — List active chat reminders`,
        `• *${p}delremind* — Delete saved chat reminder`,
        ``,
        `*🎉 FUN*`,
        `• *${p}joke* — Get random funny joke`,
        `• *${p}quiz* — Play random trivia quiz`,
        `• *${p}inspire* — Get random inspiring quote`,
        `• *${p}fact* — Get random interesting fact`,
        `• *${p}advice* — Get random life advice`,
        `• *${p}fun* — Roll dice coin 8ball`,
      ].join('\n')
    );
  }

  return (
    h('🤖 Main Menu 🚀') +
    [
      `*📂 CATEGORIES*`,
      `• *${p}dlmn* — All download commands list`,
      `• *${p}musicdl* — Songs, Spotify and Audius`,
      `• *${p}socialdl* — IG, FB, TikTok, YouTube`,
      `• *${p}filedl* — Drive, MediaFire, Pixeldrain, Catbox`,
      `• *${p}mediamn* — Gemini AI chat commands`,
      `• *${p}automn* — View-once and anti-delete tools`,
      `• *${p}infomn* — News, Poya, crypto, NIC`,
      `• *${p}toolsmn* — Utility, SSL, reminders, quiz`,
      `• *${p}mainmn* — System and admin controls`,
      ``,
      `*⚡ QUICK LISTS*`,
      `• *${p}help 1* — Full downloads command list`,
      `• *${p}help 2* — Full AI system list`,
      `• *${p}help 3* — Full info tools list`,
    ].join('\n')
  );
}

function getCloudMenu(cmd, { botName = 'Limo Bot', prefix = '.', startTime } = {}) {
  const p = prefix;
  const h = (t) => header(botName, t, startTime);

  const menus = {
    mainmn: () =>
      h('⚙️ System & Admin 🛡️') +
      [
        `• *${p}menu* — Show main category menu`,
        `• *${p}help* — Show quick command guide`,
        `• *${p}ping* — Check speed RAM uptime`,
        `• *${p}alive* — Check bot online status`,
        `• *${p}hi* — Quick bot greeting check`,
        `• *${p}owner* — Show owner contact details`,
        `• *${p}system* — Show server Node info`,
        `• *${p}stats* — Show bot usage stats`,
        `• *${p}jid* — Show current chat JID`,
        `• *${p}admin* — Open owner control panel`,
        `• *${p}panel* — Open bot settings panel`,
        `• *${p}apisites* — Check live API status`,
      ].join('\n'),

    dlmn: () => getHelpMenu('1', { botName, prefix, startTime }),

    socialdl: () =>
      h('📱 Social & Video 🎬') +
      [
        `• *${p}video* — Download video by name`,
        `• *${p}mp4* — Download YouTube MP4 video`,
        `• *${p}ytv* — Download YouTube video file`,
        `• *${p}ytinfo* — Show YouTube video details`,
        `• *${p}peertube* — Search PeerTube video list`,
        `• *${p}photo* — Search and download photo`,
        `• *${p}img* — Download image by query`,
        `• *${p}thumb* — Download YouTube video thumbnail`,
        `• *${p}ig* — Download Instagram media post`,
        `• *${p}fb* — Download Facebook public video`,
        `• *${p}tt* — Download TikTok video media`,
        `• *${p}thread* — Download Threads media post`,
        `• *${p}reddit* — Download Reddit post media`,
        `• *${p}pin* — Search Pinterest image pins`,
        `• *${p}pinterest* — Download Pinterest image pins`,
      ].join('\n'),

    musicdl: () =>
      h('🎵 Music & Audio 🎧') +
      [
        `• *${p}song* — Download song by name`,
        `• *${p}play* — Play and download song`,
        `• *${p}spotify* — Download Spotify music track`,
        `• *${p}mp3* — Download YouTube MP3 audio`,
        `• *${p}yta* — Download YouTube audio file`,
        `• *${p}itunes* — Get iTunes song preview`,
        `• *${p}deezer* — Get Deezer song preview`,
        `• *${p}audius* — Search Audius music tracks`,
        `• *${p}lyrics* — Find full song lyrics`,
      ].join('\n'),

    filedl: () =>
      h('☁️ Cloud Files 📦') +
      [
        `• *${p}mediafire* — Download MediaFire public file`,
        `• *${p}gdrive* — Download Google Drive file`,
        `• *${p}pixeldrain* — Download Pixeldrain direct file`,
        `• *${p}catbox* — Download Catbox hosted file`,
        `• *${p}resolve* — Reveal direct download link`,
        `• *${p}unshorten* — Expand shortened web link`,
      ].join('\n'),

    mediamn: () =>
      h('🤖 Gemini AI 💬') +
      [
        `• *${p}gemini* — Ask Gemini AI anything`,
        `• *${p}ai* — Quick Gemini AI question`,
        `• *${p}autoai* — Toggle automatic AI replies`,
        `• *${p}aireset* — Clear AI chat memory`,
      ].join('\n'),

    automn: () =>
      h('🛡️ Privacy & Auto 🔒') +
      [
        `• *${p}vv* — Save view-once photo video`,
        `• *${p}viewonce* — Recover view-once media message`,
        `• *${p}antidelete* — Toggle anti-delete message guard`,
        `• *${p}antistatus* — Toggle anti-status saver guard`,
        `• *${p}admin* — Open owner control panel`,
      ].join('\n'),

    infomn: () =>
      h('🔎 Search & Info 🇱🇰') +
      [
        `• *${p}google* — Search web via Google`,
        `• *${p}g* — Quick Google search shortcut`,
        `• *${p}wiki* — Search Wikipedia article summary`,
        `• *${p}news* — Latest Sri Lanka news`,
        `• *${p}newsread* — Read full news article`,
        `• *${p}poya* — Upcoming Poya day dates`,
        `• *${p}holidays* — Sri Lanka public holidays`,
        `• *${p}postcode* — Find city postal code`,
        `• *${p}phone* — Check LK mobile network`,
        `• *${p}prayer* — Daily prayer times lookup`,
        `• *${p}horoscope* — Get daily zodiac horoscope`,
        `• *${p}crypto* — Check live crypto price`,
        `• *${p}weather* — Check live city weather`,
        `• *${p}nic* — Decode Sri Lanka NIC`,
        `• *${p}apisites* — Check live API status`,
        `• *${p}define* — Get English word definition`,
        `• *${p}dict* — Look up dictionary meaning`,
        `• *${p}country* — Show country facts info`,
        `• *${p}github* — Look up GitHub profile`,
        `• *${p}npm* — Check npm package info`,
        `• *${p}pypi* — Check Python package info`,
        `• *${p}book* — Search books by title`,
        `• *${p}recipe* — Find meal cooking recipe`,
        `• *${p}time* — Check world timezone clock`,
        `• *${p}sun* — Check sunrise sunset times`,
        `• *${p}earthquake* — Show recent big earthquakes`,
        `• *${p}iss* — Track live ISS position`,
      ].join('\n'),

    toolsmn: () =>
      h('🛠️ Utility & Fun 🎉') +
      [
        `• *${p}qr* — Generate QR code image`,
        `• *${p}barcode* — Generate barcode image fast`,
        `• *${p}short* — Shorten long web URL`,
        `• *${p}unshorten* — Expand shortened web link`,
        `• *${p}currency* — Convert live currency rates`,
        `• *${p}calc* — Calculate BMI or age`,
        `• *${p}health* — Estimate daily BMR calories`,
        `• *${p}unit* — Convert measurement units fast`,
        `• *${p}color* — Convert HEX to RGB`,
        `• *${p}genpass* — Generate strong random password`,
        `• *${p}uuid* — Generate unique random UUID`,
        `• *${p}hash* — Hash text securely`,
        `• *${p}encode* — Encode or decode text`,
        `• *${p}text* — Transform or count text`,
        `• *${p}json* — Format raw JSON text`,
        `• *${p}regex* — Test regex pattern matches`,
        `• *${p}cron* — Explain cron schedule text`,
        `• *${p}validate* — Validate email URL IP`,
        `• *${p}emoji* — Show emoji unicode codepoint`,
        `• *${p}ip* — Look up IP location`,
        `• *${p}dns* — Check domain DNS records`,
        `• *${p}ssl* — Check domain SSL expiry`,
        `• *${p}og* — Fetch webpage meta tags`,
        `• *${p}rss* — Read any RSS feed`,
        `• *${p}headers* — Inspect HTTP response headers`,
        `• *${p}remind* — Set timed chat reminder`,
        `• *${p}reminders* — List active chat reminders`,
        `• *${p}delremind* — Delete saved chat reminder`,
        ``,
        `*🎉 FUN*`,
        `• *${p}joke* — Get random funny joke`,
        `• *${p}quiz* — Play random trivia quiz`,
        `• *${p}inspire* — Get random inspiring quote`,
        `• *${p}fact* — Get random interesting fact`,
        `• *${p}advice* — Get random life advice`,
        `• *${p}fun* — Roll dice coin 8ball`,
      ].join('\n'),

    groupmn: () =>
      h('👥 Group Manager 👥') + `• *${p}admin* — Open group control panel`,

    callsmn: () =>
      h('📞 Calls Manager 📞') + `• *${p}admin* — Configure call rules panel`,
  };

  return menus[cmd] ? menus[cmd]() : null;
}

async function sendTapMenu(sock, from, msg, opts = {}) {
  const text = getHelpMenu('', opts);
  await sock.sendMessage(from, { text }, { quoted: msg });
}

async function handleTapMenuReply() {
  return false;
}

async function sendDirectUrl(
  sock,
  from,
  msg,
  { url, fileName = 'file', mimetype = 'application/octet-stream', type = 'document', caption = '' }
) {
  return runInQueue(async () => {
    const finalCaption = caption || `✅ *${fileName}*\n⚡ _Sent via Direct URL_`;
    try {
      if (type === 'image') {
        await sock.sendMessage(from, { image: { url }, caption: finalCaption }, { quoted: msg });
      } else if (type === 'video') {
        await sock.sendMessage(from, { video: { url }, mimetype, caption: finalCaption }, { quoted: msg });
      } else if (type === 'audio') {
        await sock.sendMessage(from, { audio: { url }, mimetype, fileName }, { quoted: msg });
      } else {
        await sock.sendMessage(from, { document: { url }, fileName, mimetype, caption: finalCaption }, { quoted: msg });
      }
      return true;
    } catch (err) {
      console.error('[DIRECT URL ERROR]', err);
      await sock.sendMessage(
        from,
        { text: `⚠️ *Direct upload skipped*\n📦 *${fileName}*\n🔗 *Download Link:*\n${url}` },
        { quoted: msg }
      );
      return false;
    }
  });
}

module.exports = {
  getCloudMenu,
  getHelpMenu,
  sendTapMenu,
  handleTapMenuReply,
  sendDirectUrl,
  runInQueue,
};
