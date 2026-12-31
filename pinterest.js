const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');
const { promisify } = require('util');
const axios = require('axios');

const execFileAsync = promisify(execFile);
const MAX_BYTES = 45 * 1024 * 1024;

function getYtDlpBin() {
  const localBin = path.join(__dirname, 'yt-dlp');
  return fs.existsSync(localBin) ? localBin : 'yt-dlp';
}

function isPinterestUrl(url) {
  return /^https?:\/\/([a-z0-9-]+\.)?(pinterest\.[a-z.]+|pin\.it)\//i.test(String(url || '').trim());
}

function extractMeta(html, prop) {
  const re1 = new RegExp(`<meta[^>]+property=["']${prop}["'][^>]+content=["']([^"']+)["']`, 'i');
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+property=["']${prop}["']`, 'i');
  const m = html.match(re1) || html.match(re2);
  return m ? m[1].replace(/&amp;/g, '&') : null;
}

async function fetchPinterestViaHtml(url) {
  const res = await axios.get(url, {
    timeout: 20000,
    maxRedirects: 5,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9'
    }
  });
  const html = String(res.data || '');
  const title = extractMeta(html, 'og:title') || 'Pinterest Media';

  const ogVideo = extractMeta(html, 'og:video:secure_url') || extractMeta(html, 'og:video');
  const mp4Match = html.match(/https:\/\/v1?\.pinimg\.com\/videos\/[^"'\s\\]+\.mp4/i);
  const videoUrl = (ogVideo && /\.mp4/i.test(ogVideo)) ? ogVideo : (mp4Match ? mp4Match[0].replace(/\\u002F/g, '/') : null);

  if (videoUrl && /^https:\/\//i.test(videoUrl)) {
    return { type: 'video', mediaUrl: videoUrl, title };
  }

  const ogImage = extractMeta(html, 'og:image');
  if (ogImage && /^https:\/\//i.test(ogImage)) {
    return { type: 'image', mediaUrl: ogImage, title };
  }
  return null;
}

async function downloadBuffer(mediaUrl, expectedPrefix) {
  const res = await axios.get(mediaUrl, {
    responseType: 'arraybuffer',
    timeout: 60000,
    maxContentLength: MAX_BYTES,
    maxBodyLength: MAX_BYTES,
    headers: { 'User-Agent': 'Mozilla/5.0' }
  });
  const ct = String(res.headers['content-type'] || '');
  if (!ct.startsWith(expectedPrefix)) {
    throw new Error(`Unexpected content type: ${ct || 'unknown'}`);
  }
  return Buffer.from(res.data);
}

async function downloadWithYtDlp(url, outBase) {
  const bin = getYtDlpBin();
  await execFileAsync(bin, [
    '-f', 'best[ext=mp4]/best',
    '--no-playlist',
    '--max-filesize', '45M',
    '-o', `${outBase}.%(ext)s`,
    url
  ], { timeout: 90000 });
  const dir = path.dirname(outBase);
  const prefix = `${path.basename(outBase)}.`;
  const file = fs.readdirSync(dir).find((f) => f.startsWith(prefix));
  return file ? path.join(dir, file) : null;
}

async function handlePinterestCommand({ sock, from, msg, reply, args, botName }) {
  const label = botName || 'Limo Bot';
  const url = String(args || '').trim();
  if (!url || !isPinterestUrl(url)) {
    return reply(
      `📌 *${label} Pinterest Downloader*\n` +
      `━━━━━━━━━━━━━━━━\n` +
      `💡 Usage: *.pin* <pinterest link>\n` +
      `Example: _.pin https://pin.it/xxxxxx_`
    );
  }

  const statusMsg = await sock.sendMessage(from, {
    text: `🔎 *Fetching Pinterest Pin...*\n━━━━━━━━━━━━━━━━\n🔗 _${url}_`
  }, { quoted: msg });

  const updateStatus = async (text) => {
    try {
      await sock.sendMessage(from, { text, edit: statusMsg.key });
    } catch {
      await sock.sendMessage(from, { text }, { quoted: msg });
    }
  };

  // 1. Direct HTML fetch (works without yt-dlp!)
  try {
    const found = await fetchPinterestViaHtml(url);
    if (found) {
      await updateStatus(
        found.type === 'video'
          ? `⬆️ *Uploading Pinterest Video...*\n━━━━━━━━━━━━━━━━\n🎬 _${found.title}_`
          : `⬆️ *Uploading Pinterest Photo...*\n━━━━━━━━━━━━━━━━\n🖼️ _${found.title}_`
      );
      const buffer = await downloadBuffer(found.mediaUrl, found.type === 'video' ? 'video/' : 'image/');
      if (buffer.length > MAX_BYTES) {
        return updateStatus(`⚠️ *File Too Large* (${(buffer.length / 1024 / 1024).toFixed(1)} MB / max 45 MB).`);
      }

      if (found.type === 'video') {
        await sock.sendMessage(from, {
          video: buffer,
          mimetype: 'video/mp4',
          caption: `📌 *${found.title}*\n━━━━━━━━━━━━━━━━\n✨ Sent by *${label}*`
        }, { quoted: msg });
      } else {
        await sock.sendMessage(from, {
          image: buffer,
          caption: `📌 *${found.title}*\n━━━━━━━━━━━━━━━━\n✨ Sent by *${label}*`
        }, { quoted: msg });
      }

      return updateStatus(`✅ *Completed!*\n━━━━━━━━━━━━━━━━\n${found.type === 'video' ? '🎬' : '🖼️'} _${found.title}_\n✨ Sent by *${label}*`);
    }
  } catch (err) {
    console.error('Pinterest HTML fetch failed, trying yt-dlp:', err.message);
  }

  // 2. Fallback to yt-dlp if installed
  const tmpBase = path.join(os.tmpdir(), `limo_pin_${Date.now()}`);
  let outFile = null;
  try {
    await updateStatus('⬇️ *Downloading via fallback...*');
    outFile = await downloadWithYtDlp(url, tmpBase);
    if (!outFile || !fs.existsSync(outFile)) {
      return updateStatus('❌ *Could not download this Pinterest link.* Try another public pin URL.');
    }
    const size = fs.statSync(outFile).size;
    if (size > MAX_BYTES) {
      return updateStatus(`⚠️ *File Too Large* (${(size / 1024 / 1024).toFixed(1)} MB / max 45 MB).`);
    }
    const buffer = fs.readFileSync(outFile);
    const isVid = /\.(mp4|mov|webm)$/i.test(outFile);
    if (isVid) {
      await sock.sendMessage(from, {
        video: buffer,
        mimetype: 'video/mp4',
        caption: `📌 *Pinterest Video*\n━━━━━━━━━━━━━━━━\n✨ Sent by *${label}*`
      }, { quoted: msg });
    } else {
      await sock.sendMessage(from, {
        image: buffer,
        caption: `📌 *Pinterest Photo*\n━━━━━━━━━━━━━━━━\n✨ Sent by *${label}*`
      }, { quoted: msg });
    }
    return updateStatus(`✅ *Completed!*\n━━━━━━━━━━━━━━━━\n✨ Sent by *${label}*`);
  } catch (err) {
    return updateStatus(
      /ENOENT|not found/i.test(err.message)
        ? '❌ *Pinterest download failed.* Direct fetch found no media and `yt-dlp` is not installed.'
        : `❌ *Pinterest download failed:*\n_${err.message.split('\n')[0]}_`
    );
  } finally {
    if (outFile && fs.existsSync(outFile)) fs.unlinkSync(outFile);
  }
}

module.exports = { handlePinterestCommand };