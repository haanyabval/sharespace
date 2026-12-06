# Share Space

> **A Safe Place for Your Thoughts** — a warm, calm, static reflection web app where visitors can express their feelings, read short grounding reflections, follow a guided breathing exercise, and unwind with an ambient starlight soundscape.

Designed & developed by **Henry Jr. Bue** (2nd Year BSIT — Website Design & Development).

---

## Features

* **Warm Earthy & Starlight Aesthetic:** Preserved parchment (`#f7f4ef`), charcoal (`#2f2f2f`), espresso (`#5A4033`), and champagne glow (`#F5E5CC`) palette with a **Warm Dark / Light Mode** toggle persisted in `localStorage`.
* **Dynamic Brown Galaxy Backdrop:** Compressed Milky Way background (`assets/background.jpg`) layered with a smooth cosmic drift animation and a `<canvas>` twinkling starfield with subtle pointer parallax and occasional shooting stars (respects `prefers-reduced-motion`).
* **Continuous Built-In Web Audio Soundscape:** Zero-asset, infinite-duration Web Audio synthesizer with three calming moods (**Night Mix**, **Starlight**, **Warm Rain**) and volume control. Plays uninterrupted across all pages via a lightweight soft-navigation router.
* **Express Page (`express.html`):**
  * Mood quick-select chips, live character counters, inline accessible validation, and auto-saved local drafts (`localStorage`).
  * **Release Without Saving:** Dissolves written thoughts into rising starlight embers purely on the visitor's device with zero network traffic.
  * **Hardened Submission Pipeline:** Sanitizes control characters & raw HTML tags, neutralizes Google Sheets formula injection (`=`, `+`, `-`, `@`), enforces strict email validation, honeypot, bot fill-time check, 60-second cooldown, and offline detection.
* **Read & Reflect (`read.html`):**
  * 7 complete reflection articles with topic filters, live search, local **Saved** bookmarks, and an accessible **Article Reader Modal** with scroll progress bar and keyboard focus trap.
* **Home & Grounding (`index.html`):**
  * Interactive Positive Affirmations carousel (Previous/Next, indicator dots, Random Reminder, Copy, Save Favorite) and a **4-second Guided Breathing widget**.
* **About & Support (`about.html`):**
  * Community guidelines, interactive FAQ accordion, and 24/7 crisis support helpline directory.
* **Installable Offline PWA (`manifest.json` + `sw.js`):**
  * Installable on mobile home screens; cached pages, Read articles, Breathing Guide, and Web Audio soundscape work offline.

---

## Project Structure

```text
sharespace/
├── index.html                 # Home (hero, pillars, affirmations, breathing guide)
├── express.html               # Share Feelings form + Release Without Saving mode
├── read.html                  # Filterable reflection library + Article Reader modal
├── about.html                 # Mission, guidelines, crisis helplines, FAQ
├── confirmation.html          # Personalized post-submit acknowledgment
├── manifest.json              # PWA web app manifest
├── sw.js                      # Offline Service Worker
├── css/
│   └── style.css              # Unified light/dark theme, layout & animations
├── js/
│   └── main.js                # Persistent shell, soft router, Web Audio & page logic
├── workers/
│   └── express-proxy.js       # Optional Cloudflare Worker proxy for Google Forms
└── assets/
    ├── background.jpg         # Compressed Milky Way hero/banner backdrop
    ├── sharespace-logo.svg    # Vector SHH.. + share arrow logo & favicon
    └── sharespace-logo.png    # Raster fallback logo
```

---

## Running Locally

Because soft navigation and the PWA Service Worker use `fetch()`, preview the site over HTTP (rather than double-clicking `index.html` over `file://`):

```bash
# Using VS Code Live Server, Python, or Node:
npx serve .
# or
python -m http.server 8000
```

Then open `http://localhost:8000` in your browser.

---

## Optional: Securing Google Forms IDs with Cloudflare Workers

By default, `express.html` submits sanitized entries directly to Google Forms. If you publish Share Space publicly and want to hide `FORM_ID` and every `entry.*` ID from client-side DevTools with real server-side rate limiting:

1. Deploy `workers/express-proxy.js` to [Cloudflare Workers](https://workers.cloudflare.com/) (free tier).
2. Add your Worker secrets: `GOOGLE_FORM_ID`, `ENTRY_NAME`, `ENTRY_EMAIL`, `ENTRY_FEELING`, `ENTRY_STORY`, and `ALLOWED_ORIGIN`.
3. Paste your deployed Worker URL into `const PROXY_URL = ""` near the top of `js/main.js`.

---

## Disclaimer

Share Space is a student-built reflection project and is **not** a substitute for licensed therapy, counseling, or emergency crisis care.
