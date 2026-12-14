// Optional Wi-Fi front end for an existing loopback owner test. No mail keys or queue worker here.
import { createServer } from "node:http";
import { BlockList } from "node:net";
import { networkInterfaces } from "node:os";
import { createPhoneGate } from "./phone.mjs";
import { RequestError } from "./schedule.mjs";

const address = process.argv[2];
const iface = Object.values(networkInterfaces()).flat().find(i =>
    i.family === "IPv4" && !i.internal && i.address === address);
if (!iface || !/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address)) {
    throw Error("Choose this computer’s private Wi-Fi IPv4 address.");
}
const network = new BlockList();
network.addSubnet(address, Number(iface.cidr.split("/")[1]));
const host = address + ":8001";
const origin = "http://" + host;
const desktop = "http://127.0.0.1:8001";
const phone = createPhoneGate();

function localPost(path, body) {
    return fetch(desktop + path, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(21000),
        headers: { Origin: desktop, "Content-Type": "application/json" }, body
    });
}

const mode = await (await localPost("/api/letters/options", "{}")).json();
if (mode.ownerTest !== true || mode.demo !== false) {
    throw Error("Start the desktop owner test on port 8001 first.");
}

createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "same-origin");
    try {
        if (!network.check(req.socket.remoteAddress) || req.headers.host !== host) {
            throw new RequestError("Local Wi-Fi only.", 403);
        }
        const path = req.url.split("?")[0];
        if (!await phone.allow(req, res, origin, path)) return;
        let upstream;
        if (req.method === "POST" && /^\/api\/letters\/(options|times|code|schedule|cancel|status)$/.test(path)) {
            if (req.headers.origin !== origin || req.headers["content-type"]?.split(";")[0] !== "application/json") {
                throw new RequestError("Unexpected request.", 403);
            }
            const parts = [];
            let size = 0;
            for await (const chunk of req) {
                size += chunk.length;
                if (size > 32768) throw new RequestError("Request too large.", 413);
                parts.push(chunk);
            }
            upstream = await localPost(path, Buffer.concat(parts));
        } else if (req.method === "GET" &&
            /^\/(?:[\w-]+\.html|manifest\.json|js\/[\w-]+\.js|css\/[\w-]+\.css|assets\/[\w-]+\.(?:jpg|png|svg))?$/.test(path)) {
            upstream = await fetch(desktop + path, { redirect: "error", signal: AbortSignal.timeout(10000) });
        } else {
            throw new RequestError("Not found.", 404);
        }
        const data = Buffer.from(await upstream.arrayBuffer());
        res.writeHead(upstream.status, { "Content-Type": upstream.headers.get("content-type") || "application/octet-stream" });
        res.end(data);
    } catch (error) {
        const known = error instanceof RequestError;
        res.writeHead(known ? error.status : 502, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: known ? error.message : "Desktop preview unavailable." }));
    }
}).listen(8001, address, () => {
    console.log("Phone preview", origin + "/express.html#letters");
    console.log("Pairing code", phone.pin);
});
