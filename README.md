<img src="limo_bot_social_preview.jpeg" alt="Limo Bot Banner" width="100%" />

# ✨ Limo Bot

**AI-Powered, Low-RAM, Cloud Direct-URL WhatsApp Bot**

<p>
<img src="https://img.shields.io/badge/Node.js-20%2B%20(24%20rec)-339933?style=for-the-badge&logo=node.js&logoColor=white" alt="Node.js" />
<img src="https://img.shields.io/badge/JavaScript-CommonJS-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black" alt="JavaScript" />
<img src="https://img.shields.io/badge/Baileys-Multi--Device-25D366?style=for-the-badge&logo=whatsapp&logoColor=white" alt="Baileys" />
<img src="https://img.shields.io/badge/Gemini-3.5%20Flash--Lite-4285F4?style=for-the-badge&logo=google&logoColor=white" alt="Gemini" />
<img src="https://img.shields.io/badge/Cloudflare-Workers%20AI-F38020?style=for-the-badge&logo=cloudflare&logoColor=white" alt="Cloudflare" />
<img src="https://img.shields.io/badge/RAM-256MB%20Ready-FF6F00?style=for-the-badge" alt="Low RAM" />
</p>

## ✨ Features

* 🤖 **Gemini AI (`gemini-3.5-flash-lite`)** — Sinhala/English replies, DM auto-reply, short memory cap, `.autoai on/off`.

* 🎨 **Auto Photo Editor (No Command)** — Send or reply to a photo with natural Sinhala, Singlish, or English instructions (e.g., *"background eka blur karanna"*). Uses Gemini as intent router + **Cloudflare Workers AI (FLUX.2)** with 4 MB cap & edit lock.

* 🎭 **Auto-Sticker** — Automatic sticker & custom sticker replies (`.autosticker`, `.addsticker`, `.stickers`, `.stickercount`).

* 🔑 **Multi-Key Rotation** — Lazy-loading pool for Gemini & RapidAPI keys with rate-limit cooldowns.

* 📥 **Cloud Direct-URL Downloads** — YouTube, Spotify, IG, FB, TikTok, Threads, Reddit, Pinterest, MediaFire, GDrive, Pixeldrain, Catbox.

* 🛡️ **Privacy & Guards** — View-once recovery, anti-delete, anti-status, owner control panel.

* 🇱🇰 **Sri Lanka Suite & Tools** — Live news (Hiru, Ada Derana, Lankadeepa), 2027 Poya days, holidays, postal codes, NIC decoder, weather, crypto, currency, QR, URL shortener, reminders, games.

* ⚡ **Low-RAM Ready** — Built for 256 MB hosts (`MAX_CONCURRENT_DL = 2`, auto temp cleanup). Type **`.menu`** in WhatsApp for all commands.

## 🚀 Fork & Setup Guide

1. **Fork & Clone**
   Click **Fork** on GitHub, then run:

   ```
   git clone https://github.com/<your-username>/limo-bot.git
   cd limo-bot
   npm install
   
   ```

   *(Node.js 24 recommended for built-in `fetch`/`FormData`/`Blob`. Install `ffmpeg` for `.sticker`/`.toimg`.)*

2. **Create `config.env`** *(get free keys from [Google AI Studio](https://www.google.com/search?q=https%3A%2F%2Faistudio.google.com%2F))*

   ```
   GEMINI_KEYS=key1,key2
   RAPIDAPI_KEYS=key1,key2
   BOT_NAME=Limo Bot
   OWNER_NAME=Your Name
   OWNER_NUMBER=947XXXXXXXX
   PAIRING_NUMBER=947XXXXXXXX
   USE_PAIRING_CODE=false
   PREFIX=.
   AUTO_VOICE=true
   
   ```

3. **Create `photo_config.env`** *(Optional — [Cloudflare](https://www.google.com/search?q=https%3A%2F%2Fdash.cloudflare.com) → AI → Workers AI → Use REST API)*

   > Create a token with **only** `Account → Workers AI → Read` and `Account → Workers AI → Edit`. Never grant DNS, Pages, Zone, or Global API Key access.

   ```
   PHOTO_EDIT_ENABLED=true
   CF_ACCOUNT_ID=your_account_id
   CF_API_TOKEN=your_api_token
   CF_IMAGE_MODEL=@cf/black-forest-labs/flux-2-klein-9b
   PHOTO_MAX_BYTES=4194304
   PHOTO_EDIT_WIDTH=1024
   PHOTO_EDIT_HEIGHT=1024
   
   ```

   Models: `flux-2-klein-4b` (fastest) · `flux-2-klein-9b` (balanced) · `flux-2-dev` (best detail/portraits, higher neuron cost).

4. **Start & Link WhatsApp**

   ```
   node index.js
   
   ```

   Scan the terminal QR code via **WhatsApp → Linked Devices → Link a Device**.

## 💬 Using Auto Photo Edit (No Command)

With `.autoai on` (enabled by default in DMs):

* Send a photo with a caption like `"background eka blur karanna"` or `"cartoon style karanna"`.

* Or reply to an existing photo with your edit request in Sinhala, Singlish, or English.

* Regular questions about a photo (like `"meka mokakda?"`) automatically fall back to normal Gemini chat replies.

## ☁️ Hosting & Security

* Optimized for **Bot-Hosting (256 MB RAM)** and **HeavenCloud (356 MB RAM)**.

* Never run the same `auth_info/` session folder on two servers at the same time.

* Add these to `.gitignore` and **never push them to GitHub**:

  ```
  node_modules/
  auth_info/
  data/
  config.env
  photo_config.env
  cookies.txt
  
  ```

## ⚠️ Disclaimer

This project is an unofficial WhatsApp Multi-Device bot built for personal and educational use. Use it responsibly and follow WhatsApp's Terms of Service.

<div align="center"><sub>Powered by <b>Limo MD</b></sub></div>
