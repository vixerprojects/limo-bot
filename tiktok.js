const axios = require('axios');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);
const MAX_MEDIA_BYTES = 45 * 1024 * 1024; // 45 MB cap
const MAX_SLIDES = 20;
const SLIDE_SECONDS = 3; // Duration per photo in multi-photo slideshow
const MAX_SLIDESHOW_SEC = 30; // Max slideshow length (both single-photo & multi-photo)

// High visual quality + low CPU/RAM profile for Bot-Hosting free tier (256 MB RAM / 25% CPU)
// Static images have zero motion, so 4fps looks identical in sharpness to 30fps while using ~7x less CPU.
const SLIDE_WIDTH = 720;
const SLIDE_HEIGHT = 1280;
const SLIDE_FPS = 4;

let FFMPEG_PATH = 'ffmpeg';
try {
  FFMPEG_PATH = require('ffmpeg-static') || 'ffmpeg';
} catch {}

function isValidTikTokUrl(url) {
  try {
    const u = new URL(url.trim());
    return (
      (u.protocol === 'https:' || u.protocol === 'http:') &&
      /(^|\.)(tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com)$/i.test(u.hostname)
    );
  } catch {
    return false;
  }
}

async function editStatus(sock, from, statusKey, text) {
  if (!statusKey) return;
  try {
    await sock.sendMessage(from, { text, edit: statusKey });
  } catch {}
}

async function downloadBuffer(url, timeout = 30000) {
  const res = await axios.get(url, {
    responseType: 'arraybuffer',
    timeout,
    maxContentLength: MAX_MEDIA_BYTES,
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
    }
  });
  const buffer = Buffer.from(res.data);
  if (!buffer.length || buffer.length > MAX_MEDIA_BYTES) return null;
  return buffer;
}

async function downloadToFile(url, destPath, timeout = 30000) {
  const res = await axios.get(url, {
    responseType: 'stream',
    timeout,
    maxContentLength: MAX_MEDIA_BYTES,
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
    }
  });

  await new Promise((resolve, reject) => {
    const writer = fs.createWriteStream(destPath);
    let total = 0;
    res.data.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_MEDIA_BYTES) {
        res.data.destroy(new Error('File exceeds 45 MB limit'));
      }
    });
    res.data.on('error', reject);
    writer.on('error', reject);
    writer.on('finish', resolve);
    res.data.pipe(writer);
  });

  const stat = fs.statSync(destPath);
  return stat.size > 0 && stat.size <= MAX_MEDIA_BYTES;
}

async function fetchTikWm(url) {
  const res = await axios.get('https://www.tikwm.com/api/', {
    params: { url, hd: 1 },
    timeout: 20000,
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
    }
  });
  if (res.data?.code !== 0 || !res.data?.data) {
    throw new Error(res.data?.msg || 'Failed to fetch TikTok data');
  }
  return res.data.data;
}

function absTikWmUrl(u) {
  if (!u) return '';
  if (u.startsWith('http')) return u;
  return `https://www.tikwm.com${u.startsWith('/') ? '' : '/'}${u}`;
}

function cleanupDir(dirPath) {
  try {
    if (dirPath && fs.existsSync(dirPath)) {
      fs.rmSync(dirPath, { recursive: true, force: true });
    }
  } catch {}
}

async function buildNoTransitionSlideshowFromFiles(imagePaths, audioPath, tmpDir, audioDuration = 0) {
  const outPath = path.join(tmpDir, 'slideshow.mp4');
  const vf = `scale=${SLIDE_WIDTH}:${SLIDE_HEIGHT}:force_original_aspect_ratio=decrease,pad=${SLIDE_WIDTH}:${SLIDE_HEIGHT}:(ow-iw)/2:(oh-ih)/2,format=yuv420p`;

  const commonEncodeArgs = [
    '-c:v', 'libx264',
    '-preset', 'ultrafast',
    '-tune', 'stillimage',
    '-crf', '23',
    '-x264-params', 'rc-lookahead=10:ref=1:bframes=0:me=dia:subme=0',
    '-threads', '1',
    '-movflags', '+faststart'
  ];

  let args = [];

  if (imagePaths.length === 1 && audioPath) {
    // Pre-scale the single image ONCE so ffmpeg doesn't rescale every frame
    const scaledImg = path.join(tmpDir, 'scaled_00.jpg');
    await execFileAsync(
      FFMPEG_PATH,
      ['-y', '-loglevel', 'error', '-i', imagePaths[0], '-vf', vf, '-q:v', '2', scaledImg],
      { timeout: 30000 }
    );
    const inputImg = fs.existsSync(scaledImg) ? scaledImg : imagePaths[0];

    args = [
      '-y', '-loglevel', 'error',
      '-loop', '1',
      '-framerate', '1',
      '-i', inputImg,
      '-i', audioPath,
      '-vf', 'format=yuv420p',
      '-r', String(SLIDE_FPS),
      ...commonEncodeArgs,
      '-c:a', 'aac',
      '-b:a', '128k',
      '-t', String(MAX_SLIDESHOW_SEC),
      '-shortest',
      outPath
    ];
    console.log(`TikTok slideshow (HD fast): 1 photo, full audio (max ${MAX_SLIDESHOW_SEC}s)`);
  } else {
    const listLines = [];
    for (let i = 0; i < imagePaths.length; i++) {
      listLines.push(`file '${imagePaths[i].replace(/'/g, "'\\''")}'`);
      listLines.push(`duration ${SLIDE_SECONDS}`);
    }
    const lastPath = imagePaths[imagePaths.length - 1];
    listLines.push(`file '${lastPath.replace(/'/g, "'\\''")}'`);

    const listFile = path.join(tmpDir, 'list.txt');
    fs.writeFileSync(listFile, listLines.join('\n'), 'utf8');

    // Extend to audio length when longer than slides * 3s, always capped at MAX_SLIDESHOW_SEC (30s)
    const baseDuration = imagePaths.length * SLIDE_SECONDS;
    const targetAudio = audioPath && audioDuration > 0 ? audioDuration : 0;
    const totalDuration = Math.min(Math.max(baseDuration, targetAudio), MAX_SLIDESHOW_SEC);

    args = ['-y', '-loglevel', 'error', '-stream_loop', '-1', '-f', 'concat', '-safe', '0', '-i', listFile];
    if (audioPath) {
      args.push('-stream_loop', '-1', '-i', audioPath);
    }

    args.push(
      '-t', String(totalDuration),
      '-vf', `fps=${SLIDE_FPS},${vf}`,
      ...commonEncodeArgs
    );
    if (audioPath) {
      args.push('-c:a', 'aac', '-b:a', '128k', '-map', '0:v:0', '-map', '1:a:0');
    }
    args.push(outPath);
    console.log(`TikTok slideshow (HD fast): ${imagePaths.length} slides, ${totalDuration}s, ${SLIDE_WIDTH}x${SLIDE_HEIGHT}@${SLIDE_FPS}fps`);
  }

  try {
    await execFileAsync(FFMPEG_PATH, args, { timeout: 120000 });
    if (!fs.existsSync(outPath)) return null;
    const stat = fs.statSync(outPath);
    if (stat.size <= 0 || stat.size > MAX_MEDIA_BYTES) return null;
    return outPath;
  } catch (err) {
    console.error('TikTok slideshow ffmpeg error:', err.message);
    return null;
  }
}

async function handleTikTokCommand({ sock, from, msg, reply, cmd, args, botName = 'Limo Bot' }) {
  if (!['tt', 'tiktok'].includes(cmd)) return false;

  const tokens = args.trim().split(/\s+/).filter(Boolean);
  const url = tokens.find((t) => /^https?:\/\//i.test(t)) || '';
  const asSlide = tokens.some((t) => ['slide', 'slideshow', 'vid', 'video'].includes(t.toLowerCase()));
  const asDoc = tokens.some((t) => ['doc', 'document', 'full', 'orig'].includes(t.toLowerCase()));

  if (!url || !isValidTikTokUrl(url)) {
    await reply(
      `🎵 *TikTok HD Downloader*\n` +
      `━━━━━━━━━━━━━━━━\n` +
      `• *.tt <URL>* — HD Video (no watermark) / Separate photos\n` +
      `• *.tt <URL> slide* — Photo post as HD slideshow MP4 (max 30s)\n` +
      `• *.tt <URL> doc* — Send as uncompressed document`
    );
    return true;
  }

  const statusMsg = await sock.sendMessage(
    from,
    { text: `🔍 *Searching TikTok...*\n━━━━━━━━━━━━━━━━\n🔗 Fetching HD info` },
    { quoted: msg }
  );
  const statusKey = statusMsg?.key;
  let tmpDir = '';

  try {
    const data = await fetchTikWm(url);
    const title = String(data.title || '').slice(0, 120);
    const author = data.author?.unique_id || data.author?.nickname || '';
    const audioDuration = Number(data.music_info?.duration || data.duration || 0);
    const baseCaption =
      `🎵 *TikTok HD*\n` +
      `━━━━━━━━━━━━━━━━\n` +
      (author ? `👤 @${author}\n` : '') +
      (title ? `📝 ${title}\n` : '') +
      `✨ Downloaded by *${botName}*`;

    // Case 1: Photo Slideshow Post
    const images = Array.isArray(data.images) ? data.images.slice(0, MAX_SLIDES) : [];
    if (images.length > 0) {
      tmpDir = path.join(os.tmpdir(), `limo_tt_${Date.now()}_${Math.floor(Math.random() * 1000)}`);
      fs.mkdirSync(tmpDir, { recursive: true });

      await editStatus(
        sock,
        from,
        statusKey,
        `📥 *Downloading...*\n━━━━━━━━━━━━━━━━\n🖼️ Fetching ${images.length} photo(s)`
      );

      // Stream images directly to disk (saves RAM on 256 MB containers)
      const imagePaths = [];
      for (let i = 0; i < images.length; i++) {
        const dest = path.join(tmpDir, `img_${String(i).padStart(2, '0')}.jpg`);
        const ok = await downloadToFile(absTikWmUrl(images[i]), dest).catch(() => false);
        if (ok) imagePaths.push(dest);
      }

      if (!imagePaths.length) {
        await editStatus(sock, from, statusKey, `❌ *Download failed*\n━━━━━━━━━━━━━━━━\nCould not fetch slideshow photos.`);
        return true;
      }

      const audioUrl = absTikWmUrl(data.music);
      let audioPath = '';
      if (audioUrl) {
        const dest = path.join(tmpDir, 'audio.mp3');
        const ok = await downloadToFile(audioUrl, dest).catch(() => false);
        if (ok) audioPath = dest;
      }

      if (asSlide) {
        await editStatus(
          sock,
          from,
          statusKey,
          `🎬 *Creating slideshow...*\n━━━━━━━━━━━━━━━━\n⚡ HD fast mode (${imagePaths.length} photo(s), max ${MAX_SLIDESHOW_SEC}s)`
        );
        const outPath = await buildNoTransitionSlideshowFromFiles(imagePaths, audioPath, tmpDir, audioDuration);
        if (outPath) {
          await editStatus(sock, from, statusKey, `📤 *Uploading...*\n━━━━━━━━━━━━━━━━\n🎬 Sending HD slideshow MP4`);
          if (asDoc) {
            await sock.sendMessage(
              from,
              { document: { url: outPath }, mimetype: 'video/mp4', fileName: 'tiktok_slideshow.mp4', caption: baseCaption },
              { quoted: msg }
            );
          } else {
            await sock.sendMessage(
              from,
              { video: { url: outPath }, mimetype: 'video/mp4', caption: baseCaption },
              { quoted: msg }
            );
          }
          await editStatus(sock, from, statusKey, `✅ *Completed!*\n━━━━━━━━━━━━━━━━\n🎬 HD Slideshow MP4 sent`);
          return true;
        }
        await editStatus(
          sock,
          from,
          statusKey,
          `📤 *Uploading...*\n━━━━━━━━━━━━━━━━\n⚠️ ffmpeg unavailable — sending ${imagePaths.length} photos separately`
        );
      } else {
        await editStatus(
          sock,
          from,
          statusKey,
          `📤 *Uploading...*\n━━━━━━━━━━━━━━━━\n🖼️ Sending ${imagePaths.length} photo(s) separately`
        );
      }

      for (let i = 0; i < imagePaths.length; i++) {
        if (asDoc) {
          await sock.sendMessage(
            from,
            {
              document: { url: imagePaths[i] },
              mimetype: 'image/jpeg',
              fileName: `tiktok_${i + 1}.jpg`,
              caption: i === 0 ? baseCaption : ''
            },
            { quoted: msg }
          );
        } else {
          await sock.sendMessage(
            from,
            { image: { url: imagePaths[i] }, caption: i === 0 ? baseCaption : '' },
            { quoted: msg }
          );
        }
      }

      if (audioPath) {
        await sock.sendMessage(
          from,
          { audio: { url: audioPath }, mimetype: 'audio/mpeg', ptt: false },
          { quoted: msg }
        );
      }

      await editStatus(
        sock,
        from,
        statusKey,
        `✅ *Completed!*\n━━━━━━━━━━━━━━━━\n🖼️ Sent ${imagePaths.length} photo(s)${audioPath ? ' + audio' : ''}`
      );
      return true;
    }

    // Case 2: Normal TikTok Video (HD No-Watermark)
    const videoUrl = absTikWmUrl(data.hdplay || data.play || data.wmplay);
    if (!videoUrl) {
      await editStatus(sock, from, statusKey, `❌ *No video URL found*\n━━━━━━━━━━━━━━━━\nTry a public TikTok link.`);
      return true;
    }

    await editStatus(sock, from, statusKey, `📥 *Downloading...*\n━━━━━━━━━━━━━━━━\n🎬 Fetching HD video (no watermark)`);
    const videoBuf = await downloadBuffer(videoUrl);
    if (!videoBuf) {
      await editStatus(sock, from, statusKey, `❌ *Video download failed*\n━━━━━━━━━━━━━━━━\nFile may exceed 45 MB limit.`);
      return true;
    }

    await editStatus(sock, from, statusKey, `📤 *Uploading...*\n━━━━━━━━━━━━━━━━\n🎬 Sending HD video`);
    if (asDoc) {
      await sock.sendMessage(
        from,
        { document: videoBuf, mimetype: 'video/mp4', fileName: 'tiktok_hd.mp4', caption: baseCaption },
        { quoted: msg }
      );
    } else {
      await sock.sendMessage(
        from,
        { video: videoBuf, mimetype: 'video/mp4', caption: baseCaption },
        { quoted: msg }
      );
    }

    await editStatus(sock, from, statusKey, `✅ *Completed!*\n━━━━━━━━━━━━━━━━\n🎬 TikTok HD video sent`);
  } catch (err) {
    await editStatus(
      sock,
      from,
      statusKey,
      `❌ *TikTok Error*\n━━━━━━━━━━━━━━━━\n_${err.message.split('\n')[0]}_`
    );
  } finally {
    cleanupDir(tmpDir);
  }

  return true;
}

module.exports = { handleTikTokCommand };
