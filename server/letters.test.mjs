import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, unlinkSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { resolveTime } from "./schedule.mjs";
import { createLetters } from "./letters.mjs";
import { resendMailer } from "./resend.mjs";

const start = Date.parse("2030-01-01T00:00Z");
const letter = {
    email: "reader@example.com", date: "2030-02-01", time: "09:00", zone: "Asia/Manila",
    due: Date.parse("2030-02-01T01:00Z"), text: "A message for my future self."
};

test("IANA calendar conversion covers midnight, leap day, fractional offsets, gaps and repeats", () => {
    function times(date, time, zone) {
        return resolveTime({ date, time, zone }).map(n => new Date(n).toISOString().slice(0, 16));
    }
    assert.deepEqual(times("2028-02-29", "00:05", "Asia/Manila"), ["2028-02-28T16:05"]);
    assert.deepEqual(times("2030-01-03", "10:00", "Asia/Kathmandu"), ["2030-01-03T04:15"]);
    assert.deepEqual(times("2030-01-01", "00:00", "Pacific/Kiritimati"), ["2029-12-31T10:00"]);
    assert.deepEqual(times("2026-11-01", "01:30", "America/New_York"), ["2026-11-01T05:30", "2026-11-01T06:30"]);
    assert.deepEqual(times("2026-04-05", "01:45", "Australia/Lord_Howe"), ["2026-04-04T14:45", "2026-04-04T15:15"]);
    assert.throws(() => times("2026-03-08", "02:30", "America/New_York"), /skipped/);
    assert.throws(() => times("2027-02-29", "09:00", "UTC"), /calendar/);
    assert.throws(() => times("2027-01-01", "09:00", "Wrong/Zone"), /recognized/);
});

function fixture(t, options = {}) {
    let stamp = start;
    const server = createLetters({ key: randomBytes(32), file: ":memory:", now: () => stamp, ...options });
    t.after(() => server.close());
    const call = (action, data = {}) => server.handle(action, data, "127.0.0.1");
    async function verified() {
        const { challenge, testCode } = await call("code", { email: letter.email });
        return { ...letter, challenge, code: testCode };
    }
    return { call, tick: server.tick, at(value) { stamp = value; }, verified };
}

test("one code authorizes only one letter to the verified address, at the confirmed instant", async t => {
    const { call, verified, tick, at } = fixture(t);
    const data = await verified();
    await assert.rejects(call("code", data), /minute/);
    await assert.rejects(call("schedule", { ...data, email: "another@example.com" }), /match/);
    await assert.rejects(call("schedule", { ...data, due: letter.due + 1 }), /future/);
    await assert.rejects(call("schedule", { ...data, date: "2029-12-31", due: letter.due - 32*86400000 }), /future/);
    const receipt = await call("schedule", data);
    await assert.rejects(call("schedule", data), /used/);
    at(data.due - 1);
    assert.equal(await tick(), false);
    assert.equal((await call("status", receipt)).preview, undefined);
    at(data.due);
    assert(await tick());
    assert.equal((await call("status", receipt)).preview, letter.text);
    assert.equal(await tick(), false);
    at(data.due + 86400000);
    await tick();
    await assert.rejects(call("status", receipt), /no longer/);
});

test("expired, superseded and repeatedly incorrect codes cannot schedule", async t => {
    const { call, verified, at } = fixture(t);
    const original = await verified();
    at(start + 60000);
    const next = await verified();
    await assert.rejects(call("schedule", original), /expired/);
    for (let i = 0; i < 5; i++) {
        await assert.rejects(call("schedule", { ...next, code: next.code === "111111" ? "222222" : "111111" }), /match/);
    }
    await assert.rejects(call("schedule", next), /expired/);
    at(start + 120000);
    const last = await verified();
    at(start + 720000);
    await assert.rejects(call("schedule", last), /expired/);
});

test("cancellation deletes the queued payload before dispatch", async t => {
    const { call, verified, at, tick } = fixture(t);
    const receipt = await call("schedule", await verified());
    assert.equal((await call("cancel", receipt)).state, "cancelled");
    at(letter.due);
    assert.equal(await tick(), false);
});

test("live transport with mocked Resend persists encrypted letters, survives restarts and retries once", async t => {
    const dir = mkdtempSync(join(tmpdir(), "share-test-"));
    const key = randomBytes(32), file = join(dir, "letters.sqlite");
    const messages = [];
    const send = resendMailer({ apiKey: "mock", from: "sender@example.com", request: async (url, options) => {
        assert.equal(url, "https://api.resend.com/emails");
        messages.push({ ...JSON.parse(options.body), key: options.headers["Idempotency-Key"] });
        return Response.json({ id: "mock" }, { status: messages.length === 2 ? 503 : 200 });
    } });
    const first = createLetters({ file, key, send, now: () => start });
    const proof = await first.handle("code", letter, "127.0.0.1");
    assert.equal(proof.testCode, undefined);
    assert(!messages[0].text.includes(letter.text));
    const code = messages[0].text.match(/\d{6}/)[0];
    const receipt = await first.handle("schedule", { ...letter, ...proof, code });
    first.close();
    for (const part of [letter.email, letter.text]) assert(!readFileSync(file).includes(part));
    assert.throws(() => createLetters({ file, key }), /Wrong/);
    const { tick, at, call } = fixture(t, { file, key, send });
    // Windows requires the SQLite handle to close before its file is removed.
    t.after(() => { unlinkSync(file); rmdirSync(dir); });
    at(letter.due);
    await tick();
    assert.equal(await tick(), false);
    at(letter.due + 10000);
    await tick();
    assert.equal(messages.length, 3);
    assert.deepEqual(messages[1], messages[2]);
    assert.equal(messages[2].text, letter.text);
    assert.deepEqual(messages[2].to, [letter.email]);
    const status = await call("status", receipt);
    assert.equal(status.state, "accepted");
    assert.equal(status.preview, undefined);
    assert.equal(await tick(), false);
});
