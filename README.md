<div align="center">

<img src="./IMG_9382_under_1MB.jpg" alt="Limo Bot Banner" width="360" style="border-radius: 18px;" />

✨ Limo Bot (Limo MD)

AI-Powered, Low-RAM, Cloud Direct-URL WhatsApp Bot

<p>
<img src="https://img.shields.io/badge/Node.js-20%2B-339933?style=for-the-badge&logo=node.js&logoColor=white" alt="Node.js" />
<img src="https://img.shields.io/badge/JavaScript-CommonJS-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black" alt="JavaScript" />
<img src="https://img.shields.io/badge/Baileys-WhatsApp%20MD-25D366?style=for-the-badge&logo=whatsapp&logoColor=white" alt="Baileys" />
<img src="https://img.shields.io/badge/Gemini%20AI-2.5%20Flash-4285F4?style=for-the-badge&logo=google&logoColor=white" alt="Gemini AI" />
<img src="https://img.shields.io/badge/Axios-HTTP%20Client-5A29E4?style=for-the-badge&logo=axios&logoColor=white" alt="Axios" />
<img src="https://img.shields.io/badge/RAM-256MB%20Optimized-FF6F00?style=for-the-badge" alt="Low RAM" />
</p>

<p>
<a href="#-features">Features</a> •
<a href="#-commands">Commands</a> •
<a href="#-project-structure">Structure</a> •
<a href="#-setup--configuration">Setup</a> •
<a href="#-deployment-tips">Deployment</a>
</p>

</div>

⚡ Features

Low RAM & CPU Architecture — Built specifically for free-tier hosts (Bot-Hosting 256 MB RAM / HeavenCloud 356 MB RAM) using Direct-URL pass-through and a concurrency-limited download queue (MAX_CONCURRENT_DL = 2).

Smart Gemini AI + Auto-Reply — Auto-replies to incoming DMs by default (disable anytime with .autoai off), remembers short context safely (MAX_CHATS = 60 RAM cap), and responds warmly in English or Sinhala.

Lazy-Loading Multi-Key Rotation — key_pool.js automatically rotates across comma-separated GEMINI_KEYS and RAPIDAPI_KEYS on quota/rate-limit errors (429/401/403) with automatic cooldowns.

Zero Extra Bloat — Most plugins (extras_all.js, extras_more.js, cloud_files.js) rely strictly on built-in Node.js modules (os, tls, crypto) and already-installed axios.

Sri Lanka Local Info — Live RSS news (Hiru, Ada Derana, Lankadeepa), 2027 Poya days, public holidays, postal codes, mobile operator detection, and NIC decoding.

Mobile-Friendly Menus — Clean emoji-titled dot-bullet menus optimized for iOS and Android WhatsApp (no broken box borders or hidden interactive buttons).

🧰 Tech Stack & Languages

Layer

Technology

Runtime & Language

JavaScript (CommonJS), Node.js v18 – v24

WhatsApp Protocol

@whiskeysockets/baileys (Multi-Device)

AI Engine

Google Gemini API (gemini-2.5-flash-lite / gemini-2.5-flash)

HTTP & Parsing

axios, Node built-in https, tls, os, lightweight regex RSS/OG parsers

Media Support

Direct-URL streaming, ffmpeg-static, optional yt-dlp / cookies.txt

Storage

Lightweight JSON (data/db.json)

📋 Commands

Default prefix: . (changeable in config.env). Type .menu for categories or .help 1 / .help 2 / .help 3 for full lists.

📂 Category Shortcuts

Command

Description

.menu

Show main category menu

.help 1

Full downloads command list

.help 2

Full AI & system command list

.help 3

Full info & utility tools list

.dlmn

All download commands

.musicdl

Songs, Spotify, Audius & lyrics

.socialdl

Instagram, Facebook, TikTok, YouTube & PeerTube

.filedl

MediaFire, Google Drive, Pixeldrain & Catbox

.mediamn

Gemini AI chat commands

.automn

View-once & anti-delete tools

.infomn

News, Poya, crypto, weather & NIC

.toolsmn

Utility, SSL, reminders & quiz

.mainmn

System & admin controls

🎵 Music & Audio

Command

Description

.song / .play

Search and download song

.spotify

Download Spotify music track

.mp3 / .yta

Download YouTube MP3 audio

.itunes

Get iTunes song preview

.deezer

Get Deezer song preview

.audius

Search Audius music tracks

.lyrics

Find full song lyrics

🎬 Video, Social & YouTube

Command

Description

.video / .mp4 / .ytv

Download YouTube video

.ytinfo

Show YouTube video details

.peertube

Search PeerTube video list

.photo / .img

Search and download image

.thumb

Download YouTube thumbnail

.ig / .insta

Download Instagram post or reel

.fb / .fbvideo

Download Facebook public video

.tt / .tiktok

Download TikTok video media

.thread / .th

Download Threads media post

.reddit / .rd

Download Reddit post media

.pin / .pinterest

Search & download Pinterest pins

☁️ Cloud Files

Command

Description

.mediafire / .mf

Download MediaFire public file

.gdrive / .gd / .drive

Download Google Drive file

.pixeldrain / .pd

Download Pixeldrain direct file

.catbox

Download Catbox hosted file

.resolve

Reveal direct download link

.unshorten

Expand shortened web link

🤖 Gemini AI

Command

Description

.gemini / .ai

Ask Gemini AI anything

.autoai on/off

Toggle automatic AI replies

.aireset

Clear AI chat memory

🛡️ Privacy & Auto

Command

Description

.vv / .viewonce

Save view-once photo or video

.antidelete

Toggle anti-delete message guard

.antistatus

Toggle anti-status saver guard

⚙️ System & Admin

Command

Description

.ping

Check response speed, RAM & uptime

.alive / .hi

Quick bot online status check

.owner

Show owner contact details

.system

Show Node.js, OS & server info

.stats

Show bot uptime, RAM & reminders

.jid

Show current chat JID

.admin / .panel

Open owner control panel

.apisites

Check live API up/down status

🔎 Search & Sri Lanka Info

Command

Description

.google / .g

Search the web via Google

.wiki

Search Wikipedia article summary

.news [hiru|derana|lankadeepa]

Latest Sri Lanka RSS news

.newsread <url>

Read full news article text

.poya

Upcoming 2027 Poya day dates

.holidays

Sri Lanka 2027 public holidays

.postcode <city>

Look up city postal code

.phone <number>

Identify Sri Lanka mobile network

.prayer [city]

Daily prayer times

.horoscope <sign>

Daily zodiac horoscope

.crypto [coin]

Live cryptocurrency price

.weather <city>

Live city weather

.nic <number>

Decode Sri Lanka NIC (DOB, gender)

.define / .dict

English word definitions

.country

Country facts & info

.github

Look up GitHub profile

.npm / .pypi

Package registry info

.book / .recipe

Search books & cooking recipes

.time / .sun

World timezones & sunrise/sunset

.earthquake / .iss

Recent earthquakes & ISS tracker

🛠️ Utility, Dev & Fun

Command

Description

.qr / .barcode

Generate QR code or barcode image

.short

Shorten a long web URL

.currency

Convert live currency rates

.calc / .health

BMI, age & daily BMR calories

.unit / .color

Unit converter & HEX/RGB converter

.genpass / .uuid / .hash

Password, UUID & hash generator

.encode / .text / .json

Encode/decode, transform & format JSON

.regex / .cron / .validate

Regex tester, cron explainer & validator

.emoji

Show emoji Unicode codepoints

.ip / .dns / .ssl

IP lookup, DNS records & SSL expiry

.og / .rss / .headers

Open Graph tags, RSS reader & HTTP headers

.remind / .reminders / .delremind

Timed chat reminders (10s, 5m, 2h, 1d)

.joke / .quiz / .inspire

Jokes, trivia quiz & quotes

.fact / .advice / .fun

Facts, advice, dice, coin & 8ball

📁 Project Structure

limo-bot/
├── index.js                 # Main bot entry & command switch router
├── cloud_menu.js            # Clean dot-bullet menus & Direct-URL queue
├── cloud_files.js           # MediaFire, GDrive, Pixeldrain & Catbox DL
├── extras_all.js            # Free-API & built-in utility commands (41 cmds)
├── extras_more.js           # System, SL news/info, dev & reminders (28 cmds)
├── gemini_v3.js             # Gemini AI chat + DM auto-reply + key rotation
├── instagram.js             # IG, FB, Threads & Reddit downloader
├── key_pool.js              # Lazy-loading API key rotation manager
├── admin.js                 # Owner control panel
├── config.env               # Environment variables & API keys
├── data/
│   └── db.json              # Persistent chat settings & reminders
├── auth_info/               # WhatsApp session credentials (keep private!)
└── IMG_9382_under_1MB.jpg   # README banner image


🚀 Setup & Configuration

Install dependencies

npm install


Create config.env in the project root:

# Gemini AI (comma-separated for automatic key rotation)
GEMINI_KEYS=your_gemini_key_1,your_gemini_key_2
GEMINI_MODEL=gemini-2.5-flash-lite
GEMINI_FALLBACK_MODELS=gemini-2.5-flash

# RapidAPI (optional, comma-separated for rotation)
RAPIDAPI_KEYS=your_rapidapi_key_1,your_rapidapi_key_2

# Owner Info (for .owner command)
OWNER_NAME=Your Name
OWNER_NUMBER=947XXXXXXXX


Run the bot

node index.js


☁️ Deployment Tips

Low-RAM Hosting: Designed for free tiers like Bot-Hosting (256 MB RAM / 25% CPU) and HeavenCloud (356 MB RAM / 20% CPU).

Session Safety: Never run the exact same auth_info/ session folder on two servers at the same time — it will disconnect WhatsApp.

Keep Keys Private: Never commit config.env, auth_info/, or cookies.txt to a public GitHub repository. Add them to .gitignore.

⚠️ Disclaimer

This bot is an unofficial WhatsApp Multi-Device client built for personal and educational use. Use responsibly and follow WhatsApp's Terms of Service. Always respect copyright and privacy when downloading media or checking public records.

<div align="center">
<sub>Made with ❤️ • Powered by <b>Limo MD</b></sub>
</div>

## 📄 Disclaimer

This bot is built for personal and educational use using the unofficial `@whiskeysockets/baileys` library. Do not use it for spam or automated abuse.
