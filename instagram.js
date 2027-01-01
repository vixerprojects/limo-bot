const axios = require('axios');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);
const MAX_MEDIA_BYTES = 45 * 1024 * 1024; // 45 MB per file cap for free hosting RAM
const MAX_ITEMS = 20;

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

function detectPlatform(url) {
  try {
    const u = new URL(url.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const host = u.hostname.toLowerCase();
    if (/(^|\.)instagram\.com$/.test(host)) return 'instagram';
    if (/(^|\.)(facebook\.com|fb\.watch|fb\.com)$/.test(host)) return 'facebook';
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

async function tryYtDlpAll(url) {
  const tmpDir = path.join(os.tmpdir(), `limo_social_${Date.now()}_${Math.floor(Math.random() * 1000)}`);
  fs.mkdirSync(tmpDir, { recursive: true });
  try {
    await execFileAsync(
      'yt-dlp',
      [
        '--no-warnings',
        '--yes-playlist',
        '--max-downloads',
        String(MAX_ITEMS),
        '-f',
        'best[filesize<45M]/best',
        '-o',
        path.join(tmpDir, 'item_%(autonumber)02d.%(ext)s'),
        url
      ],
      { timeout: 90000 }
    ).catch(() => {});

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
  const apiKey = process.env.RAPIDAPI_KEY;
  if (!apiKey) return null;

  const host =
    process.env.RAPIDAPI_IG_HOST ||
    'instagram-downloader-download-instagram-stories-videos4.p.rapidapi.com';
  const endpoint =
    process.env.RAPIDAPI_IG_URL || `https://${host}/convert`;

  try {
    const res = await axios.get(endpoint, {
      params: { url },
      timeout: 25000,
      headers: {
        'x-rapidapi-key': apiKey,
        'x-rapidapi-host': host
      }
    });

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

      if (hdVideos.length) {
        collected.push(...hdVideos);
      } else if (sdVideos.length) {
        collected.push(...sdVideos);
      }

      if (collected.length) break;

      if (/login\.php|id="login_form"/i.test(html)) {
        console.log('FB debug: login wall on', target);
      }
    } catch {
      continue;
    }
  }

  if (!collected.length) {
    try {
      const res = await axios.get(resolved, {
        timeout: 15000,
        headers: { 'User-Agent': BROWSER_UA }
      });
      const html = String(res.data || '');
      const imgs = [...html.matchAll(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/gi)]
        .map((m) => ({ url: decodeHtmlUrl(m[1]), type: 'image' }));
      collected.push(...imgs);
    } catch {}
  }

  const unique = dedupeMedia(collected);
  return unique.length ? unique : null;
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

async function handleSocialCommand({ sock, from, msg, reply, cmd, args, botName = 'Limo Bot' }) {
  const isIgCmd = ['ig', 'insta', 'instagram'].includes(cmd);
  const isFbCmd = ['fb', 'facebook', 'fbvideo'].includes(cmd);
  if (!isIgCmd && !isFbCmd) return false;

  const tokens = args.trim().split(/\s+/).filter(Boolean);
  const url = tokens.find((t) => /^https?:\/\//i.test(t)) || '';
  const asDoc = tokens.some((t) => ['doc', 'document', 'hd', 'full', 'orig'].includes(t.toLowerCase()));
  const platform = detectPlatform(url);
  const expectedLabel = isFbCmd ? 'Facebook' : 'Instagram';
  const expectedCmd = isFbCmd ? '.fb' : '.ig';

  if (!url || !platform) {
    await reply(
      `📥 *${expectedLabel} Downloader*\n` +
      `━━━━━━━━━━━━━━━━\n` +
      `• *${expectedCmd} <URL>* — All photos/videos\n` +
      `• *${expectedCmd} <URL> doc* — Uncompressed full resolution\n` +
      (isFbCmd
        ? `Example: *.fb https://fb.watch/... doc*`
        : `Example: *.ig https://www.instagram.com/p/... doc*`)
    );
    return true;
  }

  const label = platform === 'facebook' ? 'Facebook' : 'Instagram';
  const icon = platform === 'facebook' ? '📘' : '📸';
  const referer = platform === 'facebook' ? 'https://www.facebook.com/' : 'https://www.instagram.com/';

  const statusMsg = await sock.sendMessage(
    from,
    { text: `🔍 *Searching ${label}...*\n━━━━━━━━━━━━━━━━\n🔗 Checking full-resolution files` },
    { quoted: msg }
  );
  const statusKey = statusMsg?.key;

  try {
    await editStatus(sock, from, statusKey, `📥 *Downloading...*\n━━━━━━━━━━━━━━━━\n⏳ Fetching all ${label} media`);

    if (platform === 'instagram' && process.env.RAPIDAPI_KEY) {
      const rapidItems = await tryInstagramRapidApi(url);
      if (rapidItems?.length) {
        await editStatus(
          sock,
          from,
          statusKey,
          `📤 *Uploading...*\n━━━━━━━━━━━━━━━━\n📦 Found ${rapidItems.length} HD file(s)${asDoc ? ' (Full Res Doc)' : ''}`
        );
        let sent = 0;
        for (let i = 0; i < rapidItems.length; i++) {
          const item = rapidItems[i];
          const dl = await downloadBuffer(item.url, referer).catch(() => null);
          if (!dl) continue;
          const isVideo = item.type === 'video' || dl.contentType.includes('video');
          const ext = isVideo ? '.mp4' : dl.contentType.includes('png') ? '.png' : '.jpg';
          await sendMediaItem({
            sock,
            from,
            msg,
            buffer: dl.buffer,
            isVideo,
            mimetype: isVideo ? 'video/mp4' : dl.contentType || 'image/jpeg',
            filename: `instagram_${sent + 1}${ext}`,
            asDoc,
            caption: sent === 0 ? `${icon} *Instagram (${rapidItems.length} HD files)*\n━━━━━━━━━━━━━━━━\n✨ Downloaded by *${botName}*` : ''
          });
          sent++;
        }
        await editStatus(
          sock,
          from,
          statusKey,
          sent ? `✅ *Completed!*\n━━━━━━━━━━━━━━━━\n${icon} Sent ${sent} HD file(s)` : `❌ *Download failed*\n━━━━━━━━━━━━━━━━\nCould not download media files.`
        );
        return true;
      }
    }

    const ytdlpItems = await tryYtDlpAll(url);
    if (ytdlpItems?.length) {
      await editStatus(
        sock,
        from,
        statusKey,
        `📤 *Uploading...*\n━━━━━━━━━━━━━━━━\n📦 Sending ${ytdlpItems.length} file(s)${asDoc ? ' (Full Res Doc)' : ''}`
      );
      for (let i = 0; i < ytdlpItems.length; i++) {
        const it = ytdlpItems[i];
        await sendMediaItem({
          sock,
          from,
          msg,
          buffer: it.buffer,
          isVideo: it.type === 'video',
          mimetype: it.mimetype,
          filename: `${platform}_${i + 1}${it.type === 'video' ? '.mp4' : '.jpg'}`,
          asDoc,
          caption: i === 0 ? `${icon} *${label} (${ytdlpItems.length} files)*\n━━━━━━━━━━━━━━━━\n✨ Downloaded by *${botName}*` : ''
        });
      }
      await editStatus(
        sock,
        from,
        statusKey,
        `✅ *Completed!*\n━━━━━━━━━━━━━━━━\n${icon} Sent ${ytdlpItems.length} file(s)`
      );
      return true;
    }

    const items = platform === 'facebook' ? await tryFacebookMeta(url) : await tryInstagramMeta(url);
    if (!items?.length) {
      await editStatus(
        sock,
        from,
        statusKey,
        `❌ *Could not fetch this ${label} link*\n━━━━━━━━━━━━━━━━\nMake sure the post/video is *public* (Instagram blocks login-walled carousels on anonymous IPs).`
      );
      return true;
    }

    await editStatus(
      sock,
      from,
      statusKey,
      `📤 *Uploading...*\n━━━━━━━━━━━━━━━━\n📦 Found ${items.length} file(s)${asDoc ? ' (Full Res Doc)' : ''}`
    );

    let sent = 0;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const dl = await downloadBuffer(item.url, referer).catch(() => null);
      if (!dl) continue;

      const isVideo = item.type === 'video' || dl.contentType.includes('video');
      const ext = isVideo ? '.mp4' : dl.contentType.includes('png') ? '.png' : '.jpg';
      await sendMediaItem({
        sock,
        from,
        msg,
        buffer: dl.buffer,
        isVideo,
        mimetype: isVideo ? 'video/mp4' : dl.contentType || 'image/jpeg',
        filename: `${platform}_${sent + 1}${ext}`,
        asDoc,
        caption: sent === 0 ? `${icon} *${label} (${items.length} files)*\n━━━━━━━━━━━━━━━━\n✨ Downloaded by *${botName}*` : ''
      });
      sent++;
    }

    if (!sent) {
      await editStatus(
        sock,
        from,
        statusKey,
        `❌ *Download failed*\n━━━━━━━━━━━━━━━━\n${label} blocked direct download for this link.`
      );
    } else {
      await editStatus(
        sock,
        from,
        statusKey,
        `✅ *Completed!*\n━━━━━━━━━━━━━━━━\n${icon} Sent ${sent} file(s)`
      );
    }
  } catch (err) {
    await editStatus(
      sock,
      from,
      statusKey,
      `❌ *${label} Error*\n━━━━━━━━━━━━━━━━\n_${err.message.split('\n')[0]}_`
    );
  }

  return true;
}

module.exports = {
  handleInstagramCommand: handleSocialCommand,
  handleSocialCommand
};