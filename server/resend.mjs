import { createHmac, timingSafeEqual } from "node:crypto";
import { RequestError } from "./schedule.mjs";

// Only the owner-test process can use Resend's shared sender.
export function resendMailer({ apiKey, from, owner, request = fetch }) {
    if (!apiKey || !from) throw Error("Set RESEND_API_KEY and LETTER_FROM before enabling email.");
    return async ({ to, subject, text, id }) => {
        if (owner && to.toLowerCase() !== owner.toLowerCase()) {
            throw new RequestError("Use your Resend account address for this local test.");
        }
        const response = await request("https://api.resend.com/emails", {
            method: "POST",
            redirect: "error",
            headers: {
                Authorization: "Bearer " + apiKey,
                "Content-Type": "application/json",
                "Idempotency-Key": id
            },
            body: JSON.stringify({ from, to: [to], subject, text }),
            signal: AbortSignal.timeout(15000)
        });
        if (!response.ok) {
            // Never surface provider response bodies, which can include the recipient address.
            const code = (await response.json().catch(() => null))?.name;
            const reason = typeof code === "string" && /^[a-z_]{1,64}$/.test(code) ? code : "send_error";
            console.warn("Resend rejected request", response.status, reason);
            const error = Error("Mail service rejected the request.");
            error.permanent = [400, 404, 413, 422].includes(response.status);
            const seconds = Number(response.headers.get("Retry-After"));
            if (seconds > 0) error.retryAfter = Math.min(seconds, 3600) * 1000;
            throw error;
        }
        const result = await response.json();
        if (!result?.id || typeof result.id !== "string") throw Error("No Resend message ID.");
        return result.id;
    };
}

export function webhookVerifier(secret) {
    if (!/^whsec_[\w+/=-]+$/.test(secret) || Buffer.from(secret.slice(6), "base64").length < 16) {
        throw Error("Set RESEND_WEBHOOK_SECRET to the signing secret for this endpoint.");
    }
    const key = Buffer.from(secret.slice(6), "base64");
    return (headers, raw, now = Date.now()) => {
        const id = headers["svix-id"];
        const stamp = headers["svix-timestamp"];
        const signatures = headers["svix-signature"] || "";
        if (!id || !/^\d+$/.test(stamp) || Math.abs(now - Number(stamp) * 1000) > 300000) {
            throw new RequestError("Invalid webhook timestamp.", 401);
        }
        const expected = createHmac("sha256", key).update(id + "." + stamp + ".").update(raw).digest();
        const valid = signatures.split(" ").some(sig => {
            if (!sig.startsWith("v1,")) return false;
            const received = Buffer.from(sig.slice(3), "base64");
            return received.length === expected.length && timingSafeEqual(received, expected);
        });
        if (!valid) throw new RequestError("Invalid webhook signature.", 401);
    };
}
