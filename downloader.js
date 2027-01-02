const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');
const { promisify } = require('util');
const axios = require('axios');
const yts = require('yt-search');
const { askReply } = require('./replyStore');

const execFileAsync = promisify(execFile);
const OBED_API = 'https://apis.obedtech.co.ke/api/v1';
const MAX_BYTES = 45 * 1024 * 1024;
const MIN_AUDIO_BYTES = 100 * 1024;
const COMPRESS_AUDIO_ABOVE = 8 * 1024 * 1024;

const MSG = {
  searching: (q) => `🔎 *Searching...*\n━━━━━━━━\n📝 Query: _${q}_`,
  downloadingAudio: (title) => `⬇️ *Downloading Audio...*\n━━━━━━━━\n🎵 _${title}_`,
  downloadingVideo: (title) => `⬇️ *Downloading Video...*\n━━━━━━━━\n🎬 _${title}_`,
  downloadingPhoto: (title) => `⬇️ *Fetching Photo...*\n━━━━━━━━\n🖼️ _${title}_`,
  uploadingAudio: (title) => `⬆️ *Uploading Audio...*\n━━━━━━━━\n🎵 _${title}_`,
  uploadingVideo: (title) => `⬆️ *Uploading Video...*\n━━━━━━━━\n📹 _${title}_`,
  uploadingPhoto: (title) => `⬆️ *Uploading Photo...*\n━━━━━━━━\n🖼️ _${title}_`,
  done: (title, icon) => `✅ *Completed!*\n━━━━━━━━\n${icon} _${title}_\n✨ Sent by *Limo Bot*`,
  notFound: '❌ *Not Found*\n━━━━━━━━\nNo matching results found. Try another keyword or URL.',
  tooLarge: (mb) => `⚠️ *File Too Large*\n━━━━━━━━\n📦 Size: *${mb} MB*\n🚫 Max allowed: *45 MB*`,
  failed: (reason) => `❌ *Download Failed*\n━━━━━━━━\n_${reason}_`
};

function getYtDlpBin() {
  const localBin = path.join(__dirname, 'yt-dlp');
  return fs.existsSync(localBin) ? localBin : 'yt-dlp';
}

function isUrl(str) {
  return /^https?:\/\//i.test(str.trim());
}

function isYouTubeUrl(str) {
  return /^https?:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(str.trim());
}

function extractYouTubeId(str) {
  const m = String(str).match(/(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/i);
  return m ? m[1] : null;
}

function safeFileName(title, ext) {
  const clean = String(title || 'media').replace(/[^\w\s.-]/gi, '').trim().slice(0, 60) || 'media';
  return `${clean}.${ext}`;
}

function getAudioMime(filePath) {
  const ext = path.extname(filePath).toLowerCase().replace('.', '');
  if (ext === 'm4a' || ext === 'mp4') return 'audio/mp4';
  if (ext === 'ogg' || ext === 'opus') return 'audio/ogg; codecs=opus';
  if (ext === 'webm') return 'audio/webm';
  return 'audio/mpeg';
}

async function compressAudioBuffer(buffer, minBytes = COMPRESS_AUDIO_ABOVE) {
  if (!buffer || buffer.length <= minBytes) return buffer;
  const stamp = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const inFile = path.join(os.tmpdir(), `limo_a_in_${stamp}.mp3`);
  const outFile = path.join(os.tmpdir(), `limo_a_out_${stamp}.mp3`);
  try {
    fs.writeFileSync(inFile, buffer);
    await execFileAsync('ffmpeg', [
      '-y',
      '-threads', '1',
      '-i', inFile,
      '-vn',
      '-ar', '24000',
      '-ac', '2',
      '-b:a', '64k',
      '-compression_level', '9',
      outFile
    ], { timeout: 60000 });
    const outBuf = fs.readFileSync(outFile);
    return outBuf.length < buffer.length ? outBuf : buffer;
  } catch {
    return buffer;
  } finally {
    if (fs.existsSync(inFile)) fs.unlinkSync(inFile);
    if (fs.existsSync(outFile)) fs.unlinkSync(outFile);
  }
}

async function resolveYouTube(query) {
  if (isYouTubeUrl(query)) {
    const info = await yts(query).catch(() => null);
    const v = info?.videos?.[0];
    return {
      url: query,
      title: v?.title || 'YouTube Media',
      duration: v?.timestamp || 'Unknown',
      author: v?.author?.name || 'Unknown',
      thumbnail: v?.thumbnail || v?.image || null
    };
  }
  const res = await yts(query);
  const v = res.videos?.[0];
  if (!v) return null;
  return {
    url: v.url,
    title: v.title,
    duration: v.timestamp || 'Unknown',
    author: v.author?.name || 'Unknown',
    thumbnail: v.thumbnail || v.image || null
  };
}

async function obedAudio(query) {
  const ytId = extractYouTubeId(query);
  const searchQuery = ytId || query;

  const res = await axios.get(`${OBED_API}/youtube/search`, {
    params: { q: searchQuery },
    timeout: 20000
  });
  const results = res.data?.results;
  if (!Array.isArray(results) || results.length === 0) return null;

  const ordered = ytId
    ? [...results.filter((r) => r.id === ytId), ...results.filter((r) => r.id !== ytId)]
    : results;

  for (const item of ordered.slice(0, 3)) {
    const link = item.download_audio;
    if (!link || !/^https:\/\//i.test(link)) continue;
    try {
      const dl = await axios.get(link, {
        timeout: 60000,
        responseType: 'arraybuffer',
        maxContentLength: MAX_BYTES,
        maxBodyLength: MAX_BYTES,
        headers: { 'User-Agent': 'Mozilla/5.0' }
      });
      const contentType = String(dl.headers?.['content-type'] || '');
      const buffer = Buffer.from(dl.data);
      if (!/audio\/|octet-stream/i.test(contentType)) continue;
      if (buffer.length < MIN_AUDIO_BYTES || buffer.length > MAX_BYTES) continue;
      return { buffer, title: item.title || query };
    } catch {}
  }
  return null;
}

async function obedSpotifyAudio(query) {
  const res = await axios.get(`${OBED_API}/spotify/search`, {
    params: { q: query },
    timeout: 20000
  });
  const track = res.data?.results?.[0];
  if (!track) return null;
  const artists = Array.isArray(track.artists) ? track.artists.join(' ') : (track.artist || '');
  const label = `${track.title || track.name || query} ${artists}`.trim();
  const audio = await obedAudio(label);
  return audio ? { buffer: audio.buffer, title: label } : null;
}

async function ytDlpAudio(url, outBase) {
  const bin = getYtDlpBin();
  await execFileAsync(bin, [
    '-f', 'bestaudio[ext=m4a][abr<=96]/bestaudio[ext=m4a]/bestaudio',
    '--no-playlist',
    '--max-filesize', '15M',
    '-o', `${outBase}.%(ext)s`,
    url
  ], { timeout: 120000 });
  const dir = path.dirname(outBase);
  const prefix = `${path.basename(outBase)}.`;
  const file = fs.readdirSync(dir).find((f) => f.startsWith(prefix));
  return file ? path.join(dir, file) : null;
}

async function ytDlpVideo(url, outBase, height = 480) {
  const bin = getYtDlpBin();
  await execFileAsync(bin, [
    '-f', `best[ext=mp4][height<=${height}]/bestvideo[height<=${height}][ext=mp4]+bestaudio[ext=m4a]/best[height<=${height}]/best[ext=mp4]/best`,
    '--merge-output-format', 'mp4',
    '--no-playlist',
    '--max-filesize', '45M',
    '-o', `${outBase}.%(ext)s`,
    url
  ], { timeout: 120000 });
  const dir = path.dirname(outBase);
  const prefix = `${path.basename(outBase)}.`;
  const file = fs.readdirSync(dir).find((f) => f.startsWith(prefix));
  return file ? path.join(dir, file) : null;
}

async function fetchPhotoBuffer(url) {
  if (!/^https:\/\//i.test(url)) throw new Error('Only HTTPS image URLs are allowed.');
  const res = await axios.get(url, {
    responseType: 'arraybuffer',
    timeout: 20000,
    maxContentLength: MAX_BYTES,
    headers: { 'User-Agent': 'Mozilla/5.0' }
  });
  const contentType = String(res.headers['content-type'] || '');
  if (!contentType.startsWith('image/')) {
    throw new Error(`URL did not return an image (${contentType || 'unknown'})`);
  }
  return Buffer.from(res.data);
}

async function handleDownloadCommand({ sock, from, msg, reply, cmd, args, botName }) {
  const label = botName || 'Limo Bot';
  if (!args) {
    return reply(
      `💡 *${label} Downloader*\n` +
      `━━━━━━━━\n` +
      `🎵 *.song* / *.play* / *.mp3* <name or YT link>\n` +
      `🎧 *.spotify* <song name>\n` +
      `🎬 *.video* / *.mp4* <name or YT link>\n` +
      `🖼️ *.photo* / *.thumb* <HTTPS image URL or YT name>\n` +
      `ℹ️ *.ytinfo* <name or YT link>`
    );
  }

  // Video command: reply කරලා resolution select කරන්න
  if (cmd === 'video' || cmd === 'mp4' || cmd === 'ytv') {
    const info = await resolveYouTube(args).catch(() => null);
    if (!info) return reply(MSG.notFound);

    const menuText =
      `🎬 *${info.title}*\n` +
      `⏱️ ${info.duration}  |  👤 ${info.author}\n\n` +
      `1. 360p\n` +
      `2. 480p\n` +
      `3. 720p\n` +
      `4. Audio (m4a)\n\n` +
      `Reply with number`;

    return askReply(sock, from, msg, menuText, async (choice, replyMsg) => {
      const tmpBase = path.join(os.tmpdir(), `limo_${Date.now()}`);
      let outFile = null;
      const statusMsg = await sock.sendMessage(
        from,
        { text: choice === 4 ? MSG.downloadingAudio(info.title) : `${MSG.downloadingVideo(info.title)}` },
        { quoted: replyMsg }
      );
      const updateStatus = async (text) => {
        try {
          await sock.sendMessage(from, { text, edit: statusMsg.key });
        } catch {
          await sock.sendMessage(from, { text }, { quoted: replyMsg });
        }
      };

      try {
        if (choice === 4) {
          outFile = await ytDlpAudio(info.url, tmpBase);
          if (!outFile || !fs.existsSync(outFile)) {
            return updateStatus(MSG.failed('Audio could not be downloaded.'));
          }
          const size = fs.statSync(outFile).size;
          if (size > MAX_BYTES) return updateStatus(MSG.tooLarge((size / 1024 / 1024).toFixed(1)));
          const ext = path.extname(outFile).replace('.', '') || 'm4a';
          await updateStatus(MSG.uploadingAudio(info.title));
          await sock.sendMessage(from, {
            audio: { url: outFile },
            mimetype: getAudioMime(outFile),
            fileName: safeFileName(info.title, ext),
            ptt: false
          }, { quoted: replyMsg });
          return updateStatus(MSG.done(info.title, '🎵'));
        }

        const heightMap = { 1: 360, 2: 480, 3: 720 };
        const height = heightMap[choice] || 480;

        outFile = await ytDlpVideo(info.url, tmpBase, height);
        if (!outFile || !fs.existsSync(outFile)) {
          return updateStatus(MSG.failed('Video not found or exceeded 45 MB limit.'));
        }
        const size = fs.statSync(outFile).size;
        if (size > MAX_BYTES) return updateStatus(MSG.tooLarge((size / 1024 / 1024).toFixed(1)));

        await updateStatus(MSG.uploadingVideo(info.title));
        await sock.sendMessage(from, {
          video: { url: outFile },
          mimetype: 'video/mp4',
          caption: `🎬 *${info.title}* (${height}p)\n━━━━━━━━\n⏱️ ${info.duration}  |  👤 ${info.author}\n✨ Sent by *${label}*`
        }, { quoted: replyMsg });
        return updateStatus(MSG.done(info.title, '🎬'));
      } catch (err) {
        return updateStatus(MSG.failed(/ENOENT|not found/i.test(err.message)
          ? '`yt-dlp` not found on server.'
          : err.message.split('\n')[0]));
      } finally {
        if (outFile && fs.existsSync(outFile)) fs.unlinkSync(outFile);
      }
    });
  }

  const statusMsg = await sock.sendMessage(from, { text: MSG.searching(args) }, { quoted: msg });
  const updateStatus = async (text) => {
    try {
      await sock.sendMessage(from, { text, edit: statusMsg.key });
    } catch {
      await sock.sendMessage(from, { text }, { quoted: msg });
    }
  };

  if (cmd === 'photo' || cmd === 'img' || cmd === 'thumb') {
    try {
      let imageUrl = null;
      let title = args;
      if (isUrl(args) && !isYouTubeUrl(args)) {
        imageUrl = args.trim();
        title = 'Direct Image';
      } else {
        const info = await resolveYouTube(args);
        if (!info || !info.thumbnail) return updateStatus(MSG.notFound);
        imageUrl = info.thumbnail;
        title = info.title;
      }

      await updateStatus(MSG.downloadingPhoto(title));
      const buffer = await fetchPhotoBuffer(imageUrl);
      if (buffer.length > MAX_BYTES) {
        return updateStatus(MSG.tooLarge((buffer.length / 1024 / 1024).toFixed(1)));
      }
      await updateStatus(MSG.uploadingPhoto(title));
      await sock.sendMessage(from, {
        image: buffer,
        caption: `🖼️ *${title}*\n━━━━━━━━\n✨ Sent by *${label}*`
      }, { quoted: msg });
      return updateStatus(MSG.done(title, '🖼️'));
    } catch (err) {
      return updateStatus(MSG.failed(err.message.split('\n')[0]));
    }
  }

  if (cmd === 'spotify') {
    try {
      await updateStatus(MSG.downloadingAudio(args));
      const audio = await obedSpotifyAudio(args);
      if (!audio) return updateStatus(MSG.notFound);
      const finalBuf = await compressAudioBuffer(audio.buffer);
      await updateStatus(MSG.uploadingAudio(audio.title));
      await sock.sendMessage(from, {
        audio: finalBuf,
        mimetype: 'audio/mpeg',
        fileName: safeFileName(audio.title, 'mp3'),
        ptt: false
      }, { quoted: msg });
      return updateStatus(MSG.done(audio.title, '🎧'));
    } catch (err) {
      return updateStatus(MSG.failed(err.message.split('\n')[0]));
    }
  }

  if (cmd === 'song' || cmd === 'play' || cmd === 'mp3' || cmd === 'yta') {
    await updateStatus(MSG.downloadingAudio(args));

    try {
      const apiAudio = await obedAudio(args);
      if (apiAudio) {
        const finalBuf = await compressAudioBuffer(apiAudio.buffer);
        await updateStatus(MSG.uploadingAudio(apiAudio.title));
        await sock.sendMessage(from, {
          audio: finalBuf,
          mimetype: 'audio/mpeg',
          fileName: safeFileName(apiAudio.title, 'mp3'),
          ptt: false
        }, { quoted: msg });
        return updateStatus(MSG.done(apiAudio.title, '🎵'));
      }
    } catch (err) {
      console.error('Obed API failed, falling back to yt-dlp:', err.message);
    }

    const info = await resolveYouTube(args).catch(() => null);
    if (!info) return updateStatus(MSG.notFound);
    const tmpBase = path.join(os.tmpdir(), `limo_a_${Date.now()}`);
    let outFile = null;
    try {
      outFile = await ytDlpAudio(info.url, tmpBase);
      if (!outFile || !fs.existsSync(outFile)) {
        return updateStatus(MSG.failed('Audio could not be downloaded.'));
      }
      const size = fs.statSync(outFile).size;
      if (size > MAX_BYTES) return updateStatus(MSG.tooLarge((size / 1024 / 1024).toFixed(1)));
      const ext = path.extname(outFile).replace('.', '') || 'm4a';
      await updateStatus(MSG.uploadingAudio(info.title));
      await sock.sendMessage(from, {
        audio: { url: outFile },
        mimetype: getAudioMime(outFile),
        fileName: safeFileName(info.title, ext),
        ptt: false
      }, { quoted: msg });
      return updateStatus(MSG.done(info.title, '🎵'));
    } catch (err) {
      return updateStatus(MSG.failed(/ENOENT|not found/i.test(err.message)
        ? 'API busy and `yt-dlp` not found on server.'
        : err.message.split('\n')[0]));
    } finally {
      if (outFile && fs.existsSync(outFile)) fs.unlinkSync(outFile);
    }
  }

  const info = await resolveYouTube(args).catch(() => null);
  if (!info) return updateStatus(MSG.notFound);

  if (cmd === 'ytinfo') {
    return updateStatus(
      `ℹ️ *Media Details*\n` +
      `━━━━━━━━\n` +
      `🎬 *Title:* ${info.title}\n` +
      `👤 *Channel:* ${info.author}\n` +
      `⏱️ *Duration:* ${info.duration}\n` +
      `🔗 *Link:* ${info.url}`
    );
  }
}

module.exports = { handleDownloadCommand };
