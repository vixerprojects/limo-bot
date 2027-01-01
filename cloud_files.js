// cloud_files.js — Direct-URL Downloader for MediaFire, Google Drive, Pixeldrain & Catbox (CommonJS)
const axios = require('axios');
const { sendDirectUrl } = require('./cloud_menu');

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

function guessMime(fileName = '') {
  const ext = (fileName.split('.').pop() || '').toLowerCase();
  const map = {
    mp4: 'video/mp4',
    mkv: 'video/x-matroska',
    webm: 'video/webm',
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    wav: 'audio/wav',
    pdf: 'application/pdf',
    zip: 'application/zip',
    rar: 'application/vnd.rar',
    '7z': 'application/x-7z-compressed',
    apk: 'application/vnd.android.package-archive',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    txt: 'text/plain',
  };
  return map[ext] || 'application/octet-stream';
}

function decodeHtml(str = '') {
  return String(str)
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function parseFilenameFromHeader(header = '') {
  const utf8Match = header.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) return decodeURIComponent(utf8Match[1].trim());
  const plainMatch = header.match(/filename="?([^";]+)"?/i);
  if (plainMatch?.[1]) return plainMatch[1].trim();
  return '';
}

async function resolveMediaFire(url) {
  const res = await axios.get(url, {
    timeout: 20000,
    maxRedirects: 5,
    headers: { 'User-Agent': UA, Accept: 'text/html' },
  });
  const html = String(res.data || '');

  const linkMatch =
    html.match(/id=["']downloadButton["'][^>]*href=["'](https?:\/\/[^"']+)["']/i) ||
    html.match(/href=["'](https?:\/\/download\d*\.mediafire\.com\/[^"']+)["']/i);

  if (!linkMatch?.[1]) {
    throw new Error('Could not find MediaFire direct link (file may be deleted or private).');
  }

  const directUrl = decodeHtml(linkMatch[1]);
  const urlName = decodeURIComponent(directUrl.split('?')[0].split('/').pop() || 'mediafire_file');
  const nameMatch = html.match(/class=["']dl-btn-label["'][^>]*title=["']([^"']+)["']/i);
  const sizeMatch = html.match(/File size:\s*<span>([^<]+)<\/span>/i);

  const fileName = decodeHtml(nameMatch?.[1] || urlName);
  const size = sizeMatch ? sizeMatch[1].trim() : '';

  return {
    url: directUrl,
    fileName,
    size,
    mimetype: guessMime(fileName),
  };
}

function extractGDriveId(url) {
  const patterns = [
    /\/file\/d\/([a-zA-Z0-9_-]{10,})/,
    /\/d\/([a-zA-Z0-9_-]{10,})/,
    /[?&]id=([a-zA-Z0-9_-]{10,})/,
  ];
  for (const re of patterns) {
    const m = url.match(re);
    if (m?.[1]) return m[1];
  }
  return null;
}

async function resolveGDrive(url) {
  const id = extractGDriveId(url);
  if (!id) throw new Error('Invalid Google Drive link.');

  const directUrl = `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`;
  let fileName = `gdrive_${id}`;
  let mimetype = 'application/octet-stream';
  let size = '';

  try {
    const head = await axios.head(directUrl, {
      timeout: 12000,
      maxRedirects: 5,
      headers: { 'User-Agent': UA },
      validateStatus: (s) => s >= 200 && s < 400,
    });
    const cd = String(head.headers['content-disposition'] || '');
    const ct = String(head.headers['content-type'] || '').split(';')[0].trim();
    const cl = Number(head.headers['content-length'] || 0);

    const parsed = parseFilenameFromHeader(cd);
    if (parsed) fileName = parsed;
    if (ct && !ct.includes('text/html')) mimetype = ct;
    else mimetype = guessMime(fileName);
    if (cl > 0) size = `${(cl / (1024 * 1024)).toFixed(2)} MB`;
  } catch {
    // Keep default direct URL even if HEAD is blocked
  }

  return { url: directUrl, fileName, size, mimetype };
}

function resolvePixeldrain(url) {
  const m = url.match(/pixeldrain\.com\/u\/([a-zA-Z0-9_-]+)/i);
  if (!m?.[1]) throw new Error('Invalid Pixeldrain link.');
  const id = m[1];
  return {
    url: `https://pixeldrain.com/api/file/${id}?download`,
    fileName: `pixeldrain_${id}`,
    size: '',
    mimetype: 'application/octet-stream',
  };
}

function resolveCatbox(url) {
  if (!/files\.catbox\.moe\//i.test(url)) throw new Error('Invalid Catbox link.');
  const fileName = decodeURIComponent(url.split('?')[0].split('/').pop() || 'catbox_file');
  return {
    url,
    fileName,
    size: '',
    mimetype: guessMime(fileName),
  };
}

async function editStatus(sock, from, statusKey, text) {
  if (!statusKey) return;
  try {
    await sock.sendMessage(from, { text, edit: statusKey });
  } catch {}
}

async function handleCloudFileCommand({ sock, from, msg, reply, cmd, args, botName = 'Limo Bot' }) {
  const allowed = ['mediafire', 'mf', 'gdrive', 'gd', 'drive', 'pixeldrain', 'pd', 'catbox'];
  if (!allowed.includes(cmd)) return false;

  const inputUrl = String(args || '').trim().split(/\s+/)[0] || '';
  if (!inputUrl || !/^https?:\/\//i.test(inputUrl)) {
    await reply(`📥 *Usage:* \`.${cmd} <direct public link>\``);
    return true;
  }

  const statusMsg = await sock.sendMessage(
    from,
    { text: `🔍 *Resolving Direct URL...*\n━━━━━━━━━━━━━━━━\n⚡ Low-RAM Cloud mode` },
    { quoted: msg }
  );
  const statusKey = statusMsg?.key;

  try {
    let info;
    if (cmd === 'mediafire' || cmd === 'mf') {
      info = await resolveMediaFire(inputUrl);
    } else if (cmd === 'gdrive' || cmd === 'gd' || cmd === 'drive') {
      info = await resolveGDrive(inputUrl);
    } else if (cmd === 'pixeldrain' || cmd === 'pd') {
      info = resolvePixeldrain(inputUrl);
    } else {
      info = resolveCatbox(inputUrl);
    }

    const sizeLine = info.size ? `\n📦 Size: *${info.size}*` : '';
    await editStatus(
      sock,
      from,
      statusKey,
      `📤 *Sending Document...*\n━━━━━━━━━━━━━━━━\n📄 *${info.fileName}*${sizeLine}`
    );

    const sentOk = await sendDirectUrl(sock, from, msg, {
      url: info.url,
      fileName: info.fileName,
      mimetype: info.mimetype,
      type: 'document',
      caption: `✅ *${info.fileName}*${sizeLine}\n⚡ _Direct URL by ${botName}_`,
    });

    await editStatus(
      sock,
      from,
      statusKey,
      sentOk
        ? `✅ *Completed!*\n━━━━━━━━━━━━━━━━\n📄 Sent *${info.fileName}*`
        : `🔗 *Direct Link Ready*\n━━━━━━━━━━━━━━━━\nWhatsApp skipped direct upload for this file.`
    );
  } catch (err) {
    await editStatus(
      sock,
      from,
      statusKey,
      `❌ *Download Error*\n━━━━━━━━━━━━━━━━\n_${err?.message || 'Could not resolve link'}_`
    );
  }

  return true;
}

module.exports = { handleCloudFileCommand };