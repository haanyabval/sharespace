/**
 * SHARE SPACE — Optional Cloudflare Worker Proxy for Google Forms
 * ------------------------------------------------------------------
 * Deploy this to Cloudflare Workers (free tier) to keep GOOGLE_FORM_ID
 * and ENTRY_* IDs completely hidden off client-side JS and get real
 * server-side validation, rate limiting, and JSON error responses.
 *
 * Required Worker Environment Secrets:
 *   GOOGLE_FORM_ID  - Your Google Form ID
 *   ENTRY_NAME      - e.g. entry.1447296113
 *   ENTRY_EMAIL     - e.g. entry.2606285
 *   ENTRY_FEELING   - e.g. entry.1169652296
 *   ENTRY_STORY     - e.g. entry.751107227
 *   ALLOWED_ORIGIN  - e.g. https://yourusername.github.io (or * for testing)
 *
 * Once deployed, paste the Worker URL into PROXY_URL in js/main.js.
 */

const LIMITS = { name: 50, email: 100, feeling: 100, story: 2000 };
const STRICT_EMAIL_RE = /^[a-zA-Z0-9][a-zA-Z0-9._%+-]*@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;
const ipBuckets = new Map();
const WINDOW_MS = 60 * 1000;
const MAX_PER_WINDOW = 3;

function cleanText(raw, maxLength, multiline = false) {
    let text = String(raw || "")
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200D\uFEFF]/g, "")
        .replace(/<\/?[a-z][^>]*>/gi, "");

    text = multiline
        ? text.replace(/\r\n?/g, "\n").replace(/\n{4,}/g, "\n\n\n").trim()
        : text.replace(/\s+/g, " ").trim();

    if (/^[=+\-@\t\r]/.test(text)) {
        text = "'" + text;
    }
    return text.slice(0, maxLength);
}

function isRateLimited(ip) {
    const now = Date.now();
    const record = ipBuckets.get(ip) || [];
    const recent = record.filter((ts) => now - ts < WINDOW_MS);
    if (recent.length >= MAX_PER_WINDOW) {
        ipBuckets.set(ip, recent);
        return true;
    }
    recent.push(now);
    ipBuckets.set(ip, recent);
    return false;
}

export default {
    async fetch(request, env) {
        const origin = env.ALLOWED_ORIGIN || "*";
        const corsHeaders = {
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Methods": "POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type"
        };

        if (request.method === "OPTIONS") {
            return new Response(null, { status: 204, headers: corsHeaders });
        }

        if (request.method !== "POST") {
            return Response.json({ ok: false, error: "Method not allowed." }, { status: 405, headers: corsHeaders });
        }

        const clientIp = request.headers.get("CF-Connecting-IP") || "unknown";
        if (isRateLimited(clientIp)) {
            return Response.json(
                { ok: false, error: "Too many submissions. Please wait a minute and try again." },
                { status: 429, headers: corsHeaders }
            );
        }

        let body;
        try {
            body = await request.json();
        } catch {
            return Response.json({ ok: false, error: "Invalid JSON payload." }, { status: 400, headers: corsHeaders });
        }

        // Honeypot check
        if (body.website) {
            return Response.json({ ok: true }, { status: 200, headers: corsHeaders });
        }

        const name = cleanText(body.name, LIMITS.name, false);
        const email = cleanText(body.email, LIMITS.email, false);
        const feeling = cleanText(body.feeling, LIMITS.feeling, false);
        const story = cleanText(body.story, LIMITS.story, true);

        if (!name || !feeling || !story) {
            return Response.json({ ok: false, error: "Please complete all required fields." }, { status: 400, headers: corsHeaders });
        }

        if (email && !STRICT_EMAIL_RE.test(email)) {
            return Response.json({ ok: false, error: "Invalid email format." }, { status: 400, headers: corsHeaders });
        }

        const formUrl = `https://docs.google.com/forms/d/e/${env.GOOGLE_FORM_ID}/formResponse`;
        const params = new URLSearchParams();
        params.append(env.ENTRY_NAME, name);
        params.append(env.ENTRY_EMAIL, email);
        params.append(env.ENTRY_FEELING, feeling);
        params.append(env.ENTRY_STORY, story);

        const upstream = await fetch(formUrl, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: params.toString()
        });

        if (!upstream.ok && upstream.status !== 302) {
            return Response.json(
                { ok: false, error: "Upstream form submission failed." },
                { status: 502, headers: corsHeaders }
            );
        }

        return Response.json({ ok: true }, { status: 200, headers: corsHeaders });
    }
};
