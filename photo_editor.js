// photo_editor.js — Command-less Auto Photo Editor (Gemini Intent Router + Cloudflare FLUX.2 klein)
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const { geminiPool } = require('./key_pool');

const CONFIG_PATH = path.join(__dirname, 'photo_config.env');
const ROUTER_MODEL = 'gemini-3.5-flash-lite';

let isEditing = false; // Prevents RAM spikes on 256 MB Bot-Hosting

function loadPhotoConfig() {
  const cfg = {
    PHOTO_EDIT_ENABLED: 'true',
    CF_ACCOUNT_ID: process.env.CF_ACCOUNT_ID || '',
    CF_API_TOKEN: process.env.CF_API_TOKEN || '',
    CF_IMAGE_MODEL: '@cf/black-forest-labs/flux-2-klein-4b',
    PHOTO_MAX_BYTES: '4194304', // 4 MB
    PHOTO_EDIT_WIDTH: '1024',
    PHOTO_EDIT_HEIGHT: '1024',
  };

  if (fs.existsSync(CONFIG_PATH)) {
    const lines = fs.readFileSync(CONFIG_PATH, 'utf8').split(/\r?\n/);
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq === -1) continue;
      const key = line.slice(0, eq).trim();
      const val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
      if (key) cfg[key] = val;
    }
  }

  return {
    enabled: String(cfg.PHOTO_EDIT_ENABLED).toLowerCase() === 'true',
    accountId: cfg.CF_ACCOUNT_ID,
    apiToken: cfg.CF_API_TOKEN,
    model: cfg.CF_IMAGE_MODEL || '@cf/black-forest-labs/flux-2-klein-4b',
    maxBytes: Number(cfg.PHOTO_MAX_BYTES) || 4194304,
    width: String(Number(cfg.PHOTO_EDIT_WIDTH) || 1024),
    height: String(Number(cfg.PHOTO_EDIT_HEIGHT) || 1024),
  };
}

// Extracts an image message either directly from msg or from the quoted message
function extractTargetImage(msg) {
  const m = msg.message;
  if (!m) return null;

  if (m.imageMessage) {
    return {
      isDirect: true,
      imageMessage: m.imageMessage,
      text: (m.imageMessage.caption || '').trim(),
      mediaMsg: msg,
    };
  }

  const ctx = m.extendedTextMessage?.contextInfo;
  const quoted = ctx?.quotedMessage;
  if (quoted?.imageMessage) {
    const text = (m.extendedTextMessage?.text || '').trim();
    return {
      isDirect: false,
      imageMessage: quoted.imageMessage,
      text,
      mediaMsg: {
        key: {
          remoteJid: msg.key.remoteJid,
          id: ctx.stanzaId,
          participant: ctx.participant,
        },
        message: quoted,
      },
    };
  }

  return null;
}

// Uses gemini-3.5-flash-lite (Free Tier, via existing key_pool) to detect edit intent & translate Sinhala/Singlish -> English prompt
async function detectEditIntent(userText) {
  if (!geminiPool.size || !userText) return { edit: false, prompt: '' };

  const body = {
    systemInstruction: {
      parts: [
        {
          text:
            'You are a strict intent classifier for a WhatsApp photo-editing bot. ' +
            'Decide if the user wants to EDIT/MODIFY/TRANSFORM the attached or replied photo ' +
            '(examples: blur background, remove bg, cartoon style, make it night, add sunglasses, change shirt color, fix lighting, restore, Sinhala/Singlish like "background eka blur karanna", "meeka cartoon karanna", "lassana karanna", "kalu sudu karanna"). ' +
            'If the user is just asking a question about the photo (like "meka mokakda", "read this text") or casually chatting, set edit to false. ' +
            'Reply ONLY with valid JSON: {"edit": true, "prompt": "<concise English image editing instruction>"} or {"edit": false, "prompt": ""}.',
        },
      ],
    },
    contents: [{ role: 'user', parts: [{ text: userText.slice(0, 400) }] }],
    generationConfig: {
      temperature: 0.1,
      maxOutputTokens: 120,
      responseMimeType: 'application/json',
    },
  };

  try {
    const raw = await geminiPool.run(async (apiKey) => {
      const res = await axios.post(
        `https://generativelanguage.googleapis.com/v1beta/models/${ROUTER_MODEL}:generateContent`,
        body,
        { params: { key: apiKey }, timeout: 12000 }
      );
      return res.data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    });
    const parsed = JSON.parse(raw.trim());
    return {
      edit: Boolean(parsed.edit) && Boolean(parsed.prompt),
      prompt: String(parsed.prompt || '').trim(),
    };
  } catch (err) {
    console.error('Photo intent check error:', err.message);
    return { edit: false, prompt: '' };
  }
}

async function callCloudflareFluxEdit({ imageBuffer, mimeType, prompt, cfg }) {
  const url = `https://api.cloudflare.com/client/v4/accounts/${cfg.accountId}/ai/run/${cfg.model}`;

  const form = new FormData();
  form.append('prompt', prompt);
  form.append('width', cfg.width);
  form.append('height', cfg.height);
  form.append(
    'input_image_0',
    new Blob([imageBuffer], { type: mimeType || 'image/jpeg' }),
    'input.jpg'
  );

  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.apiToken}` },
    body: form,
    signal: AbortSignal.timeout(45000),
  });

  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success || !data?.result?.image) {
    const errMsg = data?.errors?.[0]?.message || `HTTP ${res.status}`;
    throw new Error(`Cloudflare AI error: ${errMsg}`);
  }

  return Buffer.from(data.result.image, 'base64');
}

/**
 * Call inside your messages.upsert handler before handleGeminiAutoReply.
 * Returns true if the message was handled as a photo edit.
 */
async function handleAutoPhotoEdit({ sock, msg, from, isGroup, db, downloadMedia }) {
  const cfg = loadPhotoConfig();
  if (!cfg.enabled || !cfg.accountId || !cfg.apiToken) return false;
  if (msg.key.fromMe) return false;

  // Respect existing autoai on/off toggle
  const isExplicitlyOff = db?.autoai?.[from] === false;
  const isOn = db?.autoai?.[from] === true;
  if (isGroup ? !isOn : isExplicitlyOff) return false;

  const target = extractTargetImage(msg);
  if (!target || !target.text) return false;

  // Quick length/command guard so normal commands aren't intercepted
  if (/^[.!\/]/.test(target.text)) return false;

  // Check if it's actually an image-editing request
  const intent = await detectEditIntent(target.text);
  if (!intent.edit) return false;

  if (isEditing) {
    await sock.sendMessage(
      from,
      { text: '⏳ තව photo එකක් edit වෙන ගමන්... තත්පර කිහිපයකින් ආයේ දාන්න 😊' },
      { quoted: msg }
    );
    return true;
  }

  const fileLen = Number(target.imageMessage.fileLength || 0);
  if (fileLen > cfg.maxBytes) {
    await sock.sendMessage(
      from,
      { text: '⚠️ Photo එක ලොකු වැඩියි (Max 4 MB). පොඩි photo එකක් දාන්න 😊' },
      { quoted: msg }
    );
    return true;
  }

  isEditing = true;
  let inputBuffer = null;
  let outputBuffer = null;

  try {
    await sock.sendPresenceUpdate('composing', from);
    inputBuffer = await downloadMedia(target.mediaMsg);

    if (!inputBuffer || inputBuffer.length > cfg.maxBytes) {
      throw new Error('Image buffer empty or exceeds 4 MB limit.');
    }

    outputBuffer = await callCloudflareFluxEdit({
      imageBuffer: inputBuffer,
      mimeType: target.imageMessage.mimetype || 'image/jpeg',
      prompt: intent.prompt,
      cfg,
    });

    await sock.sendMessage(
      from,
      { image: outputBuffer, caption: '✨ Edit කරලා ඉවරයි!' },
      { quoted: msg }
    );
    return true;
  } catch (err) {
    console.error('Auto photo edit error:', err.message);
    await sock.sendMessage(
      from,
      { text: `😔 Sorry, මේ photo එක edit කරන්න බැරි වුණා.\n_${err.message.split('\n')[0]}_` },
      { quoted: msg }
    );
    return true;
  } finally {
    inputBuffer = null;
    outputBuffer = null;
    isEditing = false;
    await sock.sendPresenceUpdate('paused', from).catch(() => {});
  }
}

module.exports = { handleAutoPhotoEdit };