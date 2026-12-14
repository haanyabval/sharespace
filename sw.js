/* ==========================================================================
   SHARE SPACE — Offline Service Worker
   Caches core pages & assets so Read, Breathing Guide, and Web Audio work offline.
   ========================================================================== */

const CACHE_NAME = "sharespace-v6";
const CORE_ASSETS = [
    "./",
    "./index.html",
    "./sky.html",
    "./js/sky.js",
    "./js/letter-mail.js",
    "./css/sky.css",
    "./css/letter-mail.css",
    "./express.html",
    "./read.html",
    "./about.html",
    "./confirmation.html",
    "./manifest.json",
    "./css/style.css",
    "./js/main.js",
    "./assets/sharespace-logo.svg",
    "./assets/sharespace-logo.png",
    "./assets/background.jpg"
];

self.addEventListener("install", (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then((cache) => cache.addAll(CORE_ASSETS))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(
                keys.filter((key) => key.startsWith("sharespace-") && key !== CACHE_NAME).map((key) => caches.delete(key))
            ))
            .then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", (event) => {
    const req = event.request;
    if (req.method !== "GET") return;

    const url = new URL(req.url);
    if (url.origin !== self.location.origin || url.pathname.includes("/api/letters/")) return;

    // Network-first for HTML/CSS/JS so live updates appear immediately,
    // falling back to cache cleanly when offline.
    event.respondWith(
        fetch(req)
            .then((res) => {
                if (res && res.status === 200) {
                    const copy = res.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
                }
                return res;
            })
            .catch(() => caches.match(req).then((cached) => cached || caches.match("./index.html")))
    );
});
