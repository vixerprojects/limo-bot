// extras_more.js — Low-RAM Working Commands Plugin (CommonJS, Zero Extra npm Packages)
// Uses only Node built-in modules (os, tls) + already-installed axios.
// Wire in index.js default: branch (right after extras_all.js):
//   if (await handleExtrasMore({ sock, from, msg, reply, cmd, args, db, saveDB, startTime, botName, prefix })) return;

const os = require('os');
const tls = require('tls');
const axios = require('axios');

const HTTP = axios.create({
  timeout: 10000,
  headers: {
    'User-Agent': 'Mozilla/5.0 (compatible; LimoBot/1.0)',
  },
});

const EXTRA_MORE_CMDS = new Set([
  // System & Admin
  'ping', 'owner', 'system', 'stats', 'jid',
  // Sri Lanka Info & News
  'news', 'newsread', 'poya', 'holidays', 'postcode', 'phone', 'prayer', 'horoscope',
  // Free Media Search
  'audius', 'peertube',
  // Utility, Dev & Fun
  'ssl', 'og', 'rss', 'sun', 'regex', 'cron', 'validate', 'barcode', 'quiz', 'emoji',
  // Reminders
  'remind', 'reminders', 'delremind',
]);

// Lightweight RSS feeds for Sri Lanka news
const NEWS_FEEDS = {
  hiru: 'https://www.hirunews.lk/rss/sinhala.xml',
  derana: 'https://www.adaderana.lk/rss.php',
  lankadeepa: 'https://www.lankadeepa.lk/rss',
};

// 2027 Sri Lanka Poya Days (approximate standard calendar dates)
const POYA_2027 = [
  { date: '2027-01-22', name: 'Duruthu Full Moon Poya Day' },
  { date: '2027-02-20', name: 'Navam Full Moon Poya Day' },
  { date: '2027-03-22', name: 'Medin Full Moon Poya Day' },
  { date: '2027-04-20', name: 'Bak Full Moon Poya Day' },
  { date: '2027-05-20', name: 'Vesak Full Moon Poya Day' },
  { date: '2027-06-18', name: 'Poson Full Moon Poya Day' },
  { date: '2027-07-18', name: 'Esala Full Moon Poya Day' },
  { date: '2027-08-17', name: 'Nikini Full Moon Poya Day' },
  { date: '2027-09-15', name: 'Binara Full Moon Poya Day' },
  { date: '2027-10-15', name: 'Vap Full Moon Poya Day' },
  { date: '2027-11-13', name: 'Il Full Moon Poya Day' },
  { date: '2027-12-13', name: 'Unduvap Full Moon Poya Day' },
];

// Major Sri Lanka 2027 Public Holidays (common dates)
const HOLIDAYS_2027 = [
  { date: '2027-01-15', name: 'Tamil Thai Pongal Day' },
  { date: '2027-02-04', name: 'Independence Day' },
  { date: '2027-04-13', name: 'Sinhala & Tamil New Year Eve' },
  { date: '2027-04-14', name: 'Sinhala & Tamil New Year Day' },
  { date: '2027-05-01', name: 'May Day' },
  { date: '2027-05-20', name: 'Vesak Full Moon Poya Day' },
  { date: '2027-05-21', name: 'Day following Vesak Poya' },
  { date: '2027-12-25', name: 'Christmas Day' },
];

// Offline Sri Lanka Postal Codes (major towns/cities)
const POSTCODES = {
  colombo: '00100 (Fort) – 01500 (Mattakkuliya)',
  'colombo 1': '00100', 'colombo 2': '00200', 'colombo 3': '00300',
  'colombo 4': '00400', 'colombo 5': '00500', 'colombo 6': '00600',
  'colombo 7': '00700', 'colombo 8': '00800', 'colombo 9': '00900',
  'colombo 10': '01000', 'colombo 11': '01100', 'colombo 12': '01200',
  'colombo 13': '01300', 'colombo 14': '01400', 'colombo 15': '01500',
  dehiwala: '10350', mount: '10370', 'mount lavinia': '10370',
  moratuwa: '10400', maharagama: '10280', nugegoda: '10250',
  kotte: '10100', battaramulla: '10120', malabe: '10115',
  kaduwela: '10640', homagama: '10200', kottawa: '10230',
  panadura: '12500', kalutara: '12000', horana: '12400',
  negombo: '11500', gampaha: '11000', kelaniya: '11600',
  wattala: '11300', 'ja-ela': '11350', jaela: '11350',
  minuwangoda: '11550', veyangoda: '11100', kadawatha: '11850',
  kandy: '20000', peradeniya: '20400', gampola: '20500',
  matale: '21000', dambulla: '21100', 'nuwara eliya': '22200',
  galle: '80000', matara: '81000', hambantota: '82000',
  tangalle: '82200', ambalangoda: '80300', hikkaduwa: '80240',
  jaffna: '40000', kilinochchi: '44000', mannar: '41000',
  vavuniya: '43000', trincomalee: '31000', batticaloa: '30000',
  ampara: '32000', kurunegala: '60000', kuliyapitiya: '60200',
  puttalam: '61300', chilaw: '61000', anuradhapura: '50000',
  polonnaruwa: '51000', badulla: '90000', bandarawela: '90100',
  monaragala: '91000', ratnapura: '70000', kegalle: '71000',
};

const reminderTimers = new Map();

function fmtUptime(startTime) {
  const sec = Math.max(0, Math.floor((Date.now() - (startTime || Date.now())) / 1000));
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return [d ? `${d}d` : '', h ? `${h}h` : '', m ? `${m}m` : '', `${s}s`].filter(Boolean).join(' ');
}

function decodeHtml(str = '') {
  return String(str)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseRssItems(xml, limit = 6) {
  const items = [];
  const itemRegex = /<(?:item|entry)[\s\S]*?<\/(?:item|entry)>/gi;
  let match;
  while ((match = itemRegex.exec(xml)) && items.length < limit) {
    const block = match[0];
    const title = decodeHtml((block.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
    const linkRaw =
      (block.match(/<link[^>]*href=["']([^"']+)["']/i) || [])[1] ||
      (block.match(/<link[^>]*>([\s\S]*?)<\/link>/i) || [])[1] ||
      '';
    const link = decodeHtml(linkRaw);
    const pubDate = decodeHtml(
      (block.match(/<(?:pubDate|updated)[^>]*>([\s\S]*?)<\/(?:pubDate|updated)>/i) || [])[1] || ''
    );
    if (title) items.push({ title, link, pubDate });
  }
  return items;
}

function parseDurationMs(token) {
  const m = String(token || '').trim().toLowerCase().match(/^(\d+)(s|m|h|d)$/);
  if (!m) return null;
  const n = Number(m[1]);
  if (!n || n <= 0) return null;
  const mult = { s: 1000, m: 60000, h: 3600000, d: 86400000 }[m[2]];
  return n * mult;
}

function checkSslCert(hostname) {
  return new Promise((resolve, reject) => {
    const socket = tls.connect(
      { host: hostname, port: 443, servername: hostname, timeout: 8000, rejectUnauthorized: false },
      () => {
        const cert = socket.getPeerCertificate();
        socket.end();
        if (!cert || !cert.valid_to) return reject(new Error('No certificate returned.'));
        resolve(cert);
      }
    );
    socket.on('timeout', () => {
      socket.destroy();
      reject(new Error('Connection timed out.'));
    });
    socket.on('error', reject);
  });
}

function explainCron(expr) {
  const parts = String(expr || '').trim().split(/\s+/);
  if (parts.length !== 5) return null;
  const [min, hour, dom, mon, dow] = parts;
  return [
    `Minute: ${min === '*' ? 'every minute' : min}`,
    `Hour: ${hour === '*' ? 'every hour' : hour}`,
    `Day of Month: ${dom === '*' ? 'every day' : dom}`,
    `Month: ${mon === '*' ? 'every month' : mon}`,
    `Day of Week: ${dow === '*' ? 'every weekday' : dow} (0/7=Sun)`,
  ].join('\n');
}

async function handleExtrasMore({
  sock,
  from,
  msg,
  reply,
  cmd,
  args = '',
  db,
  saveDB,
  startTime,
  botName = 'Limo Bot',
  prefix = '.',
}) {
  if (!EXTRA_MORE_CMDS.has(cmd)) return false;

  const arg = String(args || '').trim();

  try {
    // ───────── SYSTEM & ADMIN ─────────
    if (cmd === 'ping') {
      const t0 = Date.now();
      const ram = (process.memoryUsage().rss / 1024 / 1024).toFixed(1);
      const sent = await sock.sendMessage(from, { text: '🏓 Pinging...' }, { quoted: msg });
      const ms = Date.now() - t0;
      await sock.sendMessage(
        from,
        {
          text:
            `🏓 *Pong!*\n` +
            `• Speed: *${ms} ms*\n` +
            `• RAM: *${ram} MB*\n` +
            `• Uptime: *${fmtUptime(startTime)}*`,
          edit: sent.key,
        }
      ).catch(() =>
        reply(`🏓 *Pong!* Speed: ${ms} ms | RAM: ${ram} MB | Up: ${fmtUptime(startTime)}`)
      );
      return true;
    }

    if (cmd === 'owner') {
      const ownerNum = (process.env.OWNER_NUMBER || '').replace(/[^\d]/g, '');
      const ownerName = process.env.OWNER_NAME || `${botName} Owner`;
      const lines = [
        `👑 *Owner Details*`,
        `• Name: *${ownerName}*`,
        ownerNum ? `• Number: wa.me/${ownerNum}` : `• Note: Set OWNER_NUMBER in config.env`,
      ];
      return reply(lines.join('\n')), true;
    }

    if (cmd === 'system') {
      const rss = (process.memoryUsage().rss / 1024 / 1024).toFixed(1);
      const heap = (process.memoryUsage().heapUsed / 1024 / 1024).toFixed(1);
      const totalMem = (os.totalmem() / 1024 / 1024).toFixed(0);
      return (
        await reply(
          `🖥️ *System Info*\n` +
            `• Node.js: *${process.version}*\n` +
            `• OS: *${os.type()} ${os.arch()}*\n` +
            `• Bot RAM: *${rss} MB* (Heap: ${heap} MB)\n` +
            `• Host RAM: *${totalMem} MB*\n` +
            `• Uptime: *${fmtUptime(startTime)}*`
        ),
        true
      );
    }

    if (cmd === 'stats') {
      const rss = (process.memoryUsage().rss / 1024 / 1024).toFixed(1);
      const remindersCount = Object.values(db?.reminders || {}).reduce(
        (acc, arr) => acc + (Array.isArray(arr) ? arr.length : 0),
        0
      );
      return (
        await reply(
          `📊 *${botName} Stats*\n` +
            `• Uptime: *${fmtUptime(startTime)}*\n` +
            `• RAM Usage: *${rss} MB*\n` +
            `• Active Reminders: *${remindersCount}*\n` +
            `• Prefix: *${prefix}*`
        ),
        true
      );
    }

    if (cmd === 'jid') {
      return await reply(`🆔 *Chat JID:*\n\`${from}\``), true;
    }

    // ───────── SRI LANKA INFO & NEWS ─────────
    if (cmd === 'news') {
      const src = (arg.split(/\s+/)[0] || 'hiru').toLowerCase();
      const feedUrl = NEWS_FEEDS[src] || NEWS_FEEDS.hiru;
      const used = NEWS_FEEDS[src] ? src : 'hiru';
      const { data } = await HTTP.get(feedUrl);
      const items = parseRssItems(String(data), 6);
      if (!items.length) return await reply('⚠️ No news items found right now.'), true;
      const out = items
        .map((it, i) => `${i + 1}. *${it.title}*${it.link ? `\n   ${it.link}` : ''}`)
        .join('\n\n');
      return (
        await reply(
          `📰 *Latest News (${used.toUpperCase()})*\n\n${out}\n\n_Sources: hiru | derana | lankadeepa_`
        ),
        true
      );
    }

    if (cmd === 'newsread') {
      if (!/^https?:\/\//i.test(arg)) {
        return await reply(`💡 Usage: *${prefix}newsread <article URL>*`), true;
      }
      const { data } = await HTTP.get(arg);
      const html = String(data);
      const title = decodeHtml((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || 'Article');
      const paras = [...html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
        .map((m) => decodeHtml(m[1]))
        .filter((t) => t.length > 50)
        .slice(0, 6);
      if (!paras.length) return await reply(`📰 *${title}*\n🔗 ${arg}\n\n_Could not extract body text._`), true;
      return await reply(`📰 *${title}*\n\n${paras.join('\n\n').slice(0, 2200)}\n\n🔗 ${arg}`), true;
    }

    if (cmd === 'poya') {
      const today = new Date().toISOString().slice(0, 10);
      const upcoming = POYA_2027.filter((p) => p.date >= today).slice(0, 4);
      const list = (upcoming.length ? upcoming : POYA_2027.slice(0, 4))
        .map((p) => `• *${p.date}* — ${p.name}`)
        .join('\n');
      return await reply(`🌕 *Upcoming Poya Days (2027)*\n\n${list}`), true;
    }

    if (cmd === 'holidays') {
      const today = new Date().toISOString().slice(0, 10);
      const upcoming = HOLIDAYS_2027.filter((h) => h.date >= today).slice(0, 8);
      const list = (upcoming.length ? upcoming : HOLIDAYS_2027)
        .map((h) => `• *${h.date}* — ${h.name}`)
        .join('\n');
      return await reply(`📅 *Sri Lanka Holidays (2027)*\n\n${list}`), true;
    }

    if (cmd === 'postcode') {
      if (!arg) return await reply(`💡 Usage: *${prefix}postcode <city>* (e.g. *${prefix}postcode Kandy*)`), true;
      const key = arg.toLowerCase();
      if (POSTCODES[key]) {
        return await reply(`📮 *Postal Code — ${arg}*\n• Code: *${POSTCODES[key]}*`), true;
      }
      const matches = Object.entries(POSTCODES).filter(([k]) => k.includes(key)).slice(0, 6);
      if (!matches.length) {
        return await reply(`⚠️ Postal code for *${arg}* not in offline list. Try a major city name.`), true;
      }
      return (
        await reply(`📮 *Matching Postal Codes*\n` + matches.map(([k, v]) => `• *${k}*: ${v}`).join('\n')),
        true
      );
    }

    if (cmd === 'phone') {
      if (!arg) return await reply(`💡 Usage: *${prefix}phone <number>*`), true;
      const digits = arg.replace(/[^\d]/g, '');
      let norm = digits;
      if (norm.startsWith('94') && norm.length === 11) norm = '0' + norm.slice(2);
      if (!/^07\d{8}$/.test(norm)) {
        return (
          await reply(
            `📞 *Phone Format Check*\n• Digits: ${digits || 'invalid'}\n• Length: ${digits.length}\n• Status: Not a standard LK mobile (07X XXX XXXX)`
          ),
          true
        );
      }
      const pre = norm.slice(0, 3);
      const ops = {
        '070': 'Mobitel',
        '071': 'Mobitel',
        '072': 'Hutch',
        '074': 'Dialog',
        '075': 'Airtel',
        '076': 'Dialog',
        '077': 'Dialog',
        '078': 'Hutch',
      };
      return (
        await reply(
          `📞 *Sri Lanka Mobile Info*\n` +
            `• Local: *${norm}*\n` +
            `• Intl: *+94${norm.slice(1)}*\n` +
            `• Network: *${ops[pre] || 'Unknown'}*`
        ),
        true
      );
    }

    if (cmd === 'prayer') {
      const city = arg || 'Colombo';
      const { data } = await HTTP.get('https://api.aladhan.com/v1/timingsByCity', {
        params: { city, country: 'Sri Lanka', method: 1 },
      });
      const t = data?.data?.timings;
      if (!t) return await reply('⚠️ Could not fetch prayer times.'), true;
      return (
        await reply(
          `🕌 *Prayer Times — ${city}*\n` +
            `• Fajr: *${t.Fajr}*\n` +
            `• Sunrise: *${t.Sunrise}*\n` +
            `• Dhuhr: *${t.Dhuhr}*\n` +
            `• Asr: *${t.Asr}*\n` +
            `• Maghrib: *${t.Maghrib}*\n` +
            `• Isha: *${t.Isha}*`
        ),
        true
      );
    }

    if (cmd === 'horoscope') {
      const valid = [
        'aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo',
        'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces',
      ];
      const sign = arg.toLowerCase();
      if (!valid.includes(sign)) {
        return await reply(`💡 Usage: *${prefix}horoscope <sign>*\nSigns: ${valid.join(', ')}`), true;
      }
      const { data } = await HTTP.get(`https://ohmanda.com/api/horoscope/${sign}/`);
      if (!data?.horoscope) return await reply('⚠️ Horoscope unavailable right now.'), true;
      return (
        await reply(`♈ *${sign.toUpperCase()} — ${data.date || 'Today'}*\n\n${data.horoscope}`),
        true
      );
    }

    // ───────── FREE MEDIA SEARCH ─────────
    if (cmd === 'audius') {
      if (!arg) return await reply(`💡 Usage: *${prefix}audius <song name>*`), true;
      const { data } = await HTTP.get('https://discoveryprovider.audius.co/v1/tracks/search', {
        params: { query: arg, app_name: 'limo_bot' },
      });
      const tracks = (data?.data || []).slice(0, 5);
      if (!tracks.length) return await reply('⚠️ No Audius tracks found.'), true;
      const list = tracks
        .map(
          (t, i) =>
            `${i + 1}. *${t.title}* — ${t.user?.name || 'Unknown'}\n   https://audius.co${t.permalink || ''}`
        )
        .join('\n\n');
      return await reply(`🎧 *Audius Results*\n\n${list}`), true;
    }

    if (cmd === 'peertube') {
      if (!arg) return await reply(`💡 Usage: *${prefix}peertube <query>*`), true;
      const { data } = await HTTP.get('https://sepiasearch.org/api/v1/search/videos', {
        params: { search: arg, count: 5 },
      });
      const vids = (data?.data || []).slice(0, 5);
      if (!vids.length) return await reply('⚠️ No PeerTube videos found.'), true;
      const list = vids
        .map((v, i) => `${i + 1}. *${v.name}*\n   ${v.url || ''}`)
        .join('\n\n');
      return await reply(`📺 *PeerTube Results*\n\n${list}`), true;
    }

    // ───────── UTILITY, DEV & FUN ─────────
    if (cmd === 'ssl') {
      if (!arg) return await reply(`💡 Usage: *${prefix}ssl <domain>* (e.g. google.com)`), true;
      const host = arg.replace(/^https?:\/\//i, '').split('/')[0].trim();
      const cert = await checkSslCert(host);
      const daysLeft = Math.floor((new Date(cert.valid_to) - Date.now()) / 86400000);
      return (
        await reply(
          `🔒 *SSL Certificate — ${host}*\n` +
            `• Issuer: *${cert.issuer?.O || cert.issuer?.CN || 'Unknown'}*\n` +
            `• Valid From: ${cert.valid_from}\n` +
            `• Valid Until: ${cert.valid_to}\n` +
            `• Days Left: *${daysLeft} day(s)*`
        ),
        true
      );
    }

    if (cmd === 'og') {
      if (!/^https?:\/\//i.test(arg)) return await reply(`💡 Usage: *${prefix}og <URL>*`), true;
      const { data } = await HTTP.get(arg);
      const html = String(data);
      const pick = (prop) => {
        const re = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, 'i');
        return decodeHtml((html.match(re) || [])[1] || '');
      };
      const title = pick('og:title') || decodeHtml((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || 'N/A');
      const desc = pick('og:description') || pick('description') || 'N/A';
      const img = pick('og:image') || 'N/A';
      return (
        await reply(`🏷️ *Open Graph Info*\n• Title: *${title}*\n• Desc: ${desc}\n• Image: ${img}`),
        true
      );
    }

    if (cmd === 'rss') {
      if (!/^https?:\/\//i.test(arg)) return await reply(`💡 Usage: *${prefix}rss <feed URL>*`), true;
      const { data } = await HTTP.get(arg);
      const items = parseRssItems(String(data), 6);
      if (!items.length) return await reply('⚠️ Could not parse any RSS items from that URL.'), true;
      const list = items.map((it, i) => `${i + 1}. *${it.title}*${it.link ? `\n   ${it.link}` : ''}`).join('\n\n');
      return await reply(`📡 *RSS Feed*\n\n${list}`), true;
    }

    if (cmd === 'sun') {
      const city = arg || 'Colombo';
      const geo = await HTTP.get('https://geocoding-api.open-meteo.com/v1/search', {
        params: { name: city, count: 1 },
      });
      const place = geo.data?.results?.[0];
      if (!place) return await reply(`⚠️ City *${city}* not found.`), true;
      const { data } = await HTTP.get('https://api.sunrise-sunset.org/json', {
        params: { lat: place.latitude, lng: place.longitude, formatted: 1 },
      });
      const r = data?.results;
      if (!r) return await reply('⚠️ Could not fetch sunrise/sunset.'), true;
      return (
        await reply(
          `🌅 *Sun Times — ${place.name} (UTC)*\n` +
            `• Sunrise: *${r.sunrise}*\n` +
            `• Solar Noon: *${r.solar_noon}*\n` +
            `• Sunset: *${r.sunset}*\n` +
            `• Day Length: *${r.day_length}*`
        ),
        true
      );
    }

    if (cmd === 'regex') {
      const sep = arg.indexOf('|');
      if (sep === -1) return await reply(`💡 Usage: *${prefix}regex <pattern> | <text>*`), true;
      const pattern = arg.slice(0, sep).trim();
      const sample = arg.slice(sep + 1).trim();
      const re = new RegExp(pattern, 'g');
      const matches = [...sample.matchAll(re)].map((m) => m[0]);
      return (
        await reply(
          `🧪 *Regex Test*\n` +
            `• Pattern: \`/${pattern}/g\`\n` +
            `• Matches: *${matches.length}*\n` +
            (matches.length ? `• Found: ${matches.slice(0, 10).map((m) => `\`${m}\``).join(', ')}` : '• No matches found.')
        ),
        true
      );
    }

    if (cmd === 'cron') {
      if (!arg) return await reply(`💡 Usage: *${prefix}cron 0 9 * * 1-5*`), true;
      const desc = explainCron(arg);
      if (!desc) return await reply('⚠️ Please provide a valid 5-part cron expression (e.g. `*/15 * * * *`).'), true;
      return await reply(`⏰ *Cron Breakdown*\n\`${arg}\`\n\n${desc}`), true;
    }

    if (cmd === 'validate') {
      if (!arg) return await reply(`💡 Usage: *${prefix}validate <email|url|ip>*`), true;
      const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(arg);
      const isUrl = /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(arg);
      const isIp = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(arg);
      const res = isEmail ? 'Valid Email ✅' : isUrl ? 'Valid URL ✅' : isIp ? 'Valid IPv4 ✅' : 'Not a valid Email/URL/IPv4 ❌';
      return await reply(`🔍 *Validation Result*\n• Input: \`${arg}\`\n• Status: *${res}*`), true;
    }

    if (cmd === 'barcode') {
      if (!arg) return await reply(`💡 Usage: *${prefix}barcode <text/number>*`), true;
      const url = `https://barcodeapi.org/api/auto/${encodeURIComponent(arg)}`;
      await sock.sendMessage(from, { image: { url }, caption: `📊 *Barcode:* \`${arg}\`` }, { quoted: msg });
      return true;
    }

    if (cmd === 'quiz') {
      const { data } = await HTTP.get('https://opentdb.com/api.php', {
        params: { amount: 1, type: 'multiple' },
      });
      const q = data?.results?.[0];
      if (!q) return await reply('⚠️ Quiz unavailable right now.'), true;
      const opts = [...q.incorrect_answers, q.correct_answer]
        .map(decodeHtml)
        .sort(() => Math.random() - 0.5);
      return (
        await reply(
          `❓ *Trivia Quiz (${decodeHtml(q.category)})*\n` +
            `• Difficulty: ${q.difficulty}\n\n` +
            `*${decodeHtml(q.question)}*\n\n` +
            opts.map((o, i) => `${i + 1}. ${o}`).join('\n') +
            `\n\n||Answer: ${decodeHtml(q.correct_answer)}||`
        ),
        true
      );
    }

    if (cmd === 'emoji') {
      if (!arg) return await reply(`💡 Usage: *${prefix}emoji 😀*`), true;
      const chars = [...arg].slice(0, 6);
      const lines = chars.map((ch) => `• ${ch} — U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`);
      return await reply(`🔤 *Emoji Codepoints*\n${lines.join('\n')}`), true;
    }

    // ───────── REMINDERS ─────────
    if (cmd === 'remind') {
      const parts = arg.split(/\s+/);
      const ms = parseDurationMs(parts[0]);
      const note = parts.slice(1).join(' ').trim();
      if (!ms || !note) {
        return await reply(`💡 Usage: *${prefix}remind <10s|5m|2h|1d> <message>*`), true;
      }
      if (ms > 7 * 86400000) return await reply('⚠️ Maximum reminder duration is 7 days.'), true;
      if (db && !db.reminders) db.reminders = {};
      if (db && !db.reminders[from]) db.reminders[from] = [];
      const id = String(Date.now()).slice(-4);
      const due = Date.now() + ms;
      if (db) {
        db.reminders[from].push({ id, note, due });
        if (typeof saveDB === 'function') saveDB(db);
      }
      const timerKey = `${from}:${id}`;
      const timer = setTimeout(async () => {
        reminderTimers.delete(timerKey);
        if (db?.reminders?.[from]) {
          db.reminders[from] = db.reminders[from].filter((r) => r.id !== id);
          if (typeof saveDB === 'function') saveDB(db);
        }
        await sock.sendMessage(from, { text: `⏰ *Reminder (#${id}):*\n${note}` }).catch(() => {});
      }, ms);
      reminderTimers.set(timerKey, timer);
      return await reply(`✅ Reminder *#${id}* set for *${parts[0]}*:\n_${note}_`), true;
    }

    if (cmd === 'reminders') {
      const list = db?.reminders?.[from] || [];
      if (!list.length) return await reply('📭 No active reminders in this chat.'), true;
      const textList = list
        .map((r) => {
          const leftMin = Math.max(0, Math.round((r.due - Date.now()) / 60000));
          return `• *#${r.id}* (${leftMin}m left) — ${r.note}`;
        })
        .join('\n');
      return await reply(`⏰ *Active Reminders*\n\n${textList}`), true;
    }

    if (cmd === 'delremind') {
      if (!arg) return await reply(`💡 Usage: *${prefix}delremind <id>*`), true;
      const timerKey = `${from}:${arg}`;
      if (reminderTimers.has(timerKey)) {
        clearTimeout(reminderTimers.get(timerKey));
        reminderTimers.delete(timerKey);
      }
      const before = (db?.reminders?.[from] || []).length;
      if (db?.reminders?.[from]) {
        db.reminders[from] = db.reminders[from].filter((r) => r.id !== arg);
        if (typeof saveDB === 'function') saveDB(db);
      }
      const after = (db?.reminders?.[from] || []).length;
      return await reply(before > after ? `🗑️ Deleted reminder *#${arg}*.` : `⚠️ Reminder *#${arg}* not found.`), true;
    }
  } catch (err) {
    console.error(`[extras_more:${cmd}]`, err.message);
    await reply(`❌ *${cmd} error:* ${err.message}`);
    return true;
  }

  return false;
}

module.exports = { handleExtrasMore, EXTRA_MORE_CMDS };