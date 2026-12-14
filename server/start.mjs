import { createServer } from "node:http";
import { BlockList } from "node:net";
import { networkInterfaces, tmpdir } from "node:os";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createLetters } from "./letters.mjs";
import { resendMailer, webhookVerifier } from "./resend.mjs";
import { RequestError } from "./schedule.mjs";

const env = process.env;
const root = fileURLToPath(new URL("../", import.meta.url));
const live = process.argv.includes("--live");
const ownerTest = process.argv.includes("--owner-test");
const hosted = process.argv.includes("--hosted");
if ((live && ownerTest) || (hosted && !live)) throw Error("Select one mail mode. Hosted requires --live.");
const port = Number((hosted && env.PORT) || env.LETTER_PORT || (ownerTest ? 8001 : 8000));
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error("Invalid port.");
const lan = process.argv.find(arg => arg.startsWith("--wifi="))?.slice(7);
const hosts = [hosted ? "0.0.0.0" : "127.0.0.1"];
const localNetwork = new BlockList();
let send, file, key, owner, verifyHook;

if (live || ownerTest) {
    if (lan) throw Error("Wi-Fi preview is for simulated mail only.");
    if (!/^re_\S+$/.test(env.RESEND_API_KEY || "")) throw Error("Set RESEND_API_KEY to a Resend sending key.");
    if (!/^[a-f0-9]{64}$/i.test(env.LETTER_KEY || "")) throw Error("Set LETTER_KEY to 32 random bytes in hex.");
    if (ownerTest) {
        owner = env.RESEND_TEST_TO?.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(owner || "")) throw Error("Set RESEND_TEST_TO to your Resend account email.");
        file = join(root, ".letters-data", "owner.sqlite");
    } else {
        if (!env.LETTER_DB || !env.LETTER_ORIGIN?.startsWith("https://") ||
            new URL(env.LETTER_ORIGIN).origin !== env.LETTER_ORIGIN) {
            throw Error("Live mail requires LETTER_DB and a canonical HTTPS LETTER_ORIGIN.");
        }
        if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(env.LETTER_FROM || "") || /@resend\.dev$/i.test(env.LETTER_FROM)) {
            throw Error("Set LETTER_FROM to a plain address on your verified sending domain.");
        }
        file = resolve(env.LETTER_DB);
        if (env.RESEND_WEBHOOK_SECRET) verifyHook = webhookVerifier(env.RESEND_WEBHOOK_SECRET);
        else console.warn("No Resend webhook configured. Receipts stop at provider acceptance.");
    }
    key = Buffer.from(env.LETTER_KEY, "hex");
    const address = ownerTest ? "onboarding@resend.dev" : env.LETTER_FROM;
    send = resendMailer({ apiKey: env.RESEND_API_KEY, from: "Share Space <" + address + ">", owner });
} else {
    if (lan) {
        const iface = Object.values(networkInterfaces()).flat().find(net => net.address === lan && !net.internal);
        if (!iface || !/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(lan)) {
            throw Error("Choose a private IPv4 address assigned to this computer.");
        }
        localNetwork.addSubnet(lan, Number(iface.cidr.split("/")[1]));
        hosts.push(lan);
    }
    const dir = join(tmpdir(), "sharespace-preview");
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    file = join(dir, "demo.sqlite");
    const keyFile = join(dir, "demo.key");
    if (!existsSync(keyFile)) writeFileSync(keyFile, randomBytes(32), { flag: "wx", mode: 0o600 });
    key = readFileSync(keyFile);
}

if (process.argv.includes("--check")) {
    console.log("Local configuration valid. No API request made or credential verified.");
    process.exit(0);
}
if (ownerTest) mkdirSync(join(root, ".letters-data"), { recursive: true, mode: 0o700 });
const letters = createLetters({ file, key, send, owner });
const types = { html: "text/html", js: "text/javascript", css: "text/css", json: "application/json",
    svg: "image/svg+xml", jpg: "image/jpeg", png: "image/png" };

async function readInput(req, verify) {
    if (req.method !== "POST" || req.headers["content-type"]?.split(";")[0] !== "application/json") {
        throw new RequestError("Expected a JSON POST.", 405);
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
        size += chunk.length;
        if (size > (verify ? 262144 : 32768)) throw new RequestError("Request is too large.", 413);
        chunks.push(chunk);
    }
    const raw = Buffer.concat(chunks);
    if (verify) verify(req.headers, raw);
    try {
        const body = JSON.parse(raw);
        if (body && typeof body === "object" && !Array.isArray(body)) return body;
    } catch { /* report invalid requests without logging content */ }
    throw new RequestError("Invalid request.");
}

async function serve(req, res) {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    const path = req.url.split("?")[0];
    try {
        const { localAddress, remoteAddress } = req.socket;
        if (!hosted && localAddress !== "127.0.0.1" && !localNetwork.check(remoteAddress)) {
            throw new RequestError("Local network only.", 403);
        }
        if (path === "/healthz" && req.method === "GET") {
            res.writeHead(200, { "Content-Type": "text/plain" });
            return res.end("ok");
        }
        const origin = live ? env.LETTER_ORIGIN : "http://" + req.headers.host;
        if (live ? req.headers.host !== new URL(origin).host :
            ![localAddress + ":" + port, ...(localAddress === "127.0.0.1" ? ["localhost:" + port] : [])].includes(req.headers.host)) {
            throw new RequestError("Unexpected host.", 403);
        }
        if (path === "/api/resend/webhook" && verifyHook) {
            letters.recordDelivery(await readInput(req, verifyHook));
            res.writeHead(204);
            return res.end();
        }
        if (path.startsWith("/api/letters/")) {
            if (req.headers.origin !== origin) throw new RequestError("Use the same site.", 403);
            const input = await readInput(req);
            const result = await letters.handle(path.slice("/api/letters/".length), input, remoteAddress);
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify(result));
            return;
        }
        const name = path === "/" ? "index.html" : path.slice(1);
        if (!["GET", "HEAD"].includes(req.method) ||
            !/^(?:[\w-]+\.html|sw\.js|manifest\.json|js\/[\w-]+\.js|css\/[\w-]+\.css|assets\/[\w-]+\.(?:jpg|png|svg))$/.test(name)) {
            throw new RequestError("Not found.", 404);
        }
        const data = await readFile(join(root, name));
        res.writeHead(200, { "Content-Type": types[name.split(".").pop()] });
        res.end(data);
    } catch (error) {
        const status = error instanceof RequestError ? error.status : error.code === "ENOENT" ? 404 : 500;
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: error instanceof RequestError ? error.message : "Request failed. Try again." }));
    }
}

for (const host of hosts) {
    createServer(serve).listen(port, host, () => {
        const mode = live ? "live mail" : ownerTest ? "real mail to account owner only" : "simulated mail only";
        console.log("Share Space", mode, live ? env.LETTER_ORIGIN : "http://" + host + ":" + port);
    });
}
async function processQueue() {
    try { await letters.tick(); }
    catch { console.error("Letter queue check failed. Will retry."); }
    setTimeout(processQueue, 1000);
}
processQueue();
