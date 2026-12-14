import { DatabaseSync } from "node:sqlite";
import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { resolveTime, RequestError } from "./schedule.mjs";

const minute = 60000;
const hour = 60 * minute;
const token = () => randomBytes(32).toString("hex");

export function createLetters({ file, key, send, owner, now = Date.now }) {
    if (!Buffer.isBuffer(key) || key.length !== 32) throw Error("A 32-byte letter key is required.");
    const demo = !send;
    const db = new DatabaseSync(file);
    db.exec(`
        PRAGMA busy_timeout=5000;
        PRAGMA secure_delete=ON;
        CREATE TABLE IF NOT EXISTS settings (fingerprint TEXT PRIMARY KEY);
        CREATE TABLE IF NOT EXISTS codes (
            id TEXT PRIMARY KEY, recipient TEXT, source TEXT, proof TEXT, created INTEGER, tries INTEGER DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS codes_time ON codes(created);
        CREATE TABLE IF NOT EXISTS jobs (
            id TEXT PRIMARY KEY, payload BLOB, due INTEGER, next INTEGER, started INTEGER,
            attempts INTEGER DEFAULT 0, state TEXT, finished INTEGER
        );
        CREATE INDEX IF NOT EXISTS due_jobs ON jobs(state, next);
        CREATE TABLE IF NOT EXISTS deliveries (
            provider TEXT PRIMARY KEY, state TEXT NOT NULL, occurred INTEGER NOT NULL, seen INTEGER NOT NULL
        );
    `);
    const mac = value => createHmac("sha256", key).update(value).digest("hex");
    const fingerprint = mac(demo ? "preview" : owner ? "owner:" + owner.toLowerCase() : "live");
    const settings = db.prepare("SELECT fingerprint FROM settings").get();
    if (settings && settings.fingerprint !== fingerprint) {
        db.close();
        throw Error("Wrong letter key or mail mode for this database.");
    }
    if (!settings) db.prepare("INSERT INTO settings VALUES (?)").run(fingerprint);
    if (!db.prepare("PRAGMA table_info(jobs)").all().some(column => column.name === "provider")) {
        db.exec("ALTER TABLE jobs ADD COLUMN provider TEXT");
    }

    function encrypt(value, id) {
        const iv = randomBytes(12);
        const cipher = createCipheriv("aes-256-gcm", key, iv);
        cipher.setAAD(Buffer.from(id));
        const bytes = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
        return Buffer.concat([iv, cipher.getAuthTag(), bytes]);
    }
    function decrypt(bytes, id) {
        const decipher = createDecipheriv("aes-256-gcm", key, bytes.slice(0, 12));
        decipher.setAAD(Buffer.from(id));
        decipher.setAuthTag(bytes.slice(12, 28));
        return JSON.parse(Buffer.concat([decipher.update(bytes.slice(28)), decipher.final()]).toString());
    }

    function address(value) {
        if (typeof value !== "string" || value.length > 254 ||
            !/^[a-z0-9._%+'-]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,63}$/i.test(value)) {
            throw new RequestError("Enter a valid email address.");
        }
        return value;
    }
    async function issue({ email }, ip) {
        const to = address(email);
        if (owner && to.toLowerCase() !== owner.toLowerCase()) {
            throw new RequestError("Use your Resend account address for this local test.");
        }
        const recipient = mac("email:" + to.toLowerCase());
        const source = mac("ip:" + ip);
        const stamp = now();
        const counts = db.prepare(`SELECT max(CASE WHEN recipient=? THEN created END) last,
            sum(recipient=?) perEmail, sum(source=?) perIP, count(*) total FROM codes WHERE created>?`)
            .get(recipient, recipient, source, stamp - hour);
        if (counts.last != null && counts.last > stamp - minute) {
            throw new RequestError("Wait a minute before requesting another code.", 429);
        }
        if (counts.perEmail >= 5 || counts.perIP >= 20 || counts.total >= 300) {
            throw new RequestError("Too many code requests. Please try again later.", 429);
        }
        const challenge = token();
        const code = String(randomInt(1000000)).padStart(6, "0");
        const id = mac("id:" + challenge);
        db.prepare("UPDATE codes SET proof=NULL WHERE recipient=?").run(recipient);
        db.prepare("INSERT INTO codes(id,recipient,source,proof,created) VALUES(?,?,?,?,?)")
            .run(id, recipient, source, mac(id + ":" + code), stamp);
        if (demo) return { challenge, testCode: code };
        try {
            await send({ to, id: "verify/" + id, subject: "Your Share Space verification code",
                text: "Your code is " + code + ". It expires in 10 minutes. Enter it only on Share Space. If you didn’t request it, ignore this email." });
        } catch {
            db.prepare("UPDATE codes SET proof=NULL WHERE id=?").run(id);
            throw new RequestError("Couldn’t send a code. Check the address and try again in a minute.", 503);
        }
        return { challenge };
    }

    function schedule(input) {
        const { challenge, code, text, date, time, zone, due } = input;
        const to = address(input.email);
        if (typeof text !== "string" || !text.trim() || text.length > 5000) {
            throw new RequestError("Write a letter of up to 5,000 characters.");
        }
        if (!resolveTime(input).includes(due) || due <= now()) {
            throw new RequestError("Choose a future time and check the time zone.");
        }
        if (typeof challenge !== "string" || !/^[a-f0-9]{64}$/.test(challenge) ||
            typeof code !== "string" || !/^\d{6}$/.test(code)) {
            throw new RequestError("Enter the six-digit code.");
        }
        const id = mac("id:" + challenge);
        const check = db.prepare("SELECT * FROM codes WHERE id=?").get(id);
        if (!check?.proof || check.created + 10 * minute <= now() || check.tries >= 5) {
            throw new RequestError("Code expired or used. Request a new code.");
        }
        if (check.recipient !== mac("email:" + to.toLowerCase()) ||
            !timingSafeEqual(Buffer.from(check.proof), Buffer.from(mac(id + ":" + code)))) {
            db.prepare("UPDATE codes SET tries=tries+1 WHERE id=?").run(id);
            throw new RequestError("That code doesn’t match. Check the address and code.");
        }
        const receipt = token();
        const job = mac("receipt:" + receipt);
        const payload = encrypt({ to, text, date, time, zone }, job);
        db.exec("BEGIN IMMEDIATE");
        try {
            const used = db.prepare("UPDATE codes SET proof=NULL WHERE id=? AND proof=?").run(id, check.proof);
            if (used.changes !== 1) throw new RequestError("Code already used. Request a new code.");
            db.prepare("INSERT INTO jobs(id,payload,due,next,state) VALUES (?,?,?,?,'queued')")
                .run(job, payload, due, due);
            db.exec("COMMIT");
        } catch (error) {
            db.exec("ROLLBACK");
            throw error;
        }
        return { receipt, due, demo };
    }

    function lookup({ receipt }, cancel) {
        if (typeof receipt !== "string" || !/^[a-f0-9]{64}$/.test(receipt)) throw new RequestError("Invalid receipt.");
        const id = mac("receipt:" + receipt);
        if (cancel) db.prepare(`UPDATE jobs SET state='cancelled',payload=NULL,finished=?
            WHERE id=? AND state='queued' AND attempts=0`).run(now(), id);
        const row = db.prepare(`SELECT coalesce(d.state,j.state) AS state, j.due, j.payload, j.attempts
            FROM jobs j LEFT JOIN deliveries d ON j.provider=d.provider WHERE j.id=?`).get(id);
        if (!row) throw new RequestError("Receipt no longer available.", 404);
        return { state: row.state, due: row.due, canCancel: row.state === "queued" && !row.attempts,
            preview: demo && row.state === "simulated" ? decrypt(row.payload, id).text : undefined };
    }

    // Events can arrive before the send response. Keep only status and a keyed message ID.
    function recordDelivery(event) {
        const states = new Map([
            ["email.delivered", "delivered"], ["email.delivery_delayed", "delayed"],
            ["email.bounced", "bounced"], ["email.failed", "failed"],
            ["email.suppressed", "suppressed"], ["email.complained", "complained"]
        ]);
        const state = states.get(event.type);
        if (!state || demo) return;
        const message = event.data?.email_id;
        const occurred = Date.parse(event.created_at);
        if (!message || typeof message !== "string" || !Number.isFinite(occurred)) {
            throw new RequestError("Missing delivery event data.");
        }
        db.prepare(`INSERT INTO deliveries(provider,state,occurred,seen) VALUES(?,?,?,?)
            ON CONFLICT(provider) DO UPDATE SET state=excluded.state,occurred=excluded.occurred,seen=excluded.seen
            WHERE excluded.occurred >= deliveries.occurred AND
            (deliveries.state='delayed' OR (deliveries.state='delivered' AND excluded.state IN ('bounced','complained')))`)
            .run(mac("resend:" + message), state, occurred, now());
    }

    // A lease recovers interrupted sends. Retries use the same provider key for less than 24 hours.
    async function tick() {
        const stamp = now();
        db.prepare("DELETE FROM codes WHERE created<=?").run(stamp - hour);
        db.prepare("DELETE FROM jobs WHERE finished<=?").run(stamp - 24 * hour);
        db.prepare("DELETE FROM deliveries WHERE seen<=?").run(stamp - 24 * hour);
        db.prepare(`UPDATE jobs SET state='failed',payload=NULL,finished=?
            WHERE finished IS NULL AND started<=?`).run(stamp, stamp - 23 * hour);
        const job = db.prepare(`UPDATE jobs SET state='sending', next=?, started=coalesce(started,?), attempts=attempts+1
            WHERE id=(SELECT id FROM jobs WHERE state IN ('queued','sending') AND next<=? AND due<=?
            ORDER BY next LIMIT 1) RETURNING *`).get(stamp + minute, stamp, stamp, stamp);
        if (!job) return false;
        try {
            const { to, text } = decrypt(job.payload, job.id);
            const message = !demo && await send({ to, text, id: "letter/" + job.id, subject: "A letter from your past self" });
            db.prepare("UPDATE jobs SET state=?,finished=?,payload=?,provider=? WHERE id=?")
                .run(demo ? "simulated" : "accepted", now(), demo ? job.payload : null,
                    message ? mac("resend:" + message) : null, job.id);
        } catch (error) {
            if (error.permanent) {
                db.prepare("UPDATE jobs SET state='failed',payload=NULL,finished=? WHERE id=?").run(now(), job.id);
                return true;
            }
            const retry = Math.max(error.retryAfter || 0, Math.min(30 * minute, 10000 * 2 ** Math.min(8, job.attempts - 1)));
            db.prepare("UPDATE jobs SET state='queued',next=? WHERE id=?").run(now() + retry, job.id);
            console.warn("A letter send was not confirmed. Retry scheduled.");
        }
        return true;
    }

    async function handle(action, input, ip) {
        switch (action) {
            case "options": return { demo, ownerTest: Boolean(owner) };
            case "times": return { options: resolveTime(input), now: now() };
            case "code": return issue(input, ip);
            case "schedule": return schedule(input);
            case "status": return lookup(input, false);
            case "cancel": return lookup(input, true);
            default: throw new RequestError("Unknown letter action.", 404);
        }
    }
    return { handle, tick, recordDelivery, close: () => db.close() };
}
