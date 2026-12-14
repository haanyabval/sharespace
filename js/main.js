/* ==========================================================================
   SHARE SPACE — Persistent Shell, Soft Navigation & Interactive UI
   ========================================================================== */

(function () {
    "use strict";

    // ---- Google Form settings (preserved) ----
    const FORM_ID = "1FAIpQLScw_HobVqnDGxDxt295igiwnSaSaPf4nS-jdohChz7xPDLIJw";
    const FORM_URL = `https://docs.google.com/forms/d/e/${FORM_ID}/formResponse`;
    const ENTRY = {
        name: "entry.1447296113",
        feeling: "entry.1169652296",
        story: "entry.751107227"
    };
    const LIMITS = { name: 50, feeling: 100, story: 2000 };

    // Optional: deploy workers/express-proxy.js to Cloudflare Workers and paste
    // its URL here to hide Google Forms IDs off the client with real JSON responses.
    const PROXY_URL = "";

    // ---- Page lifecycle cleanup registry ----
    let pageCleanups = [];
    function registerCleanup(fn) {
        if (typeof fn === "function") pageCleanups.push(fn);
    }
    function cleanupPage() {
        while (pageCleanups.length) {
            const fn = pageCleanups.pop();
            try {
                fn();
            } catch {
                // Ignore cleanup errors
            }
        }
        document.body.style.overflow = "";
    }

    // ---- Toast helper (persistent across pages) ----
    let toastTimer = null;
    function showToast(message) {
        let toast = document.getElementById("toast");
        if (!toast) {
            toast = document.createElement("div");
            toast.id = "toast";
            toast.className = "toast";
            toast.setAttribute("role", "status");
            toast.setAttribute("aria-live", "polite");
            document.body.appendChild(toast);
        }
        toast.textContent = message;
        toast.classList.add("is-visible");
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            toast.classList.remove("is-visible");
        }, 2600);
    }

    // ---- Persistent hidden iframe for Google Forms ----
    const IFRAME_NAME = "hidden_iframe";
    let persistentIframe = document.querySelector(`iframe[name="${IFRAME_NAME}"]`);
    if (!persistentIframe) {
        persistentIframe = document.createElement("iframe");
        persistentIframe.name = IFRAME_NAME;
        persistentIframe.style.display = "none";
        persistentIframe.setAttribute("aria-hidden", "true");
        document.body.appendChild(persistentIframe);
    }

    // ======================================================================
    // PERSISTENT SHELL: HEADER, MOBILE NAV, DARK MODE & WEB AUDIO
    // ======================================================================
    const header = document.querySelector(".site-header");
    function syncHeaderScroll() {
        if (header) header.classList.toggle("is-scrolled", window.scrollY > 24);
    }
    if (header) {
        syncHeaderScroll();
        window.addEventListener("scroll", syncHeaderScroll, { passive: true });
    }

    const navToggle = document.querySelector(".nav-toggle");
    const navLinks = document.getElementById("primaryNav");
    function setMenuOpen(open) {
        if (!navToggle || !navLinks) return;
        navToggle.setAttribute("aria-expanded", String(open));
        navLinks.classList.toggle("is-open", open);
    }
    if (navToggle && navLinks) {
        navToggle.addEventListener("click", () => {
            const isOpen = navToggle.getAttribute("aria-expanded") === "true";
            setMenuOpen(!isOpen);
        });

        navLinks.querySelectorAll("a").forEach((link) => {
            link.addEventListener("click", () => setMenuOpen(false));
        });

        document.addEventListener("keydown", (event) => {
            if (event.key === "Escape") setMenuOpen(false);
        });
    }

    function syncActiveNav(urlLike) {
        if (!navLinks) return;
        let pathname = window.location.pathname;
        try {
            pathname = new URL(urlLike, window.location.href).pathname;
        } catch {
            // Keep current pathname
        }
        const currentFile = pathname.split("/").pop() || "index.html";
        navLinks.querySelectorAll("a").forEach((link) => {
            const hrefFile = (link.getAttribute("href") || "").split("#")[0].split("/").pop() || "index.html";
            if (hrefFile === currentFile) {
                link.setAttribute("aria-current", "page");
            } else {
                link.removeAttribute("aria-current");
            }
        });
    }

    // ---- Warm Dark / Light Mode Toggle ----
    const themeToggle = document.getElementById("themeToggle");
    if (themeToggle) {
        const THEME_KEY = "sharespace_theme";

        function syncThemeButton() {
            const isDark = document.documentElement.getAttribute("data-theme") === "dark";
            themeToggle.setAttribute("aria-pressed", String(isDark));
            themeToggle.setAttribute("aria-label", isDark ? "Switch to light mode" : "Switch to dark mode");
            themeToggle.title = isDark ? "Switch to Light Mode" : "Switch to Warm Dark Mode";
        }

        syncThemeButton();

        themeToggle.addEventListener("click", () => {
            const isDark = document.documentElement.getAttribute("data-theme") === "dark";
            const nextTheme = isDark ? "light" : "dark";
            if (nextTheme === "dark") {
                document.documentElement.setAttribute("data-theme", "dark");
            } else {
                document.documentElement.removeAttribute("data-theme");
            }
            try {
                localStorage.setItem(THEME_KEY, nextTheme);
            } catch {
                // Ignore storage errors
            }
            syncThemeButton();
            showToast(nextTheme === "dark" ? "Warm dark mode enabled." : "Light mode enabled.");
        });
    }

    // ---- Built-In Web Audio API Ambient Soundscape (Persistent across pages) ----
    const audioToggle = document.getElementById("audioToggle");
    if (audioToggle) {
        const MODE_KEY = "sharespace_audio_mode";
        const VOL_KEY = "sharespace_audio_vol";

        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        let ctx = null;
        let masterGain = null;
        let padGain = null;
        let rainGain = null;
        let padOscs = [];
        let chordTimer = null;
        let chimeTimer = null;
        let isPlaying = false;

        let currentMode = "mix";
        let currentVolume = 0.45;
        try {
            const savedMode = localStorage.getItem(MODE_KEY);
            if (savedMode && ["mix", "pad", "rain"].includes(savedMode)) currentMode = savedMode;
            const savedVol = parseFloat(localStorage.getItem(VOL_KEY));
            if (!Number.isNaN(savedVol) && savedVol >= 0 && savedVol <= 1) currentVolume = savedVol;
        } catch {
            // Ignore storage errors
        }

        const CHORDS = [
            [146.83, 220.0, 277.18, 329.63],
            [123.47, 185.0, 220.0, 277.18],
            [98.0, 196.0, 246.94, 293.66],
            [110.0, 164.81, 220.0, 293.66]
        ];
        const CHIME_NOTES = [587.33, 659.25, 739.99, 880.0, 1174.66];
        let chordIndex = 0;

        const dock = document.createElement("aside");
        dock.className = "audio-dock";
        dock.id = "audioDock";
        dock.setAttribute("aria-label", "Ambient soundscape controls");
        dock.innerHTML = `
            <div class="audio-dock-head">
                <span class="audio-dock-title">Ambient Soundscape</span>
                <button type="button" class="audio-dock-close" id="audioDockClose" aria-label="Hide sound controls">&times;</button>
            </div>
            <div class="audio-modes" role="group" aria-label="Choose sound mood">
                <button type="button" class="audio-mode-btn" data-sound-mode="mix">Night Mix</button>
                <button type="button" class="audio-mode-btn" data-sound-mode="pad">Starlight</button>
                <button type="button" class="audio-mode-btn" data-sound-mode="rain">Warm Rain</button>
            </div>
            <div class="audio-dock-row">
                <button type="button" class="audio-play-btn" id="audioPlayBtn">Play</button>
                <label for="audioVolume" class="sr-only">Volume</label>
                <input type="range" id="audioVolume" class="audio-volume" min="0" max="1" step="0.02" value="${currentVolume}">
            </div>
            <p class="audio-dock-note">Built-in calm Web Audio — plays continuously across pages.</p>
        `;
        document.body.appendChild(dock);

        const dockClose = dock.querySelector("#audioDockClose");
        const playBtn = dock.querySelector("#audioPlayBtn");
        const volumeSlider = dock.querySelector("#audioVolume");
        const modeButtons = Array.from(dock.querySelectorAll("[data-sound-mode]"));

        function syncAudioUI() {
            audioToggle.classList.toggle("is-playing", isPlaying);
            audioToggle.setAttribute("aria-pressed", String(isPlaying));
            if (playBtn) playBtn.textContent = isPlaying ? "Pause" : "Play";
            modeButtons.forEach((btn) => {
                btn.classList.toggle("is-active", btn.dataset.soundMode === currentMode);
            });
        }

        function applyModeMix() {
            if (!ctx || !padGain || !rainGain) return;
            const now = ctx.currentTime;
            const padTarget = currentMode === "rain" ? 0.0001 : currentMode === "pad" ? 0.22 : 0.17;
            const rainTarget = currentMode === "pad" ? 0.0001 : currentMode === "rain" ? 0.24 : 0.13;
            padGain.gain.setTargetAtTime(padTarget, now, 0.5);
            rainGain.gain.setTargetAtTime(rainTarget, now, 0.5);
        }

        function triggerChime() {
            if (!ctx || !isPlaying || currentMode === "rain" || document.hidden) return;
            const now = ctx.currentTime;
            const freq = CHIME_NOTES[Math.floor(Math.random() * CHIME_NOTES.length)];
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "sine";
            osc.frequency.setValueAtTime(freq, now);

            gain.gain.setValueAtTime(0.0001, now);
            gain.gain.exponentialRampToValueAtTime(0.032, now + 0.45);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 4.2);

            osc.connect(gain);
            gain.connect(masterGain);
            osc.start(now);
            osc.stop(now + 4.4);
        }

        function initAudioGraph() {
            if (ctx) return true;
            if (!AudioCtx) {
                showToast("Web Audio is not supported in this browser.");
                return false;
            }

            ctx = new AudioCtx();
            masterGain = ctx.createGain();
            masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
            masterGain.connect(ctx.destination);

            padGain = ctx.createGain();
            padGain.gain.setValueAtTime(0.0001, ctx.currentTime);

            const padFilter = ctx.createBiquadFilter();
            padFilter.type = "lowpass";
            padFilter.frequency.setValueAtTime(620, ctx.currentTime);
            padFilter.Q.setValueAtTime(0.7, ctx.currentTime);

            const lfo = ctx.createOscillator();
            const lfoGain = ctx.createGain();
            lfo.type = "sine";
            lfo.frequency.setValueAtTime(0.065, ctx.currentTime);
            lfoGain.gain.setValueAtTime(160, ctx.currentTime);
            lfo.connect(lfoGain);
            lfoGain.connect(padFilter.frequency);
            lfo.start();

            padFilter.connect(padGain);
            padGain.connect(masterGain);

            padOscs = CHORDS[0].map((freq, idx) => {
                const osc = ctx.createOscillator();
                const voiceGain = ctx.createGain();
                osc.type = idx % 2 === 0 ? "sine" : "triangle";
                osc.frequency.setValueAtTime(freq, ctx.currentTime);
                osc.detune.setValueAtTime(idx % 2 === 0 ? -4 : 4, ctx.currentTime);
                voiceGain.gain.setValueAtTime(idx === 0 ? 0.3 : 0.2, ctx.currentTime);
                osc.connect(voiceGain);
                voiceGain.connect(padFilter);
                osc.start();
                return osc;
            });

            rainGain = ctx.createGain();
            rainGain.gain.setValueAtTime(0.0001, ctx.currentTime);

            const sampleRate = ctx.sampleRate;
            const bufferLen = sampleRate * 4;
            const noiseBuffer = ctx.createBuffer(1, bufferLen, sampleRate);
            const data = noiseBuffer.getChannelData(0);
            let lastOut = 0;
            for (let i = 0; i < bufferLen; i += 1) {
                const white = Math.random() * 2 - 1;
                data[i] = (lastOut + 0.02 * white) / 1.02;
                lastOut = data[i];
                data[i] *= 3.2;
            }

            const noiseSource = ctx.createBufferSource();
            noiseSource.buffer = noiseBuffer;
            noiseSource.loop = true;

            const rainHighpass = ctx.createBiquadFilter();
            rainHighpass.type = "highpass";
            rainHighpass.frequency.setValueAtTime(95, ctx.currentTime);

            const rainLowpass = ctx.createBiquadFilter();
            rainLowpass.type = "lowpass";
            rainLowpass.frequency.setValueAtTime(520, ctx.currentTime);

            noiseSource.connect(rainHighpass);
            rainHighpass.connect(rainLowpass);
            rainLowpass.connect(rainGain);
            rainGain.connect(masterGain);
            noiseSource.start();

            return true;
        }

        async function startAudio() {
            if (!initAudioGraph()) return;
            if (ctx.state === "suspended") {
                await ctx.resume();
            }

            isPlaying = true;
            const now = ctx.currentTime;
            applyModeMix();
            masterGain.gain.setTargetAtTime(Math.max(0.001, currentVolume), now, 0.45);

            clearInterval(chordTimer);
            chordTimer = setInterval(() => {
                if (!ctx || !isPlaying) return;
                chordIndex = (chordIndex + 1) % CHORDS.length;
                const t = ctx.currentTime;
                CHORDS[chordIndex].forEach((freq, i) => {
                    if (padOscs[i]) {
                        padOscs[i].frequency.setTargetAtTime(freq, t, 1.4);
                    }
                });
            }, 8500);

            clearInterval(chimeTimer);
            chimeTimer = setInterval(triggerChime, 9500);
            syncAudioUI();
        }

        function pauseAudio() {
            isPlaying = false;
            clearInterval(chordTimer);
            clearInterval(chimeTimer);
            if (ctx && masterGain) {
                const now = ctx.currentTime;
                masterGain.gain.setTargetAtTime(0.0001, now, 0.18);
                setTimeout(() => {
                    if (!isPlaying && ctx && ctx.state === "running") {
                        ctx.suspend().catch(() => {});
                    }
                }, 450);
            }
            syncAudioUI();
        }

        syncAudioUI();

        audioToggle.addEventListener("click", () => {
            const isOpen = dock.classList.contains("is-open");
            if (!isOpen) {
                dock.classList.add("is-open");
                if (!isPlaying) startAudio();
            } else {
                dock.classList.remove("is-open");
            }
        });

        if (dockClose) {
            dockClose.addEventListener("click", () => dock.classList.remove("is-open"));
        }

        if (playBtn) {
            playBtn.addEventListener("click", () => {
                if (isPlaying) pauseAudio();
                else startAudio();
            });
        }

        modeButtons.forEach((btn) => {
            btn.addEventListener("click", () => {
                const mode = btn.dataset.soundMode;
                if (!mode) return;
                currentMode = mode;
                try {
                    localStorage.setItem(MODE_KEY, mode);
                } catch {
                    // Ignore storage errors
                }
                if (isPlaying) applyModeMix();
                else startAudio();
                syncAudioUI();
            });
        });

        if (volumeSlider) {
            volumeSlider.addEventListener("input", () => {
                currentVolume = parseFloat(volumeSlider.value);
                try {
                    localStorage.setItem(VOL_KEY, String(currentVolume));
                } catch {
                    // Ignore storage errors
                }
                if (ctx && masterGain && isPlaying) {
                    masterGain.gain.setTargetAtTime(Math.max(0.0001, currentVolume), ctx.currentTime, 0.08);
                }
            });
        }
    }

    // ======================================================================
    // SOFT NAVIGATION ROUTER (KEEPS WEB AUDIO PLAYING ACROSS ALL PAGES)
    // ======================================================================
    // ---- Accessible route announcer for soft navigation ----
    let routeAnnouncer = document.getElementById("routeAnnouncer");
    if (!routeAnnouncer) {
        routeAnnouncer = document.createElement("div");
        routeAnnouncer.id = "routeAnnouncer";
        routeAnnouncer.className = "sr-only";
        routeAnnouncer.setAttribute("aria-live", "polite");
        routeAnnouncer.setAttribute("aria-atomic", "true");
        document.body.appendChild(routeAnnouncer);
    }

    let activeNavController = null;
    // During popstate, location already describes the destination.
    let renderedUrl = new URL(location.href);

    async function navigateTo(targetUrl, { pushHistory = true, articleId } = {}) {
        const resolved = new URL(targetUrl, window.location.href);

        // If same page and only a hash anchor, scroll directly
        if (resolved.pathname === renderedUrl.pathname && resolved.search === renderedUrl.search) {
            if (resolved.hash) {
                const targetEl = document.getElementById(resolved.hash.slice(1));
                if (targetEl) targetEl.scrollIntoView({ behavior: "smooth" });
            } else {
                window.scrollTo({ top: 0, behavior: "smooth" });
            }
            return;
        }

        const currentMain = document.querySelector("main");
        if (!currentMain || window.location.protocol === "file:") {
            window.location.href = resolved.href;
            return;
        }

        if (activeNavController) activeNavController.abort();
        activeNavController = new AbortController();
        currentMain.classList.add("is-transitioning");
        setMenuOpen(false);

        try {
            const response = await fetch(resolved.href, {
                signal: activeNavController.signal,
                headers: { "X-Requested-With": "ShareSpaceSoftNav" }
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);

            const html = await response.text();
            const parsed = new DOMParser().parseFromString(html, "text/html");
            const nextMain = parsed.querySelector("main");
            if (!nextMain) throw new Error("Missing <main> in target page");

            cleanupPage();

            document.title = parsed.title || document.title;
            document.body.className = parsed.body.className || "";
            currentMain.innerHTML = nextMain.innerHTML;
            currentMain.classList.remove("is-transitioning");

            if (pushHistory) {
                history.pushState({ url: resolved.href }, "", resolved.href);
            }

            syncActiveNav(resolved.href);
            syncHeaderScroll();
            renderedUrl = resolved;
            initPage(articleId);

            if (routeAnnouncer) {
                routeAnnouncer.textContent = `Navigated to ${document.title}`;
            }

            if (resolved.hash) {
                const anchor = document.getElementById(resolved.hash.slice(1));
                if (anchor) {
                    anchor.scrollIntoView({ behavior: "smooth" });
                } else {
                    window.scrollTo({ top: 0, behavior: "instant" });
                }
            } else {
                window.scrollTo({ top: 0, behavior: "instant" });
                currentMain.focus({ preventScroll: true });
            }
        } catch (err) {
            if (err && err.name === "AbortError") return;
            currentMain.classList.remove("is-transitioning");
            window.location.href = resolved.href;
        }
    }

    // Intercept internal HTML link clicks for seamless audio-safe navigation
    document.addEventListener("click", (event) => {
        if (event.defaultPrevented || event.button !== 0) return;
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

        const link = event.target.closest("a[href]");
        if (!link) return;
        if (link.target && link.target !== "_self") return;
        if (link.hasAttribute("download")) return;

        const rawHref = link.getAttribute("href");
        if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("mailto:") || rawHref.startsWith("tel:")) {
            return;
        }

        let target;
        try {
            target = new URL(link.href, window.location.href);
        } catch {
            return;
        }

        if (target.origin !== window.location.origin) return;
        event.preventDefault();
        navigateTo(target.href, { pushHistory: true });
    });

    window.addEventListener("popstate", () => {
        navigateTo(window.location.href, { pushHistory: false });
    });

    // ======================================================================
    // ARTICLE LIBRARY (READ PAGE)
    // ======================================================================
    const ARTICLES = {
        gratitude: {
            category: "Mindfulness",
            readTime: "2 min read",
            title: "The Power of Gratitude",
            paragraphs: [
                "When days feel heavy, your brain naturally scans for what is missing or unfinished. Gratitude is not about pretending hard seasons feel good; it is about giving steady, ordinary moments permission to count alongside the difficult ones.",
                "A warm drink before class, a message from someone who checked in, or simply making it through a draining afternoon are quiet anchors. When you name even one specific thing each evening, you train your attention to notice stability as well as stress.",
                "Try keeping it small and honest. You do not need a dramatic list—just one real detail from today that felt slightly steadier than the rest."
            ],
            takeaway: "Reflection prompt: What is one ordinary moment from today you would like to remember tonight?"
        },
        "understanding-feelings": {
            category: "Emotions",
            readTime: "3 min read",
            title: "Understanding Your Feelings",
            paragraphs: [
                "Many people carry a vague weight all day and simply call it 'stress' or 'being tired.' Underneath that label, there is often something more specific: disappointment, unspoken worry, exhaustion from pleasing others, or simply needing rest.",
                "Putting a clearer word on what you feel acts like turning on a small lamp in a dim room. The feeling may still be there, but it stops feeling shapeless and overwhelming.",
                "Instead of judging an emotion as weak or inconvenient, treat it like a dashboard signal. Ask gently: What is this feeling trying to tell me I need right now?"
            ],
            takeaway: "Reflection prompt: If your current mood had a more exact word than 'fine' or 'stressed,' what would it be?"
        },
        overwhelmed: {
            category: "Emotions",
            readTime: "3 min read",
            title: "Why You Feel So Overwhelmed",
            paragraphs: [
                "Overwhelm rarely comes from one single task. It usually builds when ten unfinished thoughts compete for your attention at the exact same time—deadlines, family expectations, unread messages, and pressure to have everything figured out.",
                "Your mind is much better at solving one step than holding twenty open loops at once. Writing down everything crowding your head moves the weight from memory onto paper where you can actually see its size.",
                "Once it is written out, pick only the smallest next action—something that takes five minutes—and let the rest wait its turn."
            ],
            takeaway: "Reflection prompt: What is one tiny step you can finish today, and what can safely wait until tomorrow?"
        },
        "heartbreak-digital": {
            category: "Healing",
            readTime: "3 min read",
            title: "Healing From Heartbreak and Loneliness in a Digital World",
            paragraphs: [
                "It is a strange kind of ache to feel lonely while holding a screen full of updates, stories, and highlight reels. Constant visibility can make healing after heartbreak feel slower, because reminders are always one scroll away.",
                "Real recovery happens offline in quieter spaces: muting accounts that reopen fresh wounds, stepping away from late-night scrolling, and spending time with people or routines where you do not have to perform.",
                "Missing someone or grieving a chapter that ended does not mean you are moving backward. It simply means something mattered—and healing takes gentler time than an algorithm allows."
            ],
            takeaway: "Reflection prompt: What is one digital habit you could mute or pause this week to protect your peace?"
        },
        "back-to-yourself": {
            category: "Growth",
            readTime: "2 min read",
            title: "Finding Your Way Back to Yourself",
            paragraphs: [
                "During demanding semesters or emotionally draining seasons, it is easy to run on autopilot—answering obligations while slowly drifting away from the hobbies, quiet music, or habits that make you feel like yourself.",
                "Reconnecting does not require reinventing your whole life. It starts with returning to one small thing you enjoy purely because it feels grounding, with no grade or audience attached.",
                "Notice what restores your energy rather than drains it, and protect a small pocket of time for it each week."
            ],
            takeaway: "Reflection prompt: What is one simple activity that used to make you feel grounded before things got busy?"
        },
        "feeling-lost": {
            category: "Growth",
            readTime: "2 min read",
            title: "Why You Feel Lost Sometimes",
            paragraphs: [
                "Feeling uncertain about your direction can be unsettling, especially when everyone around you looks sure of their timeline. Yet uncertainty is often a natural sign of transition—you have outgrown an older version of your goals, and the next one is still forming.",
                "You do not need a five-year blueprint to take a meaningful next step. Curiosity is enough for today: try something, learn what fits, and allow yourself to adjust.",
                "Being in between chapters is not failure; it is where honest direction actually begins."
            ],
            takeaway: "Reflection prompt: What is one question you are curious to explore right now, without forcing a final answer?"
        },
        "overthinking-detox": {
            category: "Mindfulness",
            readTime: "3 min read",
            title: "Overthinking Detox",
            paragraphs: [
                "Overthinking feels like problem-solving, except it loops over the same scenario without producing a new action. Late at night, quiet rooms often turn small worries into loud replays.",
                "A helpful reset is to separate facts from predictions. Ask yourself: What actually happened, what am I assuming will happen, and is there anything I can realistically act on right now?",
                "If nothing can be solved tonight, write the thought down so your brain knows it won't be forgotten—then shift to something physical like stretching, drinking water, or taking four slow breaths."
            ],
            takeaway: "Reflection prompt: Is the thought looping in your head right now something to act on today, or something to set down for tonight?"
        }
    };

    // ======================================================================
    // PAGE-SCOPED INITIALIZER (RUNS ON LOAD & AFTER EVERY SOFT NAVIGATION)
    // ======================================================================
    function initPage(articleId) {
        initRevealAnimations();
        initGalaxyCanvas();
        initAffirmationCarousel();
        initBreathingGuide();
        initExpressForm();
        initReadPage(articleId);
        initFaqAccordion();
        initConfirmationPage();
        shareSky.initPage(registerCleanup, showToast, navigateTo);
    }

    // ---- Scroll Reveal ----
    function initRevealAnimations() {
        const revealEls = document.querySelectorAll(".reveal");
        if (!revealEls.length) return;

        if ("IntersectionObserver" in window) {
            const observer = new IntersectionObserver(
                (entries) => {
                    entries.forEach((entry) => {
                        if (entry.isIntersecting) {
                            entry.target.classList.add("is-visible");
                            observer.unobserve(entry.target);
                        }
                    });
                },
                { threshold: 0.12, rootMargin: "0px 0px -30px 0px" }
            );
            revealEls.forEach((el) => observer.observe(el));
            registerCleanup(() => observer.disconnect());
        } else {
            revealEls.forEach((el) => el.classList.add("is-visible"));
        }
    }

    // ---- Dynamic Brown Galaxy Starfield Canvas ----
    function initGalaxyCanvas() {
        const galaxyContainers = document.querySelectorAll(".hero, .page-banner");
        if (!galaxyContainers.length) return;

        const prefersReducedMotion = window.matchMedia &&
            window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const starColors = ["#FFFFFF", "#F5E5CC", "#E7C8A4", "#D8B084"];

        galaxyContainers.forEach((container) => {
            const isHero = container.classList.contains("hero");
            const canvas = document.createElement("canvas");
            canvas.className = "galaxy-canvas";
            canvas.setAttribute("aria-hidden", "true");
            container.prepend(canvas);

            const ctx = canvas.getContext("2d");
            if (!ctx) return;

            let width = 0;
            let height = 0;
            let stars = [];
            let shootingStar = null;
            let nextShootAt = performance.now() + 4500 + Math.random() * 4500;
            let pointerX = 0;
            let pointerY = 0;
            let smoothX = 0;
            let smoothY = 0;
            let rafId = null;

            function buildStars() {
                const count = isHero ? 80 : 38;
                stars = Array.from({ length: count }, () => ({
                    x: Math.random() * width,
                    y: Math.random() * height,
                    r: Math.random() * 1.55 + 0.45,
                    depth: Math.random() * 0.8 + 0.2,
                    alphaBase: Math.random() * 0.55 + 0.22,
                    twinkleSpeed: Math.random() * 0.0018 + 0.0006,
                    twinklePhase: Math.random() * Math.PI * 2,
                    driftY: -(Math.random() * 0.09 + 0.03),
                    color: starColors[Math.floor(Math.random() * starColors.length)]
                }));
            }

            function resize() {
                const rect = container.getBoundingClientRect();
                width = Math.max(1, rect.width);
                height = Math.max(1, rect.height);
                const dpr = Math.min(window.devicePixelRatio || 1, 2);
                canvas.width = Math.round(width * dpr);
                canvas.height = Math.round(height * dpr);
                ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
                buildStars();
                if (prefersReducedMotion) drawFrame(0, false);
            }

            function spawnShootingStar() {
                shootingStar = {
                    x: Math.random() * width * 0.65 + width * 0.1,
                    y: Math.random() * height * 0.35 + 20,
                    vx: 4.8 + Math.random() * 2.5,
                    vy: 2.0 + Math.random() * 1.4,
                    length: 75 + Math.random() * 45,
                    life: 0,
                    maxLife: 48
                };
            }

            function drawFrame(now, animate) {
                ctx.clearRect(0, 0, width, height);
                smoothX += (pointerX - smoothX) * 0.04;
                smoothY += (pointerY - smoothY) * 0.04;

                for (let i = 0; i < stars.length; i += 1) {
                    const s = stars[i];
                    if (animate) {
                        s.y += s.driftY * s.depth;
                        if (s.y < -4) {
                            s.y = height + 4;
                            s.x = Math.random() * width;
                        }
                    }

                    const twinkle = animate
                        ? 0.55 + 0.45 * Math.sin(now * s.twinkleSpeed + s.twinklePhase)
                        : 0.85;
                    const px = s.x + smoothX * s.depth * 14;
                    const py = s.y + smoothY * s.depth * 10;

                    ctx.globalAlpha = s.alphaBase * twinkle;
                    ctx.fillStyle = s.color;
                    ctx.beginPath();
                    ctx.arc(px, py, s.r, 0, Math.PI * 2);
                    ctx.fill();
                }

                if (animate && isHero) {
                    if (!shootingStar && now >= nextShootAt) {
                        spawnShootingStar();
                        nextShootAt = now + 6500 + Math.random() * 6500;
                    }
                    if (shootingStar) {
                        shootingStar.x += shootingStar.vx;
                        shootingStar.y += shootingStar.vy;
                        shootingStar.life += 1;
                        const progress = shootingStar.life / shootingStar.maxLife;
                        const opacity = Math.sin(progress * Math.PI) * 0.7;

                        const tailX = shootingStar.x - shootingStar.vx * (shootingStar.length / 6);
                        const tailY = shootingStar.y - shootingStar.vy * (shootingStar.length / 6);
                        const grad = ctx.createLinearGradient(shootingStar.x, shootingStar.y, tailX, tailY);
                        grad.addColorStop(0, `rgba(245, 229, 204, ${opacity.toFixed(3)})`);
                        grad.addColorStop(1, "rgba(245, 229, 204, 0)");

                        ctx.globalAlpha = 1;
                        ctx.strokeStyle = grad;
                        ctx.lineWidth = 1.6;
                        ctx.lineCap = "round";
                        ctx.beginPath();
                        ctx.moveTo(shootingStar.x, shootingStar.y);
                        ctx.lineTo(tailX, tailY);
                        ctx.stroke();

                        if (shootingStar.life >= shootingStar.maxLife) {
                            shootingStar = null;
                        }
                    }
                }

                ctx.globalAlpha = 1;
            }

            function loop(now) {
                if (!document.hidden) drawFrame(now, true);
                rafId = requestAnimationFrame(loop);
            }

            if (!prefersReducedMotion) {
                container.addEventListener("pointermove", (e) => {
                    const rect = container.getBoundingClientRect();
                    pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * -1;
                    pointerY = ((e.clientY - rect.top) / rect.height - 0.5) * -1;
                }, { passive: true });

                container.addEventListener("pointerleave", () => {
                    pointerX = 0;
                    pointerY = 0;
                });
            }

            resize();
            window.addEventListener("resize", resize, { passive: true });
            if (!prefersReducedMotion) {
                rafId = requestAnimationFrame(loop);
            }

            registerCleanup(() => {
                if (rafId) cancelAnimationFrame(rafId);
                window.removeEventListener("resize", resize);
            });
        });
    }

    // ---- Home: Affirmations Carousel ----
    function initAffirmationCarousel() {
        const carousel = document.getElementById("affirmationCarousel");
        if (!carousel) return;

        const cards = Array.from(carousel.querySelectorAll(".affirmation-card"));
        const dotsWrap = document.getElementById("affirmationDots");
        const prevBtn = document.getElementById("prevAffirmation");
        const nextBtn = document.getElementById("nextAffirmation");
        const shuffleBtn = document.getElementById("shuffleAffirmation");
        const copyBtn = document.getElementById("copyAffirmation");
        const saveBtn = document.getElementById("saveAffirmation");
        const SAVED_AFF_KEY = "sharespace_saved_affirmations";
        let activeIndex = 0;

        function getSavedAffirmations() {
            if (shareSky.isPrivate()) return [];
            try {
                const parsed = JSON.parse(localStorage.getItem(SAVED_AFF_KEY) || "[]");
                return Array.isArray(parsed) ? parsed : [];
            } catch {
                return [];
            }
        }

        function syncSaveAffirmationBtn() {
            if (!saveBtn) return;
            const quote = cards[activeIndex]?.querySelector("p")?.textContent?.trim() || "";
            const saved = getSavedAffirmations().includes(quote);
            saveBtn.setAttribute("aria-pressed", String(saved));
            saveBtn.textContent = saved ? "Saved \u2605" : "Save Favorite";
        }

        if (dotsWrap) dotsWrap.innerHTML = "";
        const dots = cards.map((_, index) => {
            const dot = document.createElement("button");
            dot.type = "button";
            dot.className = "carousel-dot" + (index === 0 ? " is-active" : "");
            dot.setAttribute("aria-label", `Show affirmation ${index + 1}`);
            dot.addEventListener("click", () => goToCard(index));
            if (dotsWrap) dotsWrap.appendChild(dot);
            return dot;
        });

        function updateDots(index) {
            activeIndex = index;
            dots.forEach((dot, i) => {
                dot.classList.toggle("is-active", i === index);
                dot.setAttribute("aria-selected", String(i === index));
            });
            syncSaveAffirmationBtn();
        }

        syncSaveAffirmationBtn();
        shareSky.onPrivacyChange(syncSaveAffirmationBtn, registerCleanup);

        function goToCard(index) {
            const bounded = (index + cards.length) % cards.length;
            const target = cards[bounded];
            if (!target) return;
            const left = target.offsetLeft - (carousel.clientWidth - target.clientWidth) / 2;
            carousel.scrollTo({ left, behavior: "smooth" });
            updateDots(bounded);
        }

        if (prevBtn) prevBtn.addEventListener("click", () => goToCard(activeIndex - 1));
        if (nextBtn) nextBtn.addEventListener("click", () => goToCard(activeIndex + 1));

        if (shuffleBtn) {
            shuffleBtn.addEventListener("click", () => {
                if (cards.length < 2) return;
                let pick = activeIndex;
                while (pick === activeIndex) {
                    pick = Math.floor(Math.random() * cards.length);
                }
                goToCard(pick);
            });
        }

        if (copyBtn) {
            copyBtn.addEventListener("click", async () => {
                const quote = cards[activeIndex]?.querySelector("p")?.textContent?.trim();
                if (!quote) return;
                try {
                    await navigator.clipboard.writeText(quote);
                    showToast("Affirmation copied to clipboard.");
                } catch {
                    showToast("Copy unavailable in this browser.");
                }
            });
        }

        if (saveBtn) {
            saveBtn.addEventListener("click", () => {
                if (shareSky.isPrivate()) return showToast("Saving is paused in Privacy Mode.");
                const quote = cards[activeIndex]?.querySelector("p")?.textContent?.trim();
                if (!quote) return;
                const list = getSavedAffirmations();
                const exists = list.includes(quote);
                const next = exists ? list.filter((q) => q !== quote) : [...list, quote];
                try {
                    localStorage.setItem(SAVED_AFF_KEY, JSON.stringify(next));
                } catch {
                    // Ignore storage errors
                }
                syncSaveAffirmationBtn();
                showToast(exists ? "Removed from favorites." : "Saved affirmation on this device.");
            });
        }

        carousel.addEventListener("keydown", (event) => {
            if (event.key === "ArrowRight") {
                event.preventDefault();
                goToCard(activeIndex + 1);
            } else if (event.key === "ArrowLeft") {
                event.preventDefault();
                goToCard(activeIndex - 1);
            }
        });

        let scrollDebounce = null;
        carousel.addEventListener("scroll", () => {
            clearTimeout(scrollDebounce);
            scrollDebounce = setTimeout(() => {
                const center = carousel.scrollLeft + carousel.clientWidth / 2;
                let closestIdx = 0;
                let closestDist = Infinity;
                cards.forEach((card, i) => {
                    const cardCenter = card.offsetLeft + card.clientWidth / 2;
                    const dist = Math.abs(center - cardCenter);
                    if (dist < closestDist) {
                        closestDist = dist;
                        closestIdx = i;
                    }
                });
                updateDots(closestIdx);
            }, 60);
        }, { passive: true });

        registerCleanup(() => clearTimeout(scrollDebounce));
    }

    // ---- Home: Guided Breathing Widget ----
    function initBreathingGuide() {
        const breatheToggle = document.getElementById("breatheToggle");
        const breatheOrb = document.getElementById("breatheOrb");
        const breatheLabel = document.getElementById("breatheLabel");
        const breatheCount = document.getElementById("breatheCount");
        const breatheStatus = document.getElementById("breatheStatus");
        if (!breatheToggle || !breatheOrb || !breatheLabel || !breatheCount || !breatheStatus) return;

        const phases = [
            { name: "Inhale", cls: "phase-inhale", hint: "Breathe in slowly through your nose..." },
            { name: "Hold", cls: "phase-hold-in", hint: "Hold gently without tensing your shoulders..." },
            { name: "Exhale", cls: "phase-exhale", hint: "Release your breath slowly..." },
            { name: "Rest", cls: "phase-hold-out", hint: "Pause softly before the next breath..." }
        ];

        let running = false;
        let phaseIndex = 0;
        let secondsLeft = 4;
        let cycles = 0;
        let timerId = null;

        function applyPhase() {
            const phase = phases[phaseIndex];
            breatheOrb.className = `breathe-orb ${phase.cls}`;
            breatheLabel.textContent = phase.name;
            breatheCount.textContent = `${secondsLeft}s`;
            breatheStatus.textContent = cycles > 0
                ? `${phase.hint} (Cycle ${cycles + 1})`
                : phase.hint;
        }

        function stopBreathing() {
            running = false;
            clearInterval(timerId);
            timerId = null;
            breatheOrb.className = "breathe-orb";
            breatheLabel.textContent = "Ready";
            breatheCount.textContent = "4s rhythm";
            breatheStatus.textContent = cycles > 0
                ? `Paused after ${cycles} calm ${cycles === 1 ? "cycle" : "cycles"}.`
                : "Press start to begin a calm cycle.";
            breatheToggle.textContent = "Start Breathing Guide";
        }

        function startBreathing() {
            running = true;
            phaseIndex = 0;
            secondsLeft = 4;
            cycles = 0;
            breatheToggle.textContent = "Pause Guide";
            applyPhase();

            timerId = setInterval(() => {
                secondsLeft -= 1;
                if (secondsLeft <= 0) {
                    phaseIndex = (phaseIndex + 1) % phases.length;
                    if (phaseIndex === 0) cycles += 1;
                    secondsLeft = 4;
                    applyPhase();
                } else {
                    breatheCount.textContent = `${secondsLeft}s`;
                }
            }, 1000);
        }

        breatheToggle.addEventListener("click", () => {
            if (running) stopBreathing();
            else startBreathing();
        });

        registerCleanup(() => clearInterval(timerId));
    }

    // ---- Express Page: Live Counters, Mood Chips, Sanitization & Submission ----
    function initExpressForm() {
        const expressForm = document.getElementById("expressForm");
        if (!expressForm) return;

        const fields = {
            name: document.getElementById("name"),
            feeling: document.getElementById("feeling"),
            story: document.getElementById("story")
        };
        const formAlert = document.getElementById("formAlert");
        const submitBtn = document.getElementById("submitBtn");
        const btnLabel = submitBtn?.querySelector(".btn-label");
        const draftBar = document.getElementById("draftBar");
        const draftStatus = document.getElementById("draftStatus");
        const clearDraftBtn = document.getElementById("clearDraftBtn");
        const releaseBtn = document.getElementById("releaseBtn");
        const releaseOverlay = document.getElementById("releaseOverlay");
        const releaseParticles = document.getElementById("releaseParticles");
        const releaseResetBtn = document.getElementById("releaseResetBtn");

        const DRAFT_KEY = "sharespace_express_draft";
        const formLoadedAt = Date.now();
        const MIN_FILL_MS = 2500;
        const COOLDOWN_MS = 60000;
        const COOLDOWN_KEY = "sharespace_last_submit_at";
        let isSubmitting = false;
        let draftSaveTimer = null;

        function clearDraftStorage() {
            clearTimeout(draftSaveTimer);
            if (shareSky.isPrivate()) return;
            try {
                localStorage.removeItem(DRAFT_KEY);
            } catch {
                // Ignore storage errors
            }
            if (draftBar) draftBar.classList.remove("is-visible");
        }

        function saveDraftLocal() {
            if (shareSky.isPrivate()) return;
            const payload = {
                name: fields.name?.value || "",
                feeling: fields.feeling?.value || "",
                story: fields.story?.value || ""
            };
            const hasContent = Boolean(payload.name.trim() || payload.feeling.trim() || payload.story.trim());
            if (!hasContent) {
                clearDraftStorage();
                return;
            }
            try {
                localStorage.setItem(DRAFT_KEY, JSON.stringify(payload));
                if (draftBar) draftBar.classList.add("is-visible");
                if (draftStatus) draftStatus.textContent = "Draft auto-saved locally on this device.";
            } catch {
                // Ignore storage errors
            }
        }

        function scheduleDraftSave() {
            clearTimeout(draftSaveTimer);
            if (shareSky.isPrivate()) return;
            draftSaveTimer = setTimeout(saveDraftLocal, 350);
        }

        registerCleanup(() => clearTimeout(draftSaveTimer));

        function sanitizePlainText(raw, { maxLength, multiline = false }) {
            let text = String(raw || "")
                .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200D\uFEFF]/g, "")
                .replace(/<\/?[a-z][^>]*>/gi, "");

            if (multiline) {
                text = text
                    .replace(/\r\n?/g, "\n")
                    .replace(/\n{4,}/g, "\n\n\n")
                    .trim();
            } else {
                text = text.replace(/\s+/g, " ").trim();
            }

            return text.slice(0, maxLength);
        }

        function neutralizeSheetFormula(value, maxLength) {
            if (!value) return "";
            if (/^[=+\-@\t\r]/.test(value)) {
                return ("'" + value).slice(0, maxLength);
            }
            return value.slice(0, maxLength);
        }

        function getRemainingCooldownSeconds() {
            try {
                const last = Number(localStorage.getItem(COOLDOWN_KEY) || 0);
                if (!last) return 0;
                const remaining = COOLDOWN_MS - (Date.now() - last);
                return remaining > 0 ? Math.ceil(remaining / 1000) : 0;
            } catch {
                return 0;
            }
        }

        function updateCounter(fieldKey) {
            const input = fields[fieldKey];
            const counter = expressForm.querySelector(`[data-count-for="${fieldKey}"]`);
            if (!input || !counter) return;
            const len = input.value.length;
            const max = LIMITS[fieldKey];
            counter.textContent = `${len} / ${max}`;
            counter.classList.toggle("is-near", len >= max * 0.85 && len < max);
            counter.classList.toggle("is-limit", len >= max);
        }

        function setFieldError(fieldKey, message) {
            const input = fields[fieldKey];
            const errorEl = document.getElementById(`error-${fieldKey}`);
            if (input) input.classList.toggle("has-error", Boolean(message));
            if (errorEl) errorEl.textContent = message || "";
        }

        function showFormAlert(message) {
            if (!formAlert) return;
            formAlert.textContent = message || "";
            formAlert.classList.toggle("is-visible", Boolean(message));
        }

        function restoreDraft() {
            if (shareSky.isPrivate()) return;
            try {
                const savedDraft = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
                if (savedDraft && typeof savedDraft === "object") {
                    if (fields.name && savedDraft.name) fields.name.value = String(savedDraft.name).slice(0, LIMITS.name);
                    if (fields.feeling && savedDraft.feeling) fields.feeling.value = String(savedDraft.feeling).slice(0, LIMITS.feeling);
                    if (fields.story && savedDraft.story) fields.story.value = String(savedDraft.story).slice(0, LIMITS.story);
                    if (savedDraft.name || savedDraft.feeling || savedDraft.story) {
                        if (draftBar) draftBar.classList.add("is-visible");
                        if (draftStatus) draftStatus.textContent = "Restored your unsent local draft.";
                    }
                }
            } catch {
                // Ignore malformed draft
            }
        }
        restoreDraft();
        shareSky.onPrivacyChange(() => {
            clearTimeout(draftSaveTimer);
            draftBar.classList.remove("is-visible");
            expressForm.reset();
            restoreDraft();
            Object.keys(fields).forEach(key => {
                updateCounter(key);
                setFieldError(key, "");
            });
            syncMoodChips();
            showFormAlert("");
        }, registerCleanup);

        Object.keys(fields).forEach((key) => {
            const input = fields[key];
            if (!input) return;
            updateCounter(key);
            input.addEventListener("input", () => {
                updateCounter(key);
                setFieldError(key, "");
                showFormAlert("");
                if (key === "feeling") syncMoodChips();
                scheduleDraftSave();
            });
        });

        const moodChips = Array.from(document.querySelectorAll(".mood-chip"));
        function syncMoodChips() {
            const current = (fields.feeling?.value || "").trim().toLowerCase();
            moodChips.forEach((chip) => {
                const mood = chip.dataset.mood || "";
                chip.classList.toggle("is-selected", current === mood.toLowerCase());
            });
        }
        syncMoodChips();

        moodChips.forEach((chip) => {
            chip.addEventListener("click", () => {
                const mood = chip.dataset.mood || "";
                if (!fields.feeling) return;
                fields.feeling.value = fields.feeling.value.trim().toLowerCase() === mood.toLowerCase()
                    ? ""
                    : mood;
                updateCounter("feeling");
                setFieldError("feeling", "");
                syncMoodChips();
                scheduleDraftSave();
            });
        });

        function resetFormFields() {
            Object.keys(fields).forEach((key) => {
                if (fields[key]) fields[key].value = "";
                updateCounter(key);
                setFieldError(key, "");
            });
            showFormAlert("");
            syncMoodChips();
            clearDraftStorage();
        }

        if (clearDraftBtn) {
            clearDraftBtn.addEventListener("click", () => {
                resetFormFields();
                showToast("Local draft cleared.");
            });
        }

        // "Release Without Saving" — starlight dissolve animation, zero network traffic
        if (releaseBtn && releaseOverlay) {
            releaseBtn.addEventListener("click", () => {
                const hasWords = Boolean(
                    (fields.story?.value || "").trim() ||
                    (fields.feeling?.value || "").trim()
                );
                if (!hasWords) {
                    showToast("Write a thought or feeling first to release it.");
                    fields.story?.focus();
                    return;
                }

                if (releaseParticles) {
                    releaseParticles.innerHTML = "";
                    for (let i = 0; i < 34; i += 1) {
                        const ember = document.createElement("span");
                        ember.className = "release-ember";
                        ember.style.left = `${10 + Math.random() * 80}%`;
                        ember.style.animationDelay = `${(Math.random() * 0.9).toFixed(2)}s`;
                        ember.style.setProperty("--drift-x", `${Math.round((Math.random() - 0.5) * 140)}px`);
                        const size = 3 + Math.random() * 5;
                        ember.style.width = `${size}px`;
                        ember.style.height = `${size}px`;
                        releaseParticles.appendChild(ember);
                    }
                }

                resetFormFields();
                releaseOverlay.classList.add("is-active");
                releaseOverlay.setAttribute("aria-hidden", "false");
                if (releaseResetBtn) releaseResetBtn.focus();
            });

            if (releaseResetBtn) {
                releaseResetBtn.addEventListener("click", () => {
                    releaseOverlay.classList.remove("is-active");
                    releaseOverlay.setAttribute("aria-hidden", "true");
                    fields.story?.focus();
                });
            }
        }

        expressForm.addEventListener("submit", async function (event) {
            event.preventDefault();
            if (isSubmitting) return;

            const honeypot = document.getElementById("website");
            if (honeypot && honeypot.value) return;

            if (Date.now() - formLoadedAt < MIN_FILL_MS) {
                showFormAlert("Please take a brief moment to review your message before sending.");
                return;
            }

            const waitSecs = getRemainingCooldownSeconds();
            if (waitSecs > 0) {
                showFormAlert(`Please wait ${waitSecs} seconds before sending another message.`);
                return;
            }

            if (navigator.onLine === false) {
                showFormAlert("You appear to be offline. Reconnect to the internet and try again.");
                return;
            }

            const raw = {
                name: fields.name.value,
                feeling: fields.feeling.value,
                story: fields.story.value
            };

            const clean = {
                name: sanitizePlainText(raw.name, { maxLength: LIMITS.name, multiline: false }),
                feeling: sanitizePlainText(raw.feeling, { maxLength: LIMITS.feeling, multiline: false }),
                story: sanitizePlainText(raw.story, { maxLength: LIMITS.story, multiline: true })
            };

            let firstInvalid = null;
            Object.keys(fields).forEach((key) => setFieldError(key, ""));
            showFormAlert("");

            if (!clean.name) {
                setFieldError("name", "Please enter a valid name or alias (plain text only).");
                firstInvalid = firstInvalid || fields.name;
            } else if (raw.name.trim().length > LIMITS.name) {
                setFieldError("name", `Keep your alias under ${LIMITS.name} characters.`);
                firstInvalid = firstInvalid || fields.name;
            }

            if (!clean.feeling) {
                setFieldError("feeling", "Let us know how you are feeling today.");
                firstInvalid = firstInvalid || fields.feeling;
            } else if (raw.feeling.trim().length > LIMITS.feeling) {
                setFieldError("feeling", `Keep this under ${LIMITS.feeling} characters.`);
                firstInvalid = firstInvalid || fields.feeling;
            }

            if (!clean.story) {
                setFieldError("story", "Write at least a sentence before sending.");
                firstInvalid = firstInvalid || fields.story;
            } else if (raw.story.trim().length > LIMITS.story) {
                setFieldError("story", `Please shorten your story to ${LIMITS.story} characters or less.`);
                firstInvalid = firstInvalid || fields.story;
            }

            if (firstInvalid) {
                showFormAlert("Please review the highlighted fields before sending.");
                firstInvalid.focus();
                return;
            }

            const letter = document.getElementById("letterText");
            if (letter?.value.trim() && !confirm("Sending your message will leave this page and discard your unsealed letter. Send the message anyway?")) {
                letter.focus();
                return;
            }
            isSubmitting = true;
            if (submitBtn) {
                submitBtn.disabled = true;
                submitBtn.classList.add("is-loading");
            }
            if (btnLabel) btnLabel.textContent = "Sending your thoughts...";

            try {
                if (!shareSky.isPrivate()) sessionStorage.setItem("sharespace_last_alias", clean.name);
                localStorage.setItem(COOLDOWN_KEY, String(Date.now()));
            } catch {
                // Ignore storage errors
            }

            const safePayload = {
                [ENTRY.name]: neutralizeSheetFormula(clean.name, LIMITS.name),
                [ENTRY.feeling]: neutralizeSheetFormula(clean.feeling, LIMITS.feeling),
                [ENTRY.story]: neutralizeSheetFormula(clean.story, LIMITS.story)
            };

            try {
                // Path A: Optional Serverless Proxy (real HTTP status & hidden form IDs)
                if (PROXY_URL) {
                    const res = await fetch(PROXY_URL, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            name: clean.name,
                            feeling: clean.feeling,
                            story: clean.story,
                            website: ""
                        })
                    });
                    const data = await res.json().catch(() => ({}));
                    if (!res.ok || data.ok === false) {
                        throw new Error(data.error || "Could not deliver your message.");
                    }
                    clearDraftStorage();
                    navigateTo("confirmation.html", { pushHistory: true });
                    return;
                }

                // Path B: Default Google Forms hidden-iframe POST
                let redirected = false;
                const finishRedirect = () => {
                    if (redirected) return;
                    redirected = true;
                    clearDraftStorage();
                    navigateTo("confirmation.html", { pushHistory: true });
                };

                persistentIframe.addEventListener("load", finishRedirect, { once: true });

                const hiddenForm = document.createElement("form");
                hiddenForm.action = FORM_URL;
                hiddenForm.method = "POST";
                hiddenForm.target = IFRAME_NAME;

                Object.entries(safePayload).forEach(([key, val]) => {
                    const input = document.createElement("input");
                    input.type = "hidden";
                    input.name = key;
                    input.value = val;
                    hiddenForm.appendChild(input);
                });

                document.body.appendChild(hiddenForm);
                hiddenForm.submit();
                hiddenForm.remove();

                const fallbackId = setTimeout(finishRedirect, 2000);
                registerCleanup(() => {
                    clearTimeout(fallbackId);
                    persistentIframe.removeEventListener("load", finishRedirect);
                });
            } catch (error) {
                console.error(error);
                isSubmitting = false;
                showFormAlert(error?.message || "Something went wrong while sending. Please try again.");
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.classList.remove("is-loading");
                }
                if (btnLabel) btnLabel.textContent = "Send Message";
            }
        });
    }

    // ---- Read Page: Filter, Search & Article Reader Modal ----
    function initReadPage(articleId) {
        const articleGrid = document.getElementById("articleGrid");
        if (!articleGrid) return;

        const cards = Array.from(articleGrid.querySelectorAll(".article-card"));
        const filterButtons = Array.from(document.querySelectorAll("#categoryFilters .filter-pill"));
        const searchInput = document.getElementById("articleSearch");
        const emptyState = document.getElementById("articleEmptyState");
        const savedCountEl = document.getElementById("savedCount");
        const SAVED_ARTICLES_KEY = "sharespace_saved_articles";
        let activeFilter = "all";
        let currentModalArticleId = null;

        function getSavedArticles() {
            if (shareSky.isPrivate()) return [];
            try {
                const parsed = JSON.parse(localStorage.getItem(SAVED_ARTICLES_KEY) || "[]");
                return Array.isArray(parsed) ? parsed : [];
            } catch {
                return [];
            }
        }

        function setSavedArticles(list) {
            try {
                localStorage.setItem(SAVED_ARTICLES_KEY, JSON.stringify(list));
            } catch {
                // Ignore storage errors
            }
        }

        function syncBookmarkUI() {
            const saved = getSavedArticles();
            if (savedCountEl) savedCountEl.textContent = String(saved.length);

            articleGrid.querySelectorAll("[data-bookmark-article]").forEach((btn) => {
                const id = btn.dataset.bookmarkArticle;
                const isSaved = saved.includes(id);
                btn.classList.toggle("is-saved", isSaved);
                btn.setAttribute("aria-pressed", String(isSaved));
                const label = btn.querySelector("span");
                if (label) label.textContent = isSaved ? "Saved" : "Save";
            });

            if (modalBookmarkBtn && currentModalArticleId) {
                const isSaved = saved.includes(currentModalArticleId);
                modalBookmarkBtn.classList.toggle("is-saved", isSaved);
                modalBookmarkBtn.setAttribute("aria-pressed", String(isSaved));
                const label = modalBookmarkBtn.querySelector("span");
                if (label) label.textContent = isSaved ? "Saved" : "Save";
            }
        }

        function toggleBookmark(articleId) {
            if (shareSky.isPrivate()) return showToast("Saving is paused in Privacy Mode.");
            if (!articleId) return;
            const saved = getSavedArticles();
            const exists = saved.includes(articleId);
            const next = exists ? saved.filter((id) => id !== articleId) : [...saved, articleId];
            setSavedArticles(next);
            syncBookmarkUI();
            if (activeFilter === "saved") applyArticleFilters();
            showToast(exists ? "Removed from saved articles." : "Article bookmarked on this device.");
        }

        function applyArticleFilters() {
            const query = (searchInput?.value || "").trim().toLowerCase();
            const saved = getSavedArticles();
            let visibleCount = 0;

            cards.forEach((card) => {
                const id = card.dataset.articleId || "";
                const category = card.dataset.category || "";
                const text = card.textContent.toLowerCase();
                const matchesCategory = activeFilter === "all"
                    ? true
                    : activeFilter === "saved"
                        ? saved.includes(id)
                        : category === activeFilter;
                const matchesSearch = !query || text.includes(query);
                const show = matchesCategory && matchesSearch;
                card.classList.toggle("is-hidden", !show);
                if (show) visibleCount += 1;
            });

            if (emptyState) {
                emptyState.classList.toggle("is-visible", visibleCount === 0);
                const emptyText = emptyState.querySelector("p");
                if (emptyText) {
                    emptyText.textContent = activeFilter === "saved" && !query
                        ? "You have not saved any articles yet. Tap Save on any reflection to keep it here."
                        : "No articles match your search. Try another word or reset the filter.";
                }
            }
        }

        filterButtons.forEach((btn) => {
            btn.addEventListener("click", () => {
                activeFilter = btn.dataset.filter || "all";
                filterButtons.forEach((b) => b.classList.toggle("is-active", b === btn));
                applyArticleFilters();
            });
        });

        if (searchInput) {
            searchInput.addEventListener("input", applyArticleFilters);
        }

        const backdrop = document.getElementById("articleModalBackdrop");
        const modalCloseBtn = document.getElementById("modalCloseBtn");
        const modalBookmarkBtn = document.getElementById("modalBookmarkBtn");
        const modalBody = document.getElementById("modalBody");
        const modalProgressBar = document.getElementById("modalProgressBar");
        const modalCategory = document.getElementById("modalCategory");
        const modalReadTime = document.getElementById("modalReadTime");
        const modalTitle = document.getElementById("modalTitle");
        const modalContent = document.getElementById("modalContent");
        const modalTakeaway = document.getElementById("modalTakeaway");
        let lastTrigger = null;

        syncBookmarkUI();

        function openArticle(articleId, triggerEl) {
            const data = ARTICLES[articleId];
            if (!data || !backdrop) return;
            lastTrigger = triggerEl || null;
            currentModalArticleId = articleId;

            modalCategory.textContent = data.category;
            modalReadTime.textContent = data.readTime;
            modalTitle.textContent = data.title;
            modalContent.innerHTML = "";
            data.paragraphs.forEach((text) => {
                const p = document.createElement("p");
                p.textContent = text;
                modalContent.appendChild(p);
            });
            modalTakeaway.textContent = data.takeaway;

            syncBookmarkUI();
            if (modalBody) modalBody.scrollTop = 0;
            if (modalProgressBar) modalProgressBar.style.width = "0%";

            backdrop.classList.add("is-open");
            backdrop.setAttribute("aria-hidden", "false");
            document.body.style.overflow = "hidden";
            if (modalCloseBtn) modalCloseBtn.focus();
        }

        function closeArticle() {
            if (!backdrop) return;
            backdrop.classList.remove("is-open");
            backdrop.setAttribute("aria-hidden", "true");
            document.body.style.overflow = "";
            if (lastTrigger) lastTrigger.focus();
        }

        articleGrid.querySelectorAll("[data-open-article]").forEach((btn) => {
            btn.addEventListener("click", () => openArticle(btn.dataset.openArticle, btn));
        });

        articleGrid.querySelectorAll("[data-bookmark-article]").forEach((btn) => {
            btn.addEventListener("click", () => toggleBookmark(btn.dataset.bookmarkArticle));
        });

        if (modalBookmarkBtn) {
            modalBookmarkBtn.addEventListener("click", () => toggleBookmark(currentModalArticleId));
        }

        if (articleId && Object.hasOwn(ARTICLES, articleId)) {
            openArticle(articleId, articleGrid.querySelector(`[data-open-article="${articleId}"]`));
        }
        shareSky.onPrivacyChange(() => {
            syncBookmarkUI();
            applyArticleFilters();
        }, registerCleanup);
        if (modalCloseBtn) modalCloseBtn.addEventListener("click", closeArticle);
        if (backdrop) {
            backdrop.addEventListener("click", (event) => {
                if (event.target === backdrop) closeArticle();
            });
        }

        const onModalKeydown = (event) => {
            if (!backdrop?.classList.contains("is-open")) return;
            if (event.key === "Escape") {
                closeArticle();
                return;
            }
            // Keyboard focus trap inside open modal
            if (event.key === "Tab") {
                const focusable = Array.from(
                    backdrop.querySelectorAll("a[href], button:not([disabled]), [tabindex]:not([tabindex='-1'])")
                ).filter((el) => el.offsetParent !== null);
                if (!focusable.length) return;
                const first = focusable[0];
                const last = focusable[focusable.length - 1];
                if (event.shiftKey && document.activeElement === first) {
                    event.preventDefault();
                    last.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                    event.preventDefault();
                    first.focus();
                }
            }
        };
        document.addEventListener("keydown", onModalKeydown);
        registerCleanup(() => document.removeEventListener("keydown", onModalKeydown));

        if (modalBody && modalProgressBar) {
            modalBody.addEventListener("scroll", () => {
                const scrollable = modalBody.scrollHeight - modalBody.clientHeight;
                const pct = scrollable > 0 ? (modalBody.scrollTop / scrollable) * 100 : 100;
                modalProgressBar.style.width = `${Math.min(100, Math.max(0, pct))}%`;
            }, { passive: true });
        }
    }

    // ---- About Page: FAQ Accordion ----
    function initFaqAccordion() {
        const faqItems = document.querySelectorAll("#faqList .faq-item");
        if (!faqItems.length) return;

        faqItems.forEach((item) => {
            const trigger = item.querySelector(".faq-trigger");
            const panel = item.querySelector(".faq-panel");
            if (!trigger || !panel) return;

            trigger.addEventListener("click", () => {
                const isOpen = item.classList.contains("is-open");
                faqItems.forEach((other) => {
                    other.classList.remove("is-open");
                    const otherTrigger = other.querySelector(".faq-trigger");
                    const otherPanel = other.querySelector(".faq-panel");
                    if (otherTrigger) otherTrigger.setAttribute("aria-expanded", "false");
                    if (otherPanel) otherPanel.style.maxHeight = null;
                });

                if (!isOpen) {
                    item.classList.add("is-open");
                    trigger.setAttribute("aria-expanded", "true");
                    panel.style.maxHeight = panel.scrollHeight + "px";
                }
            });
        });
    }

    // ---- Confirmation Page: Personalized Greeting & Reminder ----
    function initConfirmationPage() {
        const confirmationHeading = document.getElementById("confirmationHeading");
        const postShareQuote = document.getElementById("postShareQuote");
        if (!confirmationHeading) return;

        shareSky.onPrivacyChange(() => {
            confirmationHeading.textContent = "Thank You for Sharing";
        }, registerCleanup);
        try {
            const alias = !shareSky.isPrivate() && sessionStorage.getItem("sharespace_last_alias");
            if (alias) {
                confirmationHeading.textContent = `Thank You for Sharing, ${alias}`;
                sessionStorage.removeItem("sharespace_last_alias");
            }
        } catch {
            // Ignore storage restrictions
        }

        if (postShareQuote) {
            const quotes = [
                "\"Take a deep breath. You did something kind for yourself today.\"",
                "\"You do not have to carry every thought in silence.\"",
                "\"Small steps toward honesty with yourself still count as progress.\"",
                "\"Be gentle with yourself for the rest of today.\""
            ];
            postShareQuote.textContent = quotes[Math.floor(Math.random() * quotes.length)];
        }
    }

    // Register PWA Service Worker for offline reading, breathing guide & audio
    if ("serviceWorker" in navigator && (window.location.protocol === "http:" || window.location.protocol === "https:")) {
        window.addEventListener("load", () => {
            navigator.serviceWorker.register("./sw.js").catch(() => {
                // Silent fallback if service worker registration is blocked
            });
        });
    }

    // Initial page boot
    syncActiveNav(window.location.href);
    initPage();
})();
