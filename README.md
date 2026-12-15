# Share Space

> **A Safe Place for Your Thoughts** — a warm, calm, static reflection web app where visitors can express their feelings, read short grounding reflections, follow a guided breathing exercise, and unwind with an ambient starlight soundscape.

Designed & developed by **Henry Jr. Bue** (2nd Year BSIT — Website Design & Development).

---

## Features

* **Optional check-in** — Select a feeling on Home or My Sky to see a suggestion. Opening an article, breathing guide, candle or writing prompt does not save the feeling.
* **My Sky** — Add stars explicitly, browse by month, select a star to see its date and feeling, remove individual stars, reset all months or download the constellation as a PNG.
* **Letters to your future self** — Keep a letter in your browser or verify your email address with a one-time code and schedule a message. No account is required. The email option is separate from Share Your Feelings.
* **Light a candle** — Choose an intention and open a quiet candlelit view. The sound control uses the same player as the header. Extinguish the candle or press Escape to leave.
* **Privacy Mode** — Use the header lock to hide saved data and pause Express draft saving, bookmarks, favorites, stars and letters. Quick exit (Alt + Shift + X) replaces the page with a blank one. It does not clear history. Clear personal data removes saved items after confirmation.

Stars, device-only letters, receipts and draft text are stored unencrypted in this browser. A device-only letter’s opening date is a display rule. Anyone with access to the browser can inspect local storage or switch off Privacy Mode. Clearing site data deletes local items, including the ability to cancel scheduled mail. It does not cancel scheduled emails or erase downloaded files. Send Message still submits to Google Forms in either mode.

* **Warm Earthy & Starlight Aesthetic:** Preserved parchment (`#f7f4ef`), charcoal (`#2f2f2f`), espresso (`#5A4033`), and champagne glow (`#F5E5CC`) palette with a **Warm Dark / Light Mode** toggle persisted in `localStorage`.
* **Dynamic Brown Galaxy Backdrop:** Compressed Milky Way background (`assets/background.jpg`) layered with a smooth cosmic drift animation and a `<canvas>` twinkling starfield with subtle pointer parallax and occasional shooting stars (respects `prefers-reduced-motion`).
* **Continuous Built-In Web Audio Soundscape:** Zero-asset, infinite-duration Web Audio synthesizer with three calming moods (**Night Mix**, **Starlight**, **Warm Rain**) and volume control. Plays uninterrupted across all pages via a lightweight soft-navigation router.
* **Express Page (`express.html`):**
  * Mood quick-select chips, live character counters, inline accessible validation, and auto-saved local drafts (`localStorage`).
  * **Release Without Saving:** Dissolves written thoughts into rising starlight embers purely on the visitor's device with zero network traffic.
  * **Message submission** — The form sends only an alias, a feeling and a story. It filters control characters and HTML tags, neutralizes spreadsheet formulas, and checks the honeypot, fill time, 60-second cooldown and connection status.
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
├── sky.html                   # Constellation and candle
├── express.html               # Share Feelings, Release Without Saving and future letters
├── read.html                  # Filterable reflection library + Article Reader modal
├── about.html                 # Mission, guidelines, crisis helplines, FAQ
├── confirmation.html          # Personalized post-submit acknowledgment
├── manifest.json              # PWA web app manifest
├── sw.js                      # Offline Service Worker
├── server/                    # Local web server, letter queue, scheduling and tests
├── css/
│   ├── letter-mail.css        # Email delivery form
│   ├── sky.css                # Check-in, privacy and My Sky styles
│   └── style.css              # Unified light/dark theme, layout & animations
├── js/
│   ├── letter-mail.js         # Verification, time zone and receipt controls
│   ├── sky.js                 # Check-in, privacy and My Sky interactions
│   └── main.js                # Persistent shell, soft router, Web Audio & page logic
├── workers/
│   └── express-proxy.js       # Optional Cloudflare Worker proxy for Google Forms
└── assets/
    ├── background.jpg         # Compressed Milky Way hero/banner backdrop
    ├── sharespace-logo.svg    # Vector SHH.. + share arrow logo & favicon
    └── sharespace-logo.png    # Raster fallback logo
```

---

## Vercel deployment

[Share Space on Vercel](https://sharespace-pi.vercel.app/) builds automatically from `main`. Push a feature branch for a preview, then merge it into `main` to publish. Check the deployment result in [Vercel](https://vercel.com/haanyabval/sharespace).

Run `node server/build-preview.mjs --vercel` to check the same build locally. Vercel publishes only `dist/`. The build copies an explicit list of files, so add new public assets to `server/build-preview.mjs` and update the offline cache in `sw.js` when applicable. Keep the generated directory out of Git.

Public letters are device-only. The build removes the email controls and client script and does not start a mail server. Keep Resend credentials and the letter database out of Vercel. The separate GitHub Pages site uses its own static branch and does not update on a push to `main`.

## Free static preview

Run `node server/build-preview.mjs` to create a fresh directory in the system temporary folder. Publish only the contents of the printed directory. The preview includes device-only letters, My Sky and the existing Google Forms submission. It omits the email form, mail client, server, test data and credentials. Letters remain in the same browser and are lost if its site data is cleared. Use sample text for testing.

The `codex/pages-preview` branch contains the static files for GitHub Pages. Keep the full application on the source branch. Publishing a new preview requires rebuilding the static files. Scheduled delivery requires separate hosting as described below.

## Running Locally

Use Node.js 24 with its built-in SQLite support. No packages or API keys are needed for a preview.

```bash
node server/start.mjs
```

Open [Express](http://127.0.0.1:8000/express.html#letters). Choose **Email my future self**, use sample details and enter the code shown in the test inbox. Choose a time a few minutes ahead to test. Check the receipt after that time to open the simulated message. Keep the server running. The preview does not send mail or verify ownership of a real inbox. Its temporary database and demo key are in the system temporary directory under `sharespace-preview`. Use fictional details only.

For a phone preview on trusted Wi-Fi, append `--wifi=192.168.1.14` with the computer’s current private IPv4 address. This also enables a local HTTP listener on that network. Set `LETTER_PORT` to change port 8000. Each browser and origin has its own local data. Static file servers support the local-only features without the letter API.

Run `node --test server/letters.test.mjs server/resend.test.mjs` for the schedule, code, cancellation, persistence, mail transport and webhook tests. All provider calls in these tests are mocked.

## Verified email delivery

### Test with your own Resend account

1. Create a [Resend account](https://resend.com/signup). In [API Keys](https://resend.com/api-keys), create a **Sending access** key named `sharespace-owner-test` for testing with the shared sender. No personal domain is needed for this step.
2. Run `node server/init-owner.mjs` to create the Git-ignored `.env.local` if absent. Enter the key in `RESEND_API_KEY` and your exact Resend account email in `RESEND_TEST_TO`. Keep the generated `LETTER_KEY` unchanged. Never paste keys into chat or client-side files. Use the included server, which blocks access to environment and database files.
3. Run `node --env-file=.env.local server/start.mjs --owner-test --check` to check configuration without contacting Resend. Then run `node --env-file=.env.local server/start.mjs --owner-test` to open the local owner-only server. It does not send anything until a code is requested or a previously scheduled test letter comes due.
4. Open [the owner test](http://127.0.0.1:8001/express.html#letters). Choose **Email my future self** and use your Resend account email. Schedule a short sample a few minutes ahead. Enter the code from your real inbox and keep the server running. Check [Resend Emails](https://resend.com/emails) and your inbox. The [shared sender](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain) is restricted to the account holder. This mode uses a separate local database and has no public webhook.

### Test from a phone on the same Wi-Fi

Leave the desktop owner test running at `127.0.0.1:8001`. In a second terminal, run `node server/phone-preview.mjs 192.168.1.14`, replacing the address with your computer's current private Wi-Fi IPv4 address. Open the printed link on your phone and enter the eight-digit pairing code shown in that terminal. The six-digit code sent later by Resend verifies your email address.

Use a trusted network and sample text because this local connection uses HTTP. The phone listener accepts only local subnet connections. It forwards requests to the same desktop queue and reads no Resend credentials. The pairing cookie lasts up to eight hours. Stop the phone listener with Ctrl+C to end Wi-Fi access. Restarting it changes the pairing code. Keep the desktop process running for scheduled mail. Check or cancel phone-created letters in the same phone browser that scheduled them.

### Live configuration for later

The real service requires one always-running Node.js 24 process and a persistent disk. A static site alone cannot process scheduled mail. Store secrets in the host's environment manager. Keep separate keys for local and production mail.

- **Managed host** — Run `node server/start.mjs --live --hosted`. This uses the host's `PORT` and binds on all interfaces. Use only behind the host’s HTTPS ingress. Serve the site and API on the same origin, preserve the original Host header and use `/healthz` as the health check. On Render or Railway, attach a volume at `/data`, set `LETTER_DB=/data/letters.sqlite`, keep one replica and disable idle sleep.
- **Self-managed host** — Run `node server/start.mjs --live` behind a local HTTPS reverse proxy. This mode binds only to loopback. Forward the site and all API routes. Add `--check` to validate environment settings without starting the server.

Add a sending subdomain you own in [Resend Domains](https://resend.com/domains). Publish the exact DNS records shown, wait for verification and create a separate sending-only key restricted to that subdomain. Turn off open and click tracking for private correspondence. The example domain below is a placeholder.

| Variable | Required value |
| --- | --- |
| `LETTER_ORIGIN` | Canonical HTTPS origin without a trailing slash |
| `LETTER_DB` | Private, persistent SQLite file path, distinct from preview storage |
| `LETTER_KEY` | Stable 32-byte random key in hex. Generate once with `node -p "require('node:crypto').randomBytes(32).toString('hex')"` and keep a secure backup separate from the database |
| `RESEND_API_KEY` | Server-side Resend sending key scoped to the verified subdomain |
| `LETTER_FROM` | Plain sender address such as `letters@mail.example.com`. The app adds the Share Space display name |
| `RESEND_WEBHOOK_SECRET` | Endpoint signing secret beginning with `whsec_`. Without it, the app can report acceptance only |

When a public HTTPS origin is available, add `https://YOUR-HOST/api/resend/webhook` under [Resend Webhooks](https://resend.com/webhooks). Subscribe to `email.delivered`, `email.delivery_delayed`, `email.failed`, `email.bounced`, `email.suppressed` and `email.complained`. Copy the signing secret to the server environment and restart. The server verifies the signed raw body and timestamp before processing notifications. The browser's **Check status** action shows the most recent result. Delivered means the receiving server accepted the message. It does not guarantee inbox placement or a read.

The six-digit code expires after ten minutes or five incorrect attempts. Requesting another code invalidates the previous one. The server limits requests per address and source. Behind a reverse proxy the source limit applies to the proxy, so plan capacity accordingly. Only the verified address can receive that letter. The server stores an encrypted address and message using AES-256-GCM. The browser holds an opaque receipt for checking status and cancelling before the first send attempt. Treat receipts as private. Privacy Mode hides these controls and pauses new scheduling.

The server resolves the local minute using IANA time zone rules and checks the selected UTC instant again when scheduling. Skipped times are rejected. Repeated times require an explicit choice. The confirmed instant stays fixed if the visitor travels or time zone laws later change. Keep the server clock and Node time zone data up to date. An online worker checks once per second and handles one letter per pass. Downtime and backlogs can delay dispatch. The email provider and recipient’s inbox control final arrival.

The server submits plain text using the [Resend email API](https://resend.com/docs/api-reference/emails/send-email). Temporary failures reuse a [provider idempotency key](https://resend.com/docs/dashboard/emails/idempotency-keys) for up to 23 hours. Permanent validation errors stop retries. A successful API response means provider acceptance. Live payloads are removed on acceptance, cancellation or final failure. Status rows and simulated inbox contents expire 24 hours after completion. Provider and recipient copies are outside this database.

---

## Optional: Securing Google Forms IDs with Cloudflare Workers

By default, `express.html` submits sanitized entries directly to Google Forms. If you publish Share Space publicly and want to hide `FORM_ID` and every `entry.*` ID from client-side DevTools with real server-side rate limiting:

1. Deploy `workers/express-proxy.js` to [Cloudflare Workers](https://workers.cloudflare.com/) (free tier).
2. Configure the Worker with `GOOGLE_FORM_ID`, `ENTRY_NAME`, `ENTRY_FEELING`, `ENTRY_STORY`, and `ALLOWED_ORIGIN`.
3. Paste your deployed Worker URL into `const PROXY_URL = ""` near the top of `js/main.js`.

---

## Disclaimer

Share Space is a student-built reflection project and is **not** a substitute for licensed therapy, counseling, or emergency crisis care.
