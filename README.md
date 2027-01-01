&lt;div align=&quot;center&quot;&gt;

&lt;img src=&quot;./limo_bot_social_preview.jpg&quot; alt=&quot;Limo Bot Banner&quot; width=&quot;100%&quot; /&gt;

# ✨ Limo Bot

**AI-Powered, Low-RAM, Cloud Direct-URL WhatsApp Bot**

&lt;p&gt;
  &lt;img src=&quot;https://img.shields.io/badge/Node.js-20%2B-339933?style=for-the-badge&amp;logo=node.js&amp;logoColor=white&quot; alt=&quot;Node.js&quot; /&gt;
  &lt;img src=&quot;https://img.shields.io/badge/JavaScript-CommonJS-F7DF1E?style=for-the-badge&amp;logo=javascript&amp;logoColor=black&quot; alt=&quot;JavaScript&quot; /&gt;
  &lt;img src=&quot;https://img.shields.io/badge/Baileys-Multi--Device-25D366?style=for-the-badge&amp;logo=whatsapp&amp;logoColor=white&quot; alt=&quot;Baileys&quot; /&gt;
  &lt;img src=&quot;https://img.shields.io/badge/Gemini%20AI-2.5%20Flash-4285F4?style=for-the-badge&amp;logo=google&amp;logoColor=white&quot; alt=&quot;Gemini AI&quot; /&gt;
  &lt;img src=&quot;https://img.shields.io/badge/RAM-256MB%20Ready-FF6F00?style=for-the-badge&quot; alt=&quot;Low RAM&quot; /&gt;
&lt;/p&gt;

&lt;/div&gt;

---

## ✨ Features

- 🤖 **Gemini AI Assistant** — Smart conversational replies in English & Sinhala, automatic DM replies, short memory cap, and instant `.autoai on/off` control.
- 🔑 **Multi-Key Auto-Rotation** — Built-in lazy-loading key pool rotates across multiple Gemini and RapidAPI keys automatically with rate-limit cooldowns.
- 📥 **Cloud Direct-URL Downloads** — Fast, low-RAM media and file downloads from YouTube, Spotify, Instagram, Facebook, TikTok, Threads, Reddit, Pinterest, MediaFire, Google Drive, Pixeldrain, and Catbox.
- 🛡️ **Privacy & Auto Guards** — Recover view-once photos/videos, anti-delete message protection, anti-status saver, and owner control panel.
- 🇱🇰 **Sri Lanka Info Suite** — Live news feeds (Hiru, Ada Derana, Lankadeepa), 2027 Poya days, public holidays, postal codes, mobile operator lookup, and NIC decoder.
- 🛠️ **Everyday Utilities & Fun** — Weather, crypto prices, currency conversion, QR/barcodes, URL shortener, SSL/DNS/IP checks, RSS reader, timed reminders, jokes, and trivia quiz.
- ⚡ **Ultra-Lightweight Hosting** — Zero extra bloat, concurrency-limited download queue (`MAX_CONCURRENT_DL = 2`), and clean mobile-friendly menus designed for iOS and Android WhatsApp.

> Type **`.menu`** in WhatsApp to browse all categories and commands anytime.

---

## 🚀 Quick Setup

1. **Install packages**
   ```bash
   npm install
   ```

2. **Add `config.env`** in the root folder:
   ```env
   GEMINI_KEYS=your_key_1,your_key_2
   RAPIDAPI_KEYS=your_rapidapi_key_1,your_rapidapi_key_2
   OWNER_NAME=Your Name
   OWNER_NUMBER=947XXXXXXXX
   ```

3. **Start the bot**
   ```bash
   node index.js
   ```

---

## ☁️ Hosting Notes

- Optimized for free-tier hosts like **Bot-Hosting** (`256 MB RAM`) and **HeavenCloud** (`356 MB RAM`).
- Never run the same `auth_info/` session folder on two servers at the same time.
- Keep `config.env`, `auth_info/`, and `cookies.txt` private (do not push them to GitHub).

---

## ⚠️ Disclaimer

This project is an unofficial WhatsApp Multi-Device bot built for personal and educational use. Use it responsibly and follow WhatsApp's Terms of Service.

&lt;div align=&quot;center&quot;&gt;
  &lt;sub&gt;Powered by &lt;b&gt;Limo MD&lt;/b&gt;&lt;/sub&gt;
&lt;/div&gt;
