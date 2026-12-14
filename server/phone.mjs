import { randomBytes, randomInt } from "node:crypto";
import { RequestError } from "./schedule.mjs";

// Only used on the owner-test Wi-Fi listener. Restarting rotates both secrets.
export function createPhoneGate() {
    const pin = String(randomInt(100000000)).padStart(8, "0");
    const cookie = "sharespace_phone=" + randomBytes(32).toString("hex");
    const attempts = new Map();

    async function allow(req, res, origin, path) {
        if (req.headers.cookie?.split(/;\s*/).includes(cookie)) return true;
        if (path === "/pair" && req.method === "POST") {
            if (req.headers.origin !== origin) throw new RequestError("Unexpected origin.", 403);
            const ip = req.socket.remoteAddress;
            const now = Date.now();
            const recent = (attempts.get(ip) || []).filter(t => t > now - 60000);
            if (recent.length >= 5) throw new RequestError("Please wait a minute before trying again.", 429);
            recent.push(now);
            attempts.set(ip, recent);
            let body = "";
            for await (const part of req) {
                if (body.length + part.length > 128) throw new RequestError("Invalid pairing request.");
                body += part;
            }
            if (new URLSearchParams(body).get("pin") === pin) {
                attempts.delete(ip);
                res.writeHead(303, {
                    "Set-Cookie": cookie + "; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800",
                    Location: "/express.html#letters"
                });
            } else {
                res.writeHead(303, { Location: "/pair?retry" });
            }
            res.end();
            return false;
        }
        if (req.method !== "GET" || !(path === "/" || path === "/pair" || path.endsWith(".html"))) {
            throw new RequestError("Pair this device first.", 403);
        }
        res.writeHead(200, {
            "Content-Type": "text/html; charset=utf-8",
            "Referrer-Policy": "same-origin",
            "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'"
        });
        res.end(`<!doctype html><html lang="en"><meta charset="utf-8">
            <meta name="viewport" content="width=device-width,initial-scale=1">
            <title>Pair your phone | Share Space</title>
            <style>
                body{margin:0;background:#291c16;color:#f5e5cc;font:16px/1.6 system-ui}
                main{max-width:23rem;margin:12vh auto;padding:0 1.5rem}
                small{letter-spacing:.18em}h1{line-height:1.2}
                input,button{box-sizing:border-box;padding:.9rem;width:100%;border-radius:.8rem;border:0;font:inherit;margin:.5rem 0}
                input{letter-spacing:.24em}button{background:#f5e5cc;color:#291c16;font-weight:700}
            </style>
            <main><small>SHARE SPACE</small><h1>Pair your phone</h1>
            <p>Enter the pairing code from your computer to test real email delivery on this Wi-Fi network.</p>
            ${req.url === "/pair?retry" ? '<p role="alert">That code didn’t match. Try again.</p>' : ""}
            <form action="/pair" method="post"><label>Pairing code
            <input type="password" name="pin" inputmode="numeric" pattern="[0-9]{8}" maxlength="8" autocomplete="off" required></label>
            <button>Open future letters</button></form>
            <p>Use a trusted Wi-Fi network and sample text. This local connection uses HTTP.</p></main></html>`);
        return false;
    }
    return { pin, allow };
}
