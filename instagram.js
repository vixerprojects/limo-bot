const axios = require('axios');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { rapidApiPool } = require('./key_pool');
const { askReply } = require('./replyStore');

let btch = null;
try {
  btch = require('btch-downloader');
} catch {}

const execFileAsync = promisify(execFile);
const MAX_MEDIA_BYTES = 45 * 1024 * 1024;
const MAX_ITEMS = 20;

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

function getYtDlpBin() {
  const candidates = [
    path.join(__dirname, 'yt-dlp'),
    '/home/container/yt-dlp'
  ];
  for (const bin of candidates) {
    if (fs.existsSync(bin)) {
      try { fs.chmodSync(bin, 0o755); } catch {}
      return bin;
    }
  }
  return 'yt-dlp';
}

function getCookiesArgs() {
  const candidates = [
    path.join(__dirname, 'cookies.txt'),
    '/home/container/cookies.txt'
  ];
  const found = candidates.find((p) => fs.existsSync(p));
  return found ? ['--cookies', found] : [];
}

function detectPlatform(url) {
  try {
    const u = new URL(url.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const host = u.hostname.toLowerCase();
    if (/(^|\.)instagram\.com$/.test(host)) return 'instagram';
    if (/(^|\.)(facebook\.com|fb\.watch|fb\.com)$/.test(host)) return 'facebook';
    if (/(^|\.)(threads\.net|threads\.com)$/.test(host)) return 'threads';
    if (/(^|\.)(reddit\.com|redd\.it)$/.test(host)) return 'reddit';
    return null;
  } catch {
    return null;
  }
}

async function editStatus(sock, from, statusKey, text) {
  if (!statusKey) return;
  try {
    await sock.sendMessage(from, { text, edit: statusKey });
  } catch {}
}

function decodeHtmlUrl(raw) {
  return String(raw || '')
    .replace(/&amp;/g, '&')
    .replace(/\\u0026/g, '&')
    .replace(/\\u0025/g, '%')
    .replace(/\\u002F/gi, '/')
    .replace(/\\\//g, '/')
    .replace(/\\"/g, '"')
    .trim();
}

function urlBaseKey(u) {
  try {
    const parsed = new URL(u);
    return parsed.origin + parsed.pathname;
  } catch {
    return u;
  }
}

function dedupeMedia(items) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    if (!item?.url || !item.url.startsWith('http')) continue;
    const key = urlBaseKey(item.url);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= MAX_ITEMS) break;
  }
  return out;
}

function pickBestResource(node) {
  if (!node) return null;
  if (node.video_url) return { url: decodeHtmlUrl(node.video_url), type: 'video' };
  const resources = Array.isArray(node.display_resources) ? node.display_resources : [];
  if (resources.length) {
    const best = [...resources].sort((a, b) => (b.config_width || 0) - (a.config_width || 0))[0];
    if (best?.src) return { url: decodeHtmlUrl(best.src), type: 'image' };
  }
  if (node.display_url) return { url: decodeHtmlUrl(node.display_url), type: 'image' };
  return null;
}

function extractFromMediaObject(media) {
  if (!media || typeof media !== 'object') return [];
  const edges = media.edge_sidecar_to_children?.edges;
  if (Array.isArray(edges) && edges.length) {
    return edges.map((e) => pickBestResource(e?.node)).filter(Boolean);
  }
  const single = pickBestResource(media);
  return single ? [single] : [];
}

function parseInstagramJsonFromHtml(html) {
  const results = [];

  const scriptJsonPatterns = [
    /"shortcode_media"\s*:\s*(\{[\s\S]*?"__typename"\s*:\s*"Graph(?:Image|Video|Sidecar)"[\s\S]*?\})\s*[,}]/,
    /window\.__additionalDataLoaded\([^,]+,\s*(\{[\s\S]*?\})\);/,
    /contextJSON"\s*:\s*"((?:\\.|[^"\\])*)"/
  ];

  for (const re of scriptJsonPatterns) {
    const m = html.match(re);
    if (!m?.[1]) continue;
    try {
      const raw = re.source.startsWith('contextJSON') ? JSON.parse(`"${m[1]}"`) : m[1];
      const parsed = JSON.parse(raw);
      const media =
        parsed?.graphql?.shortcode_media ||
        parsed?.gql_data?.shortcode_media ||
        parsed?.shortcode_media ||
        parsed;
      const items = extractFromMediaObject(media);
      if (items.length) {
        results.push(...items);
        break;
      }
    } catch {
      continue;
    }
  }

  if (!results.length) {
    const videos = [...html.matchAll(/"video_url"\s*:\s*"([^"]+)"/gi)].map((m) => ({
      url: decodeHtmlUrl(m[1]),
      type: 'video'
    }));

    const resArrays = [...html.matchAll(/"display_resources"\s*:\s*(\[[^\]]+\])/gi)];
    const bestImages = [];
    for (const m of resArrays) {
      try {
        const arr = JSON.parse(m[1].replace(/\\"/g, '"'));
        const best = arr.sort((a, b) => (b.config_width || 0) - (a.config_width || 0))[0];
        if (best?.src) bestImages.push({ url: decodeHtmlUrl(best.src), type: 'image' });
      } catch {}
    }

    const displayUrls = [...html.matchAll(/"display_url"\s*:\s*"([^"]+)"/gi)].map((m) => ({
      url: decodeHtmlUrl(m[1]),
      type: 'image'
    }));

    results.push(...videos, ...(bestImages.length ? bestImages : displayUrls));
  }

  if (!results.length) {
    const ogVideo = [...html.matchAll(/<meta[^>]+property=["']og:video(?::secure_url)?["'][^>]+content=["']([^"']+)["']/gi)]
      .map((m) => ({ url: decodeHtmlUrl(m[1]), type: 'video' }));
    const ogImage = [...html.matchAll(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/gi)]
      .map((m) => ({ url: decodeHtmlUrl(m[1]), type: 'image' }));
    results.push(...(ogVideo.length ? ogVideo : ogImage));
  }

  return dedupeMedia(results);
}

async function downloadBuffer(url, referer = 'https://www.instagram.com/', timeout = 30000) {
  const res = await axios.get(url, {
    responseType: 'arraybuffer',
    timeout,
    maxContentLength: MAX_MEDIA_BYTES,
    headers: {
      'User-Agent': BROWSER_UA,
      Referer: referer
    }
  });
  const contentType = String(res.headers['content-type'] || '').toLowerCase();
  const buffer = Buffer.from(res.data);
  if (!buffer.length || buffer.length > MAX_MEDIA_BYTES) return null;
  if (contentType.includes('text/html')) return null;
  return { buffer, contentType };
}

function collectBtchMedia(obj, out = []) {
  if (!obj) return out;
  if (typeof obj === 'string' && /^https?:\/\//i.test(obj)) {
    if (/threads\.(com|net)\/(share|@)/i.test(obj)) return out;
    const isVid = /\.(mp4|mov|webm)(\?|$)/i.test(obj) || /video/i.test(obj);
    out.push({ url: obj, type: isVid ? 'video' : 'image' });
    return out;
  }
  if (Array.isArray(obj)) {
    for (const item of obj) collectBtchMedia(item, out);
    return out;
  }
  if (typeof obj === 'object') {
    const objType = String(obj.type || obj.extension || '').toLowerCase();
    if (obj.url && typeof obj.url === 'string' && /^https?:\/\//i.test(obj.url) && !/threads\.(com|net)\/(share|@)/i.test(obj.url)) {
      const isVid = /video|mp4|mov|webm/.test(objType) || /\.(mp4|mov|webm)(\?|$)/i.test(obj.url);
      out.push({ url: obj.url, type: isVid ? 'video' : 'image' });
    }
    for (const key of ['medias', 'video', 'video_url', 'videos', 'download_url', 'media', 'result', 'data', 'image', 'images', 'image_urls']) {
      if (obj[key]) collectBtchMedia(obj[key], out);
    }
  }
  return out;
}

async function tryThreadsBtch(url) {
  if (!btch?.threads) return null;
  try {
    const cleanUrl = url.split('?')[0].replace(/threads\.com/i, 'threads.net');
    const data = await btch.threads(cleanUrl);
    console.log('[Threads BTCH]:', JSON.stringify(data).slice(0, 250));
    if (data?.result?.type === 'error' || data?.result?.status >= 400) return null;
    const items = dedupeMedia(collectBtchMedia(data));
    const videos = items.filter((i) => i.type === 'video');
    return videos.length ? videos : (items.length ? items : null);
  } catch (err) {
    console.error('[Threads BTCH Error]:', err.message);
    return null;
  }
}

async function tryYtDlpAll(url) {
  const bin = getYtDlpBin();
  const targetUrl = /threads\.(com|net)/i.test(url)
    ? url.split('?')[0].replace(/threads\.com/i, 'threads.net')
    : url;
  const tmpDir = path.join(os.tmpdir(), `limo_social_${Date.now()}_${Math.floor(Math.random() * 1000)}`);
  fs.mkdirSync(tmpDir, { recursive: true });
  try {
    await execFileAsync(
      bin,
      [
        '--no-warnings',
        '--no-check-certificates',
        '--geo-bypass',
        '--force-ipv4',
        ...getCookiesArgs(),
        '--max-downloads',
        String(MAX_ITEMS),
        '-f',
        'best[ext=mp4][filesize<45M]/bv*[ext=mp4][filesize<45M]+ba[ext=m4a]/best[filesize<45M]/best',
        '--merge-output-format',
        'mp4',
        '-o',
        path.join(tmpDir, 'item_%(autonumber)02d.%(ext)s'),
        targetUrl
      ],
      { timeout: 120000 }
    ).catch((err) => {
      console.error('[Social yt-dlp Error]:', String(err?.stderr || err?.message).slice(0, 300));
    });

    const files = fs
      .readdirSync(tmpDir)
      .filter((f) => !f.endsWith('.part') && !f.endsWith('.ytdl'))
      .sort();

    const results = [];
    for (const f of files) {
      const fullPath = path.join(tmpDir, f);
      const stat = fs.statSync(fullPath);
      if (stat.size <= 0 || stat.size > MAX_MEDIA_BYTES) continue;
      const ext = path.extname(f).toLowerCase();
      const isVideo = ['.mp4', '.mov', '.mkv', '.webm'].includes(ext);
      results.push({
        buffer: fs.readFileSync(fullPath),
        type: isVideo ? 'video' : 'image',
        filename: f,
        mimetype: isVideo ? 'video/mp4' : ext === '.png' ? 'image/png' : 'image/jpeg'
      });
    }
    return results.length ? results : null;
  } catch {
    return null;
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  }
}

async function tryInstagramRapidApi(url) {
  if (!rapidApiPool.size) return null;

  const host =
    process.env.RAPIDAPI_IG_HOST ||
    'instagram-downloader-download-instagram-stories-videos4.p.rapidapi.com';
  const endpoint =
    process.env.RAPIDAPI_IG_URL || `https://${host}/convert`;

  try {
    const res = await rapidApiPool.run((apiKey) =>
      axios.get(endpoint, {
        params: { url },
        timeout: 25000,
        headers: {
          'x-rapidapi-key': apiKey,
          'x-rapidapi-host': host
        }
      })
    );

    const media = res.data?.media;
    if (!Array.isArray(media) || !media.length) return null;

    const items = media
      .filter((m) => m?.url && String(m.url).startsWith('http'))
      .map((m) => ({
        url: String(m.url),
        type: String(m.type || '').toLowerCase().includes('video') ? 'video' : 'image'
      }));

    const unique = dedupeMedia(items);
    return unique.length ? unique : null;
  } catch (err) {
    console.error('RapidAPI IG error:', err.response?.status || '', err.response?.data?.message || err.message);
    return null;
  }
}

async function tryThreadsRapidApi(url) {
  if (!rapidApiPool.size) return null;

  const host =
    process.env.RAPIDAPI_THREADS_HOST ||
    process.env.RAPIDAPI_IG_HOST ||
    '';
  const endpoint =
    process.env.RAPIDAPI_THREADS_URL ||
    (host ? `https://${host}/convert` : '');

  if (!host || !endpoint) return null;

  try {
    const cleanUrl = url.split('?')[0];
    const res = await rapidApiPool.run((apiKey) =>
      axios.get(endpoint, {
        params: { url: cleanUrl },
        timeout: 20000,
        headers: {
          'x-rapidapi-key': apiKey,
          'x-rapidapi-host': host
        }
      })
    );

    console.log('[Threads RapidAPI]:', JSON.stringify(res.data).slice(0, 1000));
    const items = dedupeMedia(collectBtchMedia(res.data));
    const videos = items.filter((i) => i.type === 'video');
    return videos.length ? videos : (items.length ? items : null);
  } catch (err) {
    console.error('[Threads RapidAPI Error]:', err.response?.status || '', err.response?.data?.message || err.message);
    return null;
  }
}

async function tryInstagramMeta(url) {
  const clean = url.split('?')[0].replace(/\/+$/, '');
  const shortcodeMatch = clean.match(/\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i);
  const shortcode = shortcodeMatch?.[1];

  const candidates = [
    ...(shortcode ? [`https://www.instagram.com/p/${shortcode}/embed/captioned/`] : []),
    `${clean}/embed/captioned/`,
    url
  ];

  for (const target of [...new Set(candidates)]) {
    try {
      const res = await axios.get(target, {
        timeout: 20000,
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
          Referer: 'https://www.instagram.com/'
        }
      });
      const items = parseInstagramJsonFromHtml(String(res.data || ''));
      if (items.length) return items;
    } catch {
      continue;
    }
  }
  return null;
}

async function resolveFinalUrl(url) {
  try {
    const res = await axios.get(url, {
      timeout: 12000,
      maxRedirects: 6,
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      },
      validateStatus: () => true
    });
    return res.request?.res?.responseUrl || url;
  } catch {
    return url;
  }
}

async function tryFacebookMeta(url) {
  const resolved = /fb\.watch|\/share\//i.test(url) ? await resolveFinalUrl(url) : url;
  const pluginUrl = `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(resolved)}&show_text=0`;
  const candidates = [
    resolved,
    resolved.replace('www.facebook.com', 'm.facebook.com'),
    resolved.replace('www.facebook.com', 'mbasic.facebook.com'),
    pluginUrl
  ];
  const collected = [];

  for (const target of [...new Set(candidates)]) {
    try {
      const res = await axios.get(target, {
        timeout: 20000,
        maxRedirects: 6,
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
          'Sec-Fetch-Dest': 'document',
          'Sec-Fetch-Mode': 'navigate',
          'Sec-Fetch-Site': 'none'
        },
        validateStatus: () => true
      });
      const html = String(res.data || '');

      const hdVideos = [
        ...html.matchAll(/"browser_native_hd_url"\s*:\s*"([^"]+)"/gi),
        ...html.matchAll(/"playable_url_quality_hd"\s*:\s*"([^"]+)"/gi),
        ...html.matchAll(/"hd_src_no_ratelimit"\s*:\s*"([^"]+)"/gi),
        ...html.matchAll(/"hd_src"\s*:\s*"([^"]+)"/gi)
      ].map((m) => ({ url: decodeHtmlUrl(m[1]), type: 'video' }));

      const sdVideos = [
        ...html.matchAll(/"browser_native_sd_url"\s*:\s*"([^"]+)"/gi),
        ...html.matchAll(/"playable_url"\s*:\s*"([^"]+)"/gi),
        ...html.matchAll(/"sd_src_no_ratelimit"\s*:\s*"([^"]+)"/gi),
        ...html.matchAll(/"sd_src"\s*:\s*"([^"]+)"/gi),
        ...html.matchAll(/"progressive_url"\s*:\s*"([^"]+)"/gi),
        ...html.matchAll(/<meta[^>]+property=["']og:video(?::secure_url)?["'][^>]+content=["']([^"']+)["']/gi)
      ].map((m) => ({ url: decodeHtmlUrl(m[1]), type: 'video' }));

      if (hdVideos.length) collected.push(...hdVideos);
      else if (sdVideos.length) collected.push(...sdVideos);
      if (collected.length) break;
    } catch {
      continue;
    }
  }

  if (!collected.length) {
    try {
      const res = await axios.get(resolved, { timeout: 15000, headers: { 'User-Agent': BROWSER_UA } });
      const html = String(res.data || '');
      const imgs = [...html.matchAll(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/gi)]
        .map((m) => ({ url: decodeHtmlUrl(m[1]), type: 'image' }));
      collected.push(...imgs);
    } catch {}
  }

  const unique = dedupeMedia(collected);
  return unique.length ? unique : null;
}

async function tryThreadsMeta(url) {
  let fallbackImages = [];
  const uas = [
    BROWSER_UA,
    'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)'
  ];

  for (const ua of uas) {
    try {
      const res = await axios.get(url, {
        timeout: 20000,
        maxRedirects: 6,
        headers: {
          'User-Agent': ua,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9'
        },
        validateStatus: () => true
      });
      const html = String(res.data || '');

      const videos = [
        ...html.matchAll(/<meta[^>]+property=["']og:video(?::secure_url)?["'][^>]+content=["']([^"']+)["']/gi),
        ...html.matchAll(/"video_versions"\s*:\s*\[\s*\{[^}]*?"url"\s*:\s*"([^"]+)"/gi),
        ...html.matchAll(/"video_url"\s*:\s*"([^"]+)"/gi),
        ...html.matchAll(/"playback_url"\s*:\s*"([^"]+)"/gi)
      ].map((m) => ({ url: decodeHtmlUrl(m[1]), type: 'video' }));

      if (videos.length) {
        return { videos: dedupeMedia(videos), images: [] };
      }

      if (!fallbackImages.length) {
        const imgs = [
          ...html.matchAll(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/gi)
        ].map((m) => ({ url: decodeHtmlUrl(m[1]), type: 'image' }));
        fallbackImages = dedupeMedia(imgs);
      }
    } catch {
      continue;
    }
  }

  return { videos: [], images: fallbackImages };
}

async function tryRedditMeta(url) {
  try {
    const clean = url.split('?')[0].replace(/\/+$/, '');
    const jsonUrl = clean.endsWith('.json') ? clean : `${clean}.json`;
    const res = await axios.get(jsonUrl, {
      timeout: 15000,
      headers: { 'User-Agent': BROWSER_UA }
    });
    const post = res.data?.[0]?.data?.children?.[0]?.data;
    if (!post) return null;
    const img = post.url_overridden_by_dest || post.url || '';
    if (/\.(jpe?g|png|webp)$/i.test(img)) {
      return [{ url: img, type: 'image' }];
    }
    return null;
  } catch {
    return null;
  }
}

async function sendMediaItem({ sock, from, msg, buffer, isVideo, mimetype, filename, asDoc, caption }) {
  if (asDoc) {
    await sock.sendMessage(
      from,
      {
        document: buffer,
        mimetype: mimetype || (isVideo ? 'video/mp4' : 'image/jpeg'),
        fileName: filename || (isVideo ? 'media.mp4' : 'photo.jpg'),
        caption
      },
      { quoted: msg }
    );
    return;
  }

  if (isVideo) {
    await sock.sendMessage(
      from,
      { video: buffer, mimetype: mimetype || 'video/mp4', caption },
      { quoted: msg }
    );
  } else {
    await sock.sendMessage(
      from,
      { image: buffer, caption },
      { quoted: msg }
    );
  }
}

const PLATFORM_INFO = {
  instagram: { label: 'Instagram', icon: '📸', usage: '.ig', referer: 'https://www.instagram.com/', ex: '.ig https://www.instagram.com/p/... doc' },
  facebook: { label: 'Facebook', icon: '📘', usage: '.fb', referer: 'https://www.facebook.com/', ex: '.fb https://fb.watch/... doc' },
  threads: { label: 'Threads', icon: '🧵', usage: '.threads', referer: 'https://www.threads.net/', ex: '.threads https://www.threads.net/@.../post/...' },
  reddit: { label: 'Reddit', icon: '👽', usage: '.reddit', referer: 'https://www.reddit.com/', ex: '.reddit https://www.reddit.com/r/...' }
};

async function runSocialDownload({ sock, from, msg, url, platform, asDoc, botName }) {
  const { label, icon, referer } = PLATFORM_INFO[platform];

  const statusMsg = await sock.sendMessage(
    from,
    { text: `🔍 *Peek-a-boo! Checking ${label}...* 🌸\n━━━━━━━━\nHold on a sec, looking for your files~ ✨` },
    { quoted: msg }
  );
  const statusKey = statusMsg?.key;

  try {
    await editStatus(
      sock, from, statusKey,
      `📥 *Grabbing your ${label} media...* 💖\n━━━━━━━━\nAlmost there, stay cute~ ⏳`
    );

    // 1. Instagram RapidAPI (posts, reels & stories)
    if (platform === 'instagram' && rapidApiPool.size) {
      const rapidItems = await tryInstagramRapidApi(url);
      if (rapidItems?.length) {
        let sent = 0;
        for (let i = 0; i < rapidItems.length; i++) {
          const item = rapidItems[i];
          const dl = await downloadBuffer(item.url, referer).catch(() => null);
          if (!dl) continue;
          const isVideo = item.type === 'video' || dl.contentType.includes('video');
          const ext = isVideo ? '.mp4' : dl.contentType.includes('png') ? '.png' : '.jpg';
          await sendMediaItem({
            sock, from, msg,
            buffer: dl.buffer, isVideo,
            mimetype: isVideo ? 'video/mp4' : dl.contentType || 'image/jpeg',
            filename: `instagram_${sent + 1}${ext}`,
            asDoc,
            caption: sent === 0
              ? `${icon} *Here you go!* (${rapidItems.length} HD file${rapidItems.length > 1 ? 's' : ''}) ✨\n━━━━━━━━\n💖 Lovingly fetched by *${botName}* 🌸`
              : ''
          });
          sent++;
        }
        await editStatus(
          sock, from, statusKey,
          sent
            ? `✅ *All done, enjoy!* 🎀\n━━━━━━━━\n${icon} Sent you ${sent} HD file(s)~ 💕`
            : `😢 *Oopsie, download failed!*\n━━━━━━━━\nCouldn't grab those media files right now. Wanna try again? 💕`
        );
        return true;
      }
    }

    // 1.5 Threads fast direct API (RapidAPI first, then BTCH fallback)
    if (platform === 'threads') {
      const apiItems = (await tryThreadsRapidApi(url)) || (await tryThreadsBtch(url));
      if (apiItems?.length) {
        let sent = 0;
        for (let i = 0; i < apiItems.length; i++) {
          const item = apiItems[i];
          const dl = await downloadBuffer(item.url, referer).catch(() => null);
          if (!dl) continue;
          const isVideo = item.type === 'video' || dl.contentType.includes('video');
          const ext = isVideo ? '.mp4' : dl.contentType.includes('png') ? '.png' : '.jpg';
          await sendMediaItem({
            sock, from, msg,
            buffer: dl.buffer, isVideo,
            mimetype: isVideo ? 'video/mp4' : dl.contentType || 'image/jpeg',
            filename: `threads_${sent + 1}${ext}`,
            asDoc,
            caption: sent === 0
              ? `${icon} *Here you go!* (${apiItems.length} file${apiItems.length > 1 ? 's' : ''}) ✨\n━━━━━━━━\n💖 Lovingly fetched by *${botName}* 🌸`
              : ''
          });
          sent++;
        }
        if (sent) {
          await editStatus(
            sock, from, statusKey,
            `✅ *All done, enjoy!* 🎀\n━━━━━━━━\n${icon} Sent you ${sent} file(s)~ 💕`
          );
          return true;
        }
      }
    }

    // 2. yt-dlp fallback
    const ytdlpItems = await tryYtDlpAll(url);
    if (ytdlpItems?.length) {
      await editStatus(
        sock, from, statusKey,
        `📤 *Sending it right over!* 🎀\n━━━━━━━━\nPacking ${ytdlpItems.length} file(s) for you${asDoc ? ' in Full HD' : ''}~ 💕`
      );
      for (let i = 0; i < ytdlpItems.length; i++) {
        const it = ytdlpItems[i];
        await sendMediaItem({
          sock, from, msg,
          buffer: it.buffer,
          isVideo: it.type === 'video',
          mimetype: it.mimetype,
          filename: `${platform}_${i + 1}${it.type === 'video' ? '.mp4' : '.jpg'}`,
          asDoc,
          caption: i === 0
            ? `${icon} *Here you go!* (${ytdlpItems.length} file${ytdlpItems.length > 1 ? 's' : ''}) ✨\n━━━━━━━━\n💖 Lovingly fetched by *${botName}* 🌸`
            : ''
        });
      }
      await editStatus(
        sock, from, statusKey,
        `✅ *All done, enjoy!* 🎀\n━━━━━━━━\n${icon} Sent you ${ytdlpItems.length} file(s)~ 💕`
      );
      return true;
    }

    // 3. Meta / JSON fallback
    let items = null;
    if (platform === 'facebook') items = await tryFacebookMeta(url);
    else if (platform === 'instagram') items = await tryInstagramMeta(url);
    else if (platform === 'reddit') items = await tryRedditMeta(url);
    else if (platform === 'threads') {
      const th = await tryThreadsMeta(url);
      items = th.videos.length ? th.videos : th.images;
    }

    if (!items?.length) {
      await editStatus(
        sock, from, statusKey,
        `🥺 *Aww, I couldn't open that ${label} link...*\n━━━━━━━━\nMake sure the post/story is *public* so I can see it, okay? (or add \`cookies.txt\`) 🌸`
      );
      return true;
    }

    await editStatus(
      sock, from, statusKey,
      `📤 *Sending it right over!* 🎀\n━━━━━━━━\nFound ${items.length} file(s) for you${asDoc ? ' in Full HD' : ''}~ 💕`
    );

    let sent = 0;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const dl = await downloadBuffer(item.url, referer).catch(() => null);
      if (!dl) continue;
      const isVideo = item.type === 'video' || dl.contentType.includes('video');
      const ext = isVideo ? '.mp4' : dl.contentType || 'image/jpeg';
      await sendMediaItem({
        sock, from, msg,
        buffer: dl.buffer, isVideo,
        mimetype: isVideo ? 'video/mp4' : dl.contentType || 'image/jpeg',
        filename: `${platform}_${sent + 1}${ext}`,
        asDoc,
        caption: sent === 0
          ? `${icon} *Here you go!* (${items.length} file${items.length > 1 ? 's' : ''}) ✨\n━━━━━━━━\n💖 Lovingly fetched by *${botName}* 🌸`
          : ''
      });
      sent++;
    }

    await editStatus(
      sock, from, statusKey,
      sent
        ? `✅ *All done, enjoy!* 🎀\n━━━━━━━━\n${icon} Sent you ${sent} file(s)~ 💕`
        : `😢 *Oopsie, download failed!*\n━━━━━━━━\n${label} didn't let me grab this one right now. Wanna try again? 💕`
    );
  } catch (err) {
    await editStatus(
      sock, from, statusKey,
      `🙈 *Oh no, something went wrong on ${label}!*\n━━━━━━━━\n_${err.message.split('\n')[0]}_`
    );
  }

  return true;
}

async function handleSocialCommand({ sock, from, msg, reply, cmd, args, botName = 'Limo Bot' }) {
  const isStoryCmd = ['story', 'igstory', 'stories'].includes(cmd);
  const isIgCmd = ['ig', 'insta', 'instagram'].includes(cmd) || isStoryCmd;
  const isFbCmd = ['fb', 'facebook', 'fbvideo'].includes(cmd);
  const isThCmd = ['threads', 'thread', 'th'].includes(cmd);
  const isRdCmd = ['reddit', 'rd'].includes(cmd);
  if (!isIgCmd && !isFbCmd && !isThCmd && !isRdCmd) return false;

  const tokens = String(args || '').trim().split(/\s+/).filter(Boolean);
  let url = tokens.find((t) => /^https?:\/\//i.test(t)) || '';

  // .story username හෝ .story @username දැම්මොත් story URL එක හදන්න
  if (isStoryCmd && !url && tokens[0]) {
    const username = tokens[0].replace(/^@/, '').replace(/[^a-zA-Z0-9._]/g, '');
    if (username) url = `https://www.instagram.com/stories/${username}/`;
  }

  const hasDocArg = tokens.some((t) => ['doc', 'document', 'hd', 'full', 'orig'].includes(t.toLowerCase()));
  const platform = detectPlatform(url);
  const expectedKey = isFbCmd ? 'facebook' : isThCmd ? 'threads' : isRdCmd ? 'reddit' : 'instagram';
  const expected = PLATFORM_INFO[expectedKey];

  if (!url || !platform) {
    await reply(
      isStoryCmd
        ? `🎀 *Instagram Story Downloader* ✨\n━━━━━━━━\n• *.story <username>*\n• *.story <story URL>*\n• *.story <username> doc* — Full HD`
        : `🎀 *${expected.label} Downloader* ✨\n━━━━━━━━\nHey! Send me a link like this and I'll grab it for you~ 💕\n\n• *${expected.usage} <URL>* — All photos & videos\n• *${expected.usage} <URL> doc* — Full HD quality\nEx: *${expected.ex}* 🌸`
    );
    return true;
  }

  if (hasDocArg) {
    return runSocialDownload({ sock, from, msg, url, platform, asDoc: true, botName });
  }

  const { label, icon } = PLATFORM_INFO[platform];
  const menuText =
    `${icon} *${isStoryCmd ? 'Instagram Story' : label}*\n` +
    `━━━━━━━━\n` +
    `1. Normal\n` +
    `2. HD (Document)\n\n` +
    `Reply with number`;

  await askReply(sock, from, msg, menuText, async (choice, replyMsg) => {
    await runSocialDownload({
      sock,
      from,
      msg: replyMsg,
      url,
      platform,
      asDoc: choice === 2,
      botName
    });
  });

  return true;
}

module.exports = {
  handleInstagramCommand: handleSocialCommand,
  handleSocialCommand
};
