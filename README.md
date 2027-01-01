# 🤖 Limo Bot

A fast, modular WhatsApp bot built with **@whiskeysockets/baileys**, designed to run smoothly 24/7 on low-RAM free hosting panels like **Bot-Hosting.net**.

---

## ✨ Features

- **📥 Media Downloaders**
  - YouTube / Spotify audio (`.song`, `.play`, `.mp3`, `.spotify`)
  - YouTube video & thumbnails (`.video`, `.mp4`, `.photo`, `.thumb`, `.ytinfo`, `.yts`)
  - TikTok HD no-watermark videos, separate photos, or no-transition MP4 slideshows (`.tt`, `.tt <url> slide`, `.tt <url> doc`)
  - Instagram HD posts, reels & carousels via RapidAPI (`.ig`, `.ig <url> doc`)
  - Facebook public videos & reels (`.fb`, `.fb <url> doc`)
  - Pinterest photos & videos (`.pin`, `.pinterest`)
- **🤖 Gemini AI & Quick Replies**
  - Conversational auto-reply (`.autoai on/off`) with natural replies & instant Quick Replies
  - Ask anything (`.gemini` / `.ai`), clear chat history (`.aireset`)
  - Automatic fallback model support + HTTP keep-alive for faster responses
- **👁️ View-Once & Anti-Delete**
  - Recover unopened View-Once media including iOS wrapped messages (`.vv` / `.viewonce`)
  - Anti-Delete messages (`.antidelete on/off`) & Anti-Delete status (`.antistatus on/off`)
- **🛡️ Group & Admin Panel**
  - Dedicated Admin Control Panel (`.admin` / `.panel`) with secret-code bootstrap, feature toggles, system status, bot name edit, and remote restart
  - Group tools (`.groupinfo`, `.tagall`, `.hidetag`, `.antilink`, `.welcome`, `.afk`, `.note`)
- **🎨 Smart & Utilities**
  - Stickers (`.sticker`, `.toimg`), Text-to-Speech (`.tts`), Auto-Bio (`.autobio`), Presence (`.presence`)
  - Search (`.google`, `.wiki`), Translate (`.tr`), Weather, Dictionary, Calculator, Unit Converter, Fun commands
  - Secret owner-only Voice Clips list/player

---

## 🚀 Deploy on Bot-Hosting.net (Free 24/7)

1. **Fork this repository**
   - Click **Fork** at the top right of `https://github.com/vixerprojects/limo-bot`.
2. **Create a free Node.js deployment on [Bot-Hosting.net](https://bot-hosting.net)**
   - Sign in, click **Create Deployment**, choose **Node.js**.
   - Under **Settings → GitHub**, connect your **forked repository** (`<your-username>/limo-bot`, branch `main`).
   - Enable **Auto-pull at restart** only if you update code via GitHub (turn it **OFF** if you edit files directly inside the panel).
3. **Create `config.env`**
   - Open **Files** in Bot-Hosting and create a new file named `config.env` (or rename `config.env.example` to `config.env`):

```env
BOT_NAME=Limo Bot
OWNER_NAME=YourName
PREFIX=.
AUTO_VOICE=true
OWNER_NUMBER=
ADMIN_CODE=change_this_secret_code

# Optional: Gemini AI (get a free key at [https://aistudio.google.com/apikey](https://aistudio.google.com/apikey))
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_FALLBACK_MODELS=gemini-3.8-flash

# Optional: Instagram HD Carousel Downloader (RapidAPI)
RAPIDAPI_KEY=
RAPIDAPI_IG_HOST=instagram-downloader-download-instagram-stories-videos4.p.rapidapi.com
```

4. **Start the bot & scan the QR code**
   - Go to **Console** and click **Start**.
   - Open WhatsApp on your phone → **Linked Devices → Link a Device** → scan the QR code shown in the console.
5. **Activate your Admin access**
   - After connecting, send `.admin <your_ADMIN_CODE> me` in WhatsApp to register your exact WhatsApp ID (`@lid` supported).
   - Type `.admin` or `.panel` to open the control panel.

> **Note:** On Bot-Hosting's Free Plan, remember to click **Renew** from the dashboard every 4 days so your deployment stays online. Clicking Renew on time keeps `auth_info/` and all your files intact — no QR re-scan needed.

---

## 🔒 Security Rules

Never commit or upload these files to a public GitHub repository:
- `config.env` (contains API keys & secret admin code)
- `auth_info/` (contains your WhatsApp login session)
- `data/db.json` (contains saved admins & chat toggles)
- `node_modules/` (auto-installed from `package.json`)

---

## 📄 Disclaimer

This bot is built for personal and educational use using the unofficial `@whiskeysockets/baileys` library. Do not use it for spam or automated abuse.
