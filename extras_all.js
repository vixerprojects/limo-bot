// extras_all.js — All-in-One Low-RAM Info, Music/Link & Utility/Fun Plugin (CommonJS)
// Zero extra npm packages required (uses axios + built-in Node modules only).
const axios = require('axios');
const crypto = require('crypto');
const dns = require('dns').promises;

const UA = 'Mozilla/5.0 (compatible; LimoBot/2.0)';
const cache = new Map();
function getCached(key) {
  const hit = cache.get(key);
  if (!hit || Date.now() > hit.exp) {
    cache.delete(key);
    return null;
  }
  return hit.val;
}
function setCached(key, val, ttlMs = 5 * 60 * 1000) {
  if (cache.size >= 100) cache.delete(cache.keys().next().value);
  cache.set(key, { val, exp: Date.now() + ttlMs });
  return val;
}

function parseSLNic(raw) {
  const nic = raw.trim().toUpperCase();
  let year, dayText;
  if (/^\d{9}[VX]$/.test(nic)) {
    year = 1900 + Number(nic.slice(0, 2));
    dayText = Number(nic.slice(2, 5));
  } else if (/^\d{12}$/.test(nic)) {
    year = Number(nic.slice(0, 4));
    dayText = Number(nic.slice(4, 7));
  } else {
    return null;
  }
  const gender = dayText > 500 ? 'Female' : 'Male';
  let dayOfYear = dayText > 500 ? dayText - 500 : dayText;
  if (dayOfYear < 1 || dayOfYear > 366) return null;

  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const months = [
    ['January', 31], ['February', 29], ['March', 31], ['April', 30],
    ['May', 31], ['June', 30], ['July', 31], ['August', 31],
    ['September', 30], ['October', 31], ['November', 30], ['December', 31],
  ];
  let mIdx = 0;
  let d = dayOfYear;
  while (mIdx < 12 && d > months[mIdx][1]) {
    d -= months[mIdx][1];
    mIdx++;
  }
  if (!isLeap && mIdx === 1 && d === 29) d = 28;
  const age = new Date().getFullYear() - year;
  return { nic, year, month: months[mIdx]?.[0] || '?', day: d, gender, age };
}

const ALL_EXTRAS_CMDS = [
  'crypto', 'weather', 'apisites', 'nic', 'define', 'dict', 'country',
  'github', 'npm', 'pypi', 'book', 'recipe', 'time', 'earthquake', 'iss',
  'lyrics', 'itunes', 'deezer', 'resolve', 'unshorten',
  'qr', 'short', 'currency', 'calc', 'unit', 'color', 'genpass', 'uuid',
  'hash', 'encode', 'text', 'json', 'ip', 'dns', 'headers',
  'joke', 'inspire', 'fact', 'advice', 'fun', 'health',
];

async function handleExtrasCommand({ sock, from, msg, reply, cmd, args }) {
  if (!ALL_EXTRAS_CMDS.includes(cmd)) return false;
  const q = String(args || '').trim();
  const parts = q ? q.split(/\s+/) : [];

  try {
    // ───────── INFO & SRI LANKA ─────────
    if (cmd === 'crypto') {
      const coin = (parts[0] || 'bitcoin').toLowerCase();
      const ck = `crypto:${coin}`;
      let data = getCached(ck);
      if (!data) {
        const res = await axios.get(
          `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(coin)}&vs_currencies=usd,lkr&include_24hr_change=true`,
          { timeout: 10000 }
        );
        data = setCached(ck, res.data, 3 * 60 * 1000);
      }
      const c = data?.[coin];
      if (!c) return reply(`❌ Coin not found: *${coin}* (try \`bitcoin\`, \`ethereum\`, \`solana\`).`), true;
      const ch = Number(c.usd_24h_change || 0).toFixed(2);
      await reply(
        `💹 *${coin.toUpperCase()}*\n💵 USD: $${c.usd?.toLocaleString()}\n🇱🇰 LKR: Rs. ${c.lkr?.toLocaleString()}\n📊 24h: ${Number(ch) >= 0 ? '🟢 +' : '🔴 '}${ch}%`
      );
      return true;
    }

    if (cmd === 'weather') {
      const city = q || 'Colombo';
      const geo = await axios.get(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`,
        { timeout: 10000 }
      );
      const loc = geo.data?.results?.[0];
      if (!loc) return reply(`❌ City not found: *${city}*`), true;
      const w = await axios.get(
        `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,relative_humidity_2m,wind_speed_10m`,
        { timeout: 10000 }
      );
      const cur = w.data?.current;
      await reply(
        `🌦️ *Weather — ${loc.name}, ${loc.country || ''}*\n` +
        `🌡️ Temp: *${cur.temperature_2m}°C*\n💧 Humidity: *${cur.relative_humidity_2m}%*\n💨 Wind: *${cur.wind_speed_10m} km/h*`
      );
      return true;
    }

    if (cmd === 'apisites') {
      const sites = [
        ['CoinGecko', 'https://api.coingecko.com/api/v3/ping'],
        ['Open-Meteo', 'https://api.open-meteo.com/v1/forecast?latitude=6.9271&longitude=79.8612&current=temperature_2m'],
        ['GitHub API', 'https://api.github.com'],
        ['Wikipedia', 'https://en.wikipedia.org/api/rest_v1/page/random/summary'],
      ];
      const results = await Promise.all(
        sites.map(async ([name, url]) => {
          const t0 = Date.now();
          try {
            const r = await axios.get(url, { timeout: 6000, headers: { 'User-Agent': UA } });
            return `• ${r.status < 400 ? '🟢' : '🟡'} *${name}* — ${Date.now() - t0}ms`;
          } catch {
            return `• 🔴 *${name}* — Down`;
          }
        })
      );
      await reply(`📡 *API STATUS*\n\n${results.join('\n')}`);
      return true;
    }

    if (cmd === 'nic') {
      if (!q) return reply('ℹ️ Usage: `.nic <SL NIC number>`'), true;
      const info = parseSLNic(q);
      if (!info) return reply('❌ Invalid Sri Lanka NIC number.'), true;
      await reply(
        `🪪 *NIC INFO*\n• NIC: \`${info.nic}\`\n• Gender: *${info.gender}*\n• Birthday: *${info.year} ${info.month} ${info.day}*\n• Approx. Age: *${info.age}*`
      );
      return true;
    }

    if (cmd === 'define' || cmd === 'dict') {
      if (!q) return reply('ℹ️ Usage: `.define <word>`'), true;
      const res = await axios.get(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(q)}`, { timeout: 10000 });
      const entry = res.data?.[0];
      const meaning = entry?.meanings?.[0];
      const def = meaning?.definitions?.[0]?.definition;
      if (!def) return reply(`❌ No definition found for *${q}*.`), true;
      await reply(`📖 *${entry.word}* _(${meaning.partOfSpeech})_\n\n${def}`);
      return true;
    }

    if (cmd === 'country') {
      if (!q) return reply('ℹ️ Usage: `.country <name>`'), true;
      const res = await axios.get(`https://restcountries.com/v3.1/name/${encodeURIComponent(q)}`, { timeout: 10000 });
      const c = res.data?.[0];
      if (!c) return reply(`❌ Country not found: *${q}*`), true;
      const cur = Object.values(c.currencies || {})[0];
      await reply(
        `🌍 *${c.name.common}*\n• Capital: *${c.capital?.[0] || 'N/A'}*\n• Region: *${c.region}*\n` +
        `• Population: *${c.population?.toLocaleString()}*\n• Currency: *${cur ? `${cur.name} (${cur.symbol || ''})` : 'N/A'}*`
      );
      return true;
    }

    if (cmd === 'github') {
      if (!q) return reply('ℹ️ Usage: `.github <user>` or `.github <owner/repo>`'), true;
      const isRepo = q.includes('/');
      const url = isRepo ? `https://api.github.com/repos/${q}` : `https://api.github.com/users/${q}`;
      const res = await axios.get(url, { timeout: 10000, headers: { 'User-Agent': UA } });
      const d = res.data;
      if (isRepo) {
        await reply(`🐙 *${d.full_name}*\n${d.description || ''}\n⭐ ${d.stargazers_count}  •  🍴 ${d.forks_count}  •  🛠️ ${d.language || 'N/A'}\n🔗 ${d.html_url}`);
      } else {
        await reply(`🐙 *${d.login}* ${d.name ? `(${d.name})` : ''}\n${d.bio || ''}\n📦 Repos: ${d.public_repos}  •  👥 Followers: ${d.followers}\n🔗 ${d.html_url}`);
      }
      return true;
    }

    if (cmd === 'npm') {
      if (!q) return reply('ℹ️ Usage: `.npm <package>`'), true;
      const res = await axios.get(`https://registry.npmjs.org/${encodeURIComponent(q)}/latest`, { timeout: 10000 });
      const d = res.data;
      await reply(`📦 *npm: ${d.name}* \`v${d.version}\`\n${d.description || ''}\n🔗 https://www.npmjs.com/package/${d.name}`);
      return true;
    }

    if (cmd === 'pypi') {
      if (!q) return reply('ℹ️ Usage: `.pypi <package>`'), true;
      const res = await axios.get(`https://pypi.org/pypi/${encodeURIComponent(q)}/json`, { timeout: 10000 });
      const i = res.data?.info;
      await reply(`🐍 *PyPI: ${i.name}* \`v${i.version}\`\n${i.summary || ''}\n🔗 ${i.project_url || i.package_url}`);
      return true;
    }

    if (cmd === 'book') {
      if (!q) return reply('ℹ️ Usage: `.book <title>`'), true;
      const res = await axios.get(`https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=3`, { timeout: 10000 });
      const list = (res.data?.docs || []).map(
        (b, i) => `${i + 1}. *${b.title}* — ${b.author_name?.[0] || 'Unknown'} (${b.first_publish_year || '?'})`
      );
      await reply(list.length ? `📚 *Book Search:*\n\n${list.join('\n')}` : `❌ No books found for *${q}*.`);
      return true;
    }

    if (cmd === 'recipe') {
      if (!q) return reply('ℹ️ Usage: `.recipe <food>`'), true;
      const res = await axios.get(`https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(q)}`, { timeout: 10000 });
      const m = res.data?.meals?.[0];
      if (!m) return reply(`❌ No recipe found for *${q}*.`), true;
      await reply(`🍲 *${m.strMeal}* (${m.strArea || ''} • ${m.strCategory || ''})\n\n${(m.strInstructions || '').slice(0, 700)}...`);
      return true;
    }

    if (cmd === 'time') {
      const tz = q || 'Asia/Colombo';
      try {
        const now = new Intl.DateTimeFormat('en-GB', {
          timeZone: tz, dateStyle: 'full', timeStyle: 'medium',
        }).format(new Date());
        await reply(`🕒 *Time (${tz}):*\n${now}`);
      } catch {
        await reply(`❌ Invalid timezone. Try \`Asia/Colombo\`, \`UTC\`, \`Europe/London\`.`);
      }
      return true;
    }

    if (cmd === 'earthquake') {
      const res = await axios.get(
        'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson',
        { timeout: 10000 }
      );
      const list = (res.data?.features || []).slice(0, 5).map(
        (f) => `• *M${f.properties.mag}* — ${f.properties.place}`
      );
      await reply(`🌎 *Latest Earthquakes (M4.5+)*\n\n${list.join('\n') || 'None reported.'}`);
      return true;
    }

    if (cmd === 'iss') {
      const res = await axios.get('https://api.wheretheiss.at/v1/satellites/25544', { timeout: 10000 });
      const d = res.data;
      await reply(`🛰️ *ISS Position*\n• Lat: \`${d.latitude.toFixed(4)}\`\n• Lon: \`${d.longitude.toFixed(4)}\`\n• Alt: *${d.altitude.toFixed(1)} km*\n• Speed: *${d.velocity.toFixed(0)} km/h*`);
      return true;
    }

    // ───────── MUSIC & LINK HELPERS ─────────
    if (cmd === 'lyrics') {
      if (!q.includes('-')) return reply('ℹ️ Usage: `.lyrics <artist - title>`'), true;
      const [artist, ...rest] = q.split('-');
      const title = rest.join('-').trim();
      const res = await axios.get(
        `https://api.lyrics.ovh/v1/${encodeURIComponent(artist.trim())}/${encodeURIComponent(title)}`,
        { timeout: 12000 }
      );
      const text = String(res.data?.lyrics || '').trim();
      if (!text) return reply('❌ Lyrics not found.'), true;
      await reply(`🎤 *${title}* — _${artist.trim()}_\n\n${text.slice(0, 3200)}`);
      return true;
    }

    if (cmd === 'itunes') {
      if (!q) return reply('ℹ️ Usage: `.itunes <song name>`'), true;
      const res = await axios.get(
        `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&limit=1`,
        { timeout: 10000 }
      );
      const t = res.data?.results?.[0];
      if (!t) return reply('❌ Song not found on iTunes.'), true;
      if (t.previewUrl) {
        await sock.sendMessage(
          from,
          { audio: { url: t.previewUrl }, mimetype: 'audio/mp4', fileName: `${t.trackName}.m4a` },
          { quoted: msg }
        );
      }
      await reply(`🎵 *${t.trackName}* — ${t.artistName}\n💿 Album: ${t.collectionName || 'N/A'}\n🔗 ${t.trackViewUrl}`);
      return true;
    }

    if (cmd === 'deezer') {
      if (!q) return reply('ℹ️ Usage: `.deezer <song name>`'), true;
      const res = await axios.get(`https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=1`, { timeout: 10000 });
      const t = res.data?.data?.[0];
      if (!t) return reply('❌ Song not found on Deezer.'), true;
      if (t.preview) {
        await sock.sendMessage(
          from,
          { audio: { url: t.preview }, mimetype: 'audio/mpeg', fileName: `${t.title}.mp3` },
          { quoted: msg }
        );
      }
      await reply(`🎵 *${t.title}* — ${t.artist?.name}\n🔗 ${t.link}`);
      return true;
    }

    if (cmd === 'resolve' || cmd === 'unshorten') {
      if (!/^https?:\/\//i.test(q)) return reply(`ℹ️ Usage: \`.${cmd} <url>\``), true;
      const res = await axios.head(q, {
        timeout: 12000, maxRedirects: 10, validateStatus: () => true, headers: { 'User-Agent': UA },
      });
      const finalUrl = res.request?.res?.responseUrl || q;
      const ct = res.headers['content-type'] || 'unknown';
      await reply(`🔗 *Resolved URL:*\n${finalUrl}\n📄 Type: \`${ct}\``);
      return true;
    }

    // ───────── UTILITY & FUN ─────────
    if (cmd === 'qr') {
      if (!q) return reply('ℹ️ Usage: `.qr <text or link>`'), true;
      const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=${encodeURIComponent(q)}`;
      await sock.sendMessage(from, { image: { url: qrUrl }, caption: `📱 QR Code for:\n${q}` }, { quoted: msg });
      return true;
    }

    if (cmd === 'short') {
      if (!/^https?:\/\//i.test(q)) return reply('ℹ️ Usage: `.short <url>`'), true;
      const res = await axios.get(`https://tinyurl.com/api-create.php?url=${encodeURIComponent(q)}`, { timeout: 10000 });
      await reply(`✂️ *Short URL:*\n${res.data}`);
      return true;
    }

    if (cmd === 'currency') {
      const [amtRaw, fromCur, toCur] = parts;
      const amt = parseFloat(amtRaw);
      if (!amt || !fromCur || !toCur) return reply('ℹ️ Usage: `.currency 100 USD LKR`'), true;
      const res = await axios.get(
        `https://open.er-api.com/v6/latest/${encodeURIComponent(fromCur.toUpperCase())}`,
        { timeout: 10000 }
      );
      const rate = res.data?.rates?.[toCur.toUpperCase()];
      if (!rate) return reply('❌ Unknown currency code.'), true;
      await reply(`💱 *${amt} ${fromCur.toUpperCase()}* = *${(amt * rate).toLocaleString(undefined, { maximumFractionDigits: 2 })} ${toCur.toUpperCase()}*`);
      return true;
    }

    if (cmd === 'calc') {
      if (parts[0]?.toLowerCase() === 'bmi' && parts.length >= 3) {
        const kg = parseFloat(parts[1]), cm = parseFloat(parts[2]);
        const bmi = kg / ((cm / 100) ** 2);
        const cat = bmi < 18.5 ? 'Underweight' : bmi < 25 ? 'Normal' : bmi < 30 ? 'Overweight' : 'Obese';
        await reply(`⚖️ *BMI:* *${bmi.toFixed(1)}* (${cat})`);
        return true;
      }
      if (parts[0]?.toLowerCase() === 'age' && parts[1]) {
        const dob = new Date(parts[1]);
        if (Number.isNaN(dob.getTime())) return reply('ℹ️ Usage: `.calc age YYYY-MM-DD`'), true;
        const years = Math.floor((Date.now() - dob.getTime()) / (365.25 * 24 * 3600 * 1000));
        await reply(`🎂 *Age:* *${years}* years`);
        return true;
      }
      return reply('ℹ️ Usage:\n• `.calc bmi <kg> <cm>`\n• `.calc age <YYYY-MM-DD>`'), true;
    }

    if (cmd === 'health' && parts[0]?.toLowerCase() === 'bmr' && parts.length >= 4) {
      const kg = parseFloat(parts[1]), cm = parseFloat(parts[2]), age = parseFloat(parts[3]);
      const bmr = 10 * kg + 6.25 * cm - 5 * age + 5;
      await reply(`🔥 *Estimated BMR (male ref):* *${Math.round(bmr)} kcal/day*`);
      return true;
    }

    if (cmd === 'unit' && parts.length >= 3) {
      const val = parseFloat(parts[0]), u1 = parts[1].toLowerCase(), u2 = parts[2].toLowerCase();
      const map = {
        km_mi: val * 0.621371, mi_km: val / 0.621371,
        kg_lb: val * 2.20462, lb_kg: val / 2.20462,
        c_f: (val * 9) / 5 + 32, f_c: ((val - 32) * 5) / 9,
        m_ft: val * 3.28084, ft_m: val / 3.28084,
      };
      const out = map[`${u1}_${u2}`];
      if (out === undefined || Number.isNaN(out)) return reply('ℹ️ Try: `km mi`, `kg lb`, `c f`, `m ft`'), true;
      await reply(`📏 *${val} ${u1}* = *${out.toFixed(2)} ${u2}*`);
      return true;
    }

    if (cmd === 'color') {
      const hex = q.replace('#', '');
      if (!/^[0-9a-fA-F]{6}$/.test(hex)) return reply('ℹ️ Usage: `.color #38bdf8`'), true;
      const r = parseInt(hex.slice(0, 2), 16), g = parseInt(hex.slice(2, 4), 16), b = parseInt(hex.slice(4, 6), 16);
      await reply(`🎨 *#${hex.toUpperCase()}*\n• RGB: \`rgb(${r}, ${g}, ${b})\``);
      return true;
    }

    if (cmd === 'genpass') {
      const len = Math.min(64, Math.max(6, parseInt(parts[0], 10) || 16));
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*';
      const bytes = crypto.randomBytes(len);
      const pw = Array.from(bytes, (b) => chars[b % chars.length]).join('');
      await reply(`🔐 \`${pw}\``);
      return true;
    }

    if (cmd === 'uuid') {
      const n = Math.min(10, Math.max(1, parseInt(parts[0], 10) || 1));
      const out = Array.from({ length: n }, () => crypto.randomUUID()).join('\n');
      await reply(`🆔 *UUID:*\n${out}`);
      return true;
    }

    if (cmd === 'hash') {
      const algo = ['md5', 'sha1', 'sha256', 'sha512'].includes((parts[0] || '').toLowerCase())
        ? parts.shift().toLowerCase()
        : 'sha256';
      const text = parts.join(' ');
      if (!text) return reply('ℹ️ Usage: `.hash [sha256|md5] <text>`'), true;
      await reply(`#️⃣ *${algo.toUpperCase()}:*\n\`${crypto.createHash(algo).update(text).digest('hex')}\``);
      return true;
    }

    if (cmd === 'encode') {
      const mode = (parts.shift() || '').toLowerCase();
      const text = parts.join(' ');
      if (!text) return reply('ℹ️ Usage: `.encode <b64|b64d|url|urld> <text>`'), true;
      const out =
        mode === 'b64' ? Buffer.from(text).toString('base64') :
        mode === 'b64d' ? Buffer.from(text, 'base64').toString('utf8') :
        mode === 'url' ? encodeURIComponent(text) :
        mode === 'urld' ? decodeURIComponent(text) : null;
      await reply(out !== null ? `🔤 \`${out}\`` : 'ℹ️ Modes: `b64`, `b64d`, `url`, `urld`');
      return true;
    }

    if (cmd === 'text') {
      const mode = (parts.shift() || '').toLowerCase();
      const text = parts.join(' ');
      if (!text) return reply('ℹ️ Usage: `.text <upper|lower|rev|count> <text>`'), true;
      const out =
        mode === 'upper' ? text.toUpperCase() :
        mode === 'lower' ? text.toLowerCase() :
        mode === 'rev' ? [...text].reverse().join('') :
        mode === 'count' ? `Chars: ${text.length} | Words: ${text.split(/\s+/).length}` : null;
      await reply(out !== null ? out : 'ℹ️ Modes: `upper`, `lower`, `rev`, `count`');
      return true;
    }

    if (cmd === 'json') {
      const text = parts.join(' ');
      if (!text) return reply('ℹ️ Usage: `.json <json string>`'), true;
      await reply(`\`\`\`json\n${JSON.stringify(JSON.parse(text), null, 2).slice(0, 3000)}\n\`\`\``);
      return true;
    }

    if (cmd === 'ip') {
      const target = parts[0] || '';
      const res = await axios.get(`http://ip-api.com/json/${encodeURIComponent(target)}`, { timeout: 10000 });
      const d = res.data;
      if (d.status !== 'success') return reply('❌ Invalid IP or domain.'), true;
      await reply(`🌐 *IP:* \`${d.query}\`\n• Country: *${d.country}*\n• City: *${d.city}*\n• ISP: *${d.isp}*`);
      return true;
    }

    if (cmd === 'dns') {
      if (!q) return reply('ℹ️ Usage: `.dns <domain>`'), true;
      const addrs = await dns.resolve4(q);
      await reply(`🧭 *DNS A (${q}):*\n${addrs.map((a) => `• \`${a}\``).join('\n')}`);
      return true;
    }

    if (cmd === 'headers') {
      if (!/^https?:\/\//i.test(q)) return reply('ℹ️ Usage: `.headers <url>`'), true;
      const res = await axios.head(q, { timeout: 10000, validateStatus: () => true });
      const lines = Object.entries(res.headers).slice(0, 12).map(([k, v]) => `• *${k}:* ${String(v).slice(0, 80)}`);
      await reply(`📋 *HTTP ${res.status} Headers*\n${lines.join('\n')}`);
      return true;
    }

    if (cmd === 'joke') {
      const res = await axios.get('https://official-joke-api.appspot.com/random_joke', { timeout: 10000 });
      await reply(`😂 ${res.data.setup}\n\n👉 *${res.data.punchline}*`);
      return true;
    }

    if (cmd === 'inspire') {
      const res = await axios.get('https://zenquotes.io/api/random', { timeout: 10000 });
      const item = res.data?.[0];
      await reply(`✨ _"${item.q}"_\n— *${item.a}*`);
      return true;
    }

    if (cmd === 'fact') {
      const res = await axios.get('https://uselessfacts.jsph.pl/api/v2/facts/random?language=en', { timeout: 10000 });
      await reply(`💡 *Fact:* ${res.data.text}`);
      return true;
    }

    if (cmd === 'advice') {
      const res = await axios.get('https://api.adviceslip.com/advice', { timeout: 10000 });
      await reply(`🧠 *Advice:* ${res.data?.slip?.advice}`);
      return true;
    }

    if (cmd === 'fun') {
      const m = (parts[0] || '').toLowerCase();
      if (m === 'dice') return reply(`🎲 Rolled: *${Math.floor(Math.random() * 6) + 1}*`), true;
      if (m === 'coin') return reply(`🪙 *${Math.random() < 0.5 ? 'Heads' : 'Tails'}*`), true;
      if (m === '8ball') {
        const ans = ['Yes! ✅', 'No ❌', 'Maybe 🤔', 'Definitely! 🔥', 'Ask again later ⏳'];
        return reply(`🎱 *${ans[Math.floor(Math.random() * ans.length)]}*`), true;
      }
      return reply('ℹ️ Usage: `.fun <dice|coin|8ball>`'), true;
    }

    return true;
  } catch (err) {
    await reply(`⚠️ *${cmd}* error: ${err?.message || 'Request failed'}`);
    return true;
  }
}

module.exports = { handleExtrasCommand, ALL_EXTRAS_CMDS };