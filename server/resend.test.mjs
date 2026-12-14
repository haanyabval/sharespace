import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { createLetters } from "./letters.mjs";
import { resendMailer, webhookVerifier } from "./resend.mjs";

const owner = "owner@example.com";
const start = Date.parse("2032-01-01T00:00Z");
const due = start + 60000;

test("local owner test restricts both the code and the real mail transport", async t => {
    const calls = [];
    const send = resendMailer({
        apiKey: "mock", from: "Share Space <onboarding@resend.dev>", owner,
        request: async (url, options) => {
            calls.push({ url, ...options, body: JSON.parse(options.body) });
            return Response.json({ id: "id-" + calls.length });
        }
    });
    const db = createLetters({ file: ":memory:", key: randomBytes(32), send, owner });
    t.after(() => db.close());
    assert.deepEqual(await db.handle("options"), { demo: false, ownerTest: true });
    await assert.rejects(db.handle("code", { email: "other@example.com" }, "local"), /account address/);
    await assert.rejects(send({ to: "other@example.com" }), /account address/);
    assert.equal(calls.length, 0);
    const proof = await db.handle("code", { email: owner }, "local");
    assert.equal(proof.testCode, undefined);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].headers.Authorization, "Bearer mock");
    assert.match(calls[0].headers["Idempotency-Key"], /^verify\//);
    assert.deepEqual(calls[0].body.to, [owner]);
    assert.equal(calls[0].body.from, "Share Space <onboarding@resend.dev>");
});

test("webhooks use the exact body, require a fresh signature and allow signing key rotation", () => {
    const key = randomBytes(32);
    const verify = webhookVerifier("whsec_" + key.toString("base64"));
    const raw = Buffer.from('{"type": "email.delivered"}');
    const timestamp = String(start / 1000);
    const mac = createHmac("sha256", key).update("msg_a." + timestamp + ".").update(raw).digest("base64");
    const headers = { "svix-id": "msg_a", "svix-timestamp": timestamp, "svix-signature": "v1,invalid v1," + mac };
    verify(headers, raw, start);
    assert.throws(() => verify(headers, Buffer.from('{"type":"email.delivered"}'), start), /signature/);
    assert.throws(() => verify(headers, raw, start + 301000), /timestamp/);
    assert.throws(() => verify({ ...headers, "svix-id": "msg_b" }, raw, start), /signature/);
    assert.throws(() => verify({}, raw, start), /timestamp/);
});

async function queue(t, sendLetter) {
    let now = start;
    let code;
    const send = async message => {
        if (message.id.startsWith("letter/")) return sendLetter();
        code = message.text.match(/\d{6}/)[0];
        return "code-only";
    };
    const db = createLetters({ file: ":memory:", key: randomBytes(32), send, now: () => now });
    t.after(() => db.close());
    const proof = await db.handle("code", { email: owner }, "test");
    const receipt = await db.handle("schedule", {
        ...proof, code, email: owner, text: "sample", date: "2032-01-01", time: "00:01", zone: "UTC", due
    });
    now = due;
    return {
        tick: db.tick,
        advance: ms => { now += ms; },
        status: async () => (await db.handle("status", receipt)).state,
        event: (type, time = due, id = "letter-id") => db.recordDelivery({
            type: "email." + type, data: { email_id: id }, created_at: new Date(time).toISOString()
        })
    };
}

test("receipts reflect delivery, tolerate early or duplicate events and never regress to delayed", async t => {
    const q = await queue(t, () => "letter-id");
    q.event("delivered", due, "code-only");
    q.event("delivery_delayed");
    await q.tick();
    assert.equal(await q.status(), "delayed");
    q.event("delivered", due + 500);
    q.event("delivered", due + 500);
    q.event("delivery_delayed", due + 100);
    q.event("delivery_delayed", due + 600);
    assert.equal(await q.status(), "delivered");
    q.event("complained", due + 800);
    assert.equal(await q.status(), "complained");
});

for (const type of ["bounced", "failed", "suppressed"]) {
    test("provider " + type + " is distinct from acceptance", async t => {
        const q = await queue(t, () => "letter-id");
        await q.tick();
        assert.equal(await q.status(), "accepted");
        q.event(type);
        q.event("delivered");
        assert.equal(await q.status(), type);
    });
}

test("respects a provider throttle and stops retrying a permanent validation failure", async t => {
    let count = 0;
    const send = resendMailer({
        apiKey: "mock", from: "sender@example.com",
        request: async () => ++count === 1
            ? Response.json({ name: "rate_limit_exceeded" }, { status: 429, headers: { "Retry-After": "60" } })
            : Response.json({ name: "validation_error" }, { status: 422 })
    });
    const q = await queue(t, () => send({ to: owner, id: "test", subject: "test", text: "sample" }));
    await q.tick();
    q.advance(59000);
    assert.equal(await q.tick(), false);
    q.advance(1000);
    assert.equal(await q.tick(), true);
    assert.equal(await q.status(), "failed");
    q.advance(60000);
    assert.equal(await q.tick(), false);
    assert.equal(count, 2);
});
