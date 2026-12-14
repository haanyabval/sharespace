/* My Sky and the optional home check-in. Loaded once alongside the persistent header. */
const shareSky = (() => {
    "use strict";

    const byId = id => document.getElementById(id);
    const MODE = "sharespace_private";
    const STARS = "sharespace_stars";
    const LETTERS = "sharespace_letters";
    const personalKeys = [STARS, LETTERS, "sharespace_delivery_receipts", "sharespace_express_draft",
        "sharespace_saved_affirmations", "sharespace_saved_articles"];
    const changes = new EventTarget();
    // Local HTTP previews on a phone may not expose crypto.randomUUID().
    function itemId() {
        return crypto.getRandomValues(new Uint32Array(4)).join("-");
    }
    function onPrivacyChange(fn, cleanup) {
        changes.addEventListener("change", fn);
        cleanup(() => changes.removeEventListener("change", fn));
    }

    function readMode() {
        try { return localStorage.getItem(MODE) === "on"; }
        catch { return true; }
    }
    let privateMode = readMode();

    function readItems(key) {
        if (privateMode) return [];
        try {
            const items = JSON.parse(localStorage.getItem(key) || "[]");
            return Array.isArray(items) ? items.filter(item => item && typeof item.id === "string") : [];
        } catch { return []; }
    }

    function storeItems(key, items) {
        if (privateMode || readMode()) return false;
        try {
            if (items.length) localStorage.setItem(key, JSON.stringify(items));
            else localStorage.removeItem(key);
            return true;
        } catch { return false; }
    }

    const lock = byId("privacyToggle");
    const privacy = document.createElement("dialog");
    privacy.id = "privacyPanel";
    privacy.className = "sky-panel";
    privacy.setAttribute("aria-labelledby", "privacyTitle");
    privacy.innerHTML = `
        <div class="sky-row sky-between">
            <h2 id="privacyTitle">Privacy settings</h2>
            <button class="sky-link" id="closePrivacy" autofocus>Close</button>
        </div>
        <p>Privacy Mode hides saved items and pauses draft saving, bookmarks, stars and letters in this browser. Turning it off brings saved items back.</p>
        <button class="btn" id="privateSwitch" role="switch" aria-checked="false">Privacy Mode</button>
        <p class="sky-note">Anyone using this browser can switch it off. Theme, sound settings and the send cooldown still work. Send Message still sends your entry.</p>
        <div class="sky-row">
            <button class="btn btn-outline" id="exitNow">Quick exit</button>
            <button class="sky-link" id="clearLocal">Clear personal data</button>
        </div>
        <p class="sky-note">Quick exit (Alt + Shift + X) replaces this page with a blank tab. It leaves saved data and browser history intact.</p>
        <p id="privacyResult" role="status"></p>`;
    document.body.append(privacy);
    const modeButton = byId("privateSwitch");
    const result = byId("privacyResult");

    function showPrivacyState() {
        lock.classList.toggle("privacy-active", privateMode);
        lock.title = privateMode ? "Privacy settings · Privacy Mode on" : "Privacy settings";
        lock.setAttribute("aria-label", lock.title);
        modeButton.setAttribute("aria-checked", String(privateMode));
        modeButton.textContent = privateMode ? "Privacy Mode · On" : "Privacy Mode · Off";
        document.querySelectorAll("[data-history]").forEach(el => el.hidden = privateMode);
        document.querySelectorAll("[data-private-only]").forEach(el => el.hidden = !privateMode);
    }

    function updatePrivacy() {
        privateMode = readMode();
        if (privateMode) {
            try { sessionStorage.removeItem("sharespace_last_alias"); } catch { /* unavailable */ }
        }
        showPrivacyState();
        changes.dispatchEvent(new Event("change"));
    }

    function openPrivacy() {
        result.textContent = "";
        privacy.showModal();
    }
    lock.addEventListener("click", openPrivacy);
    byId("closePrivacy").onclick = () => privacy.close();
    modeButton.onclick = () => {
        const hasText = document.querySelector("#letterText")?.value ||
            [...document.querySelectorAll("#expressForm input, #expressForm textarea")].some(field => field.value);
        if (hasText && !confirm("Switch modes and clear the open form? Unsaved text will be lost. Saved items stay in this browser.")) return;
        try {
            localStorage.setItem(MODE, privateMode ? "off" : "on");
            updatePrivacy();
            result.textContent = privateMode ? "Saving paused." : "Saving available again.";
        } catch {
            result.textContent = "This browser blocked the setting. Check site storage permissions.";
        }
    };
    byId("clearLocal").onclick = () => {
        const warning = typeof initLetterMail === "function"
            ? " Scheduled emails will still be sent. You’ll lose the controls to cancel them." : "";
        if (!confirm("Clear personal data and open forms?" + warning + " This cannot be undone.")) return;
        try {
            personalKeys.forEach(key => localStorage.removeItem(key));
            sessionStorage.removeItem("sharespace_last_alias");
            result.textContent = "Personal data cleared from this browser.";
        } catch {
            result.textContent = "The browser blocked removal. Check site storage settings.";
        }
        updatePrivacy();
    };
    function quickExit() { location.replace("about:blank"); }
    byId("exitNow").onclick = quickExit;
    window.addEventListener("keydown", e => {
        if (e.altKey && e.shiftKey && e.code === "KeyX") {
            e.preventDefault();
            quickExit();
        }
    });
    window.addEventListener("storage", e => {
        if (e.key === MODE || e.key === null) updatePrivacy();
    });
    window.addEventListener("pageshow", () => {
        if (readMode() !== privateMode) updatePrivacy();
    });

    // Calendar dates use local midnight, including across daylight-saving changes.
    function dateKey(date = new Date()) {
        const pad = value => String(value).padStart(2, "0");
        return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    }
    function formatDate(key) {
        return new Date(key + "T00:00:00").toLocaleDateString(undefined, { dateStyle: "medium" });
    }
    function download(blob, name) {
        if (!blob) return;
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    }
    const moods = {
        Happy:       ["#ffda70", "What made today feel a little brighter?", "Write it down", "express.html"],
        Sad:         ["#93caff", "Take a quiet moment for what you’re carrying.", "Light a candle", "sky.html#candle"],
        Anxious:     ["#d0b4ff", "Try one slow cycle at your own pace.", "Try guided breathing", "index.html#breathe"],
        Overwhelmed: ["#ffa694", "Start with one small part of what feels heavy.", "Read about overwhelm", "read.html", "overwhelmed"],
        Lonely:      ["#ebbadc", "A few words about feeling alone in a connected world.", "Read about loneliness", "read.html", "heartbreak-digital"],
        Frustrated:  ["#ff8787", "Write it out, then choose Release Without Saving.", "Open Express", "express.html"],
        Peaceful:    ["#a7e3bc", "Give yourself a few minutes of stillness.", "Light a candle", "sky.html#candle"],
        Hopeful:     ["#ffb258", "What would you like your future self to remember?", "Write a letter", "express.html#letters"],
        Grateful:    ["#fff5da", "Pause to notice one good thing from today.", "Read about gratitude", "read.html", "gratitude"],
        Unsure:      ["#b0c9ca", "It’s okay to take your time finding the words.", "Explore your feelings", "read.html", "understanding-feelings"]
    };

    function getStars() {
        return readItems(STARS).filter(s => Object.hasOwn(moods, s.mood) && /^\d{4}-\d\d-\d\d$/.test(s.date));
    }
    function checkIn(root, navigate, redraw, cleanup) {
        root.innerHTML = `
            <div class="sky-row feelings" role="group" aria-label="Choose a feeling"></div>
            <div class="journey" hidden>
                <p aria-live="polite"></p>
                <div class="sky-row">
                    <a class="btn"></a>
                    <button class="btn btn-outline" data-history>Add star to My Sky</button>
                </div>
            </div>
            <p class="sky-note" role="status"></p>`;
        const group = root.querySelector(".feelings");
        const journey = root.querySelector(".journey");
        const action = journey.querySelector("a");
        const save = journey.querySelector("button");
        const note = root.querySelector(".sky-note");
        let selected;
        function reset() {
            selected = null;
            save.textContent = "Add star to My Sky";
            journey.hidden = true;
            for (const btn of group.children) btn.setAttribute("aria-pressed", "false");
            note.textContent = privateMode ? "Privacy Mode is on. This check-in won’t be saved." :
                "Adding a star saves only this feeling and today’s date in this browser.";
        }
        Object.entries(moods).forEach(([mood, [color, prompt, label, url, article]]) => {
            const btn = document.createElement("button");
            btn.className = "feeling";
            btn.style.setProperty("--star", color);
            btn.textContent = mood;
            btn.onclick = () => {
                const deselect = selected === mood;
                reset();
                if (deselect) return;
                selected = mood;
                btn.setAttribute("aria-pressed", "true");
                journey.hidden = false;
                journey.querySelector("p").textContent = prompt;
                action.textContent = label;
                action.href = url;
                action.onclick = article ? event => {
                    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                    event.preventDefault();
                    navigate(url, { articleId: article });
                } : null;
                save.disabled = false;
            };
            group.append(btn);
        });
        save.onclick = () => {
            if (!selected || privateMode) return;
            const star = { id: itemId(), mood: selected, date: dateKey() };
            if (!storeItems(STARS, [...getStars(), star])) {
                note.textContent = "Couldn’t save this star. Check browser storage.";
                return;
            }
            save.disabled = true;
            save.textContent = "Star added";
            redraw?.(star.date.slice(0, 7), star.id);
            note.textContent = "Saved in this browser. ";
            const link = document.createElement("a");
            link.className = "sky-link";
            link.href = "sky.html#constellation";
            link.textContent = "View my constellation";
            note.append(link);
        };
        reset();
        onPrivacyChange(reset, cleanup);
        return reset;
    }

    function constellation(cleanup, toast, resetCheckIn) {
        const map = byId("starMap");
        const canvas = map.querySelector("canvas");
        const points = byId("starPoints");
        const month = byId("skyMonth");
        const chosen = byId("chosenStar");
        const downloadBtn = byId("downloadSky");
        let visible = [];

        function select(id) {
            chosen.value = id;
            for (const button of points.children) {
                button.setAttribute("aria-pressed", String(button.dataset.id === id));
            }
        }
        // Use the same drawing for the on-screen map and the downloaded PNG.
        // Each group of twelve stars follows a winding path with room for touch targets.
        function draw() {
            const ctx = canvas.getContext("2d");
            const height = Math.max(1, Math.ceil(visible.length / 12)) * 540;
            canvas.width = 1080;
            canvas.height = height;
            const background = ctx.createRadialGradient(320, 80, 10, 540, 320, 970);
            background.addColorStop(0, "#684438");
            background.addColorStop(.5, "#322127");
            background.addColorStop(1, "#171116");
            ctx.fillStyle = background;
            ctx.fillRect(0, 0, 1080, height);
            for (let i = 0; i < height; i++) {
                ctx.globalAlpha = .14 + (i % 7) * .085;
                ctx.fillStyle = "#ffeacd";
                ctx.beginPath();
                ctx.arc((i * 317.3) % 1080, (i * i * 37.25) % height, i % 13 ? 1 : 2, 0, 2 * Math.PI);
                ctx.fill();
            }
            ctx.globalAlpha = 1;
            const path = [[130,306],[330,120],[545,228],[702,84],[934,156],[827,325],
                [970,450],[643,420],[456,356],[290,469],[99,115],[545,62]];
            const positions = visible.map((star, i) => {
                const [x, y] = path[i % 12];
                const row = Math.floor(i / 12);
                return [row % 2 ? 1080 - x : x, y + row * 540];
            });
            ctx.beginPath();
            positions.forEach(([x, y]) => ctx.lineTo(x, y));
            ctx.strokeStyle = "rgba(255,238,208,.52)";
            ctx.lineWidth = 2;
            ctx.stroke();
            points.replaceChildren();
            visible.forEach((star, i) => {
                const [x, y] = positions[i];
                const color = moods[star.mood][0];
                const glow = ctx.createRadialGradient(x, y, 2, x, y, 66);
                glow.addColorStop(0, color);
                glow.addColorStop(1, color + "00");
                ctx.fillStyle = glow;
                ctx.fillRect(x - 66, y - 66, 132, 132);
                ctx.fillStyle = color;
                ctx.beginPath();
                ctx.moveTo(x, y - 33);
                ctx.quadraticCurveTo(x + 3, y - 4, x + 27, y);
                ctx.quadraticCurveTo(x + 3, y + 4, x, y + 33);
                ctx.quadraticCurveTo(x - 3, y + 4, x - 27, y);
                ctx.quadraticCurveTo(x - 3, y - 4, x, y - 33);
                ctx.fill();
                const point = document.createElement("button");
                point.style.left = x / 1080 * 100 + "%";
                point.style.top = y / height * 100 + "%";
                point.dataset.id = star.id;
                point.title = chosen.options[i].text;
                point.setAttribute("aria-label", point.title);
                point.onclick = () => select(star.id);
                points.append(point);
            });
        }
        function redraw(key = month.value, id = chosen.value) {
            const all = getStars();
            const current = dateKey().slice(0, 7);
            const months = [...new Set([current, ...all.map(s => s.date.slice(0, 7))])].sort().reverse();
            month.replaceChildren(...months.map(value => new Option(
                new Date(value + "-01T00:00:00").toLocaleDateString(undefined, { month: "long", year: "numeric" }), value
            )));
            month.value = months.includes(key) ? key : current;
            visible = all.filter(s => s.date.startsWith(month.value));
            chosen.replaceChildren(...visible.map((s, i) => new Option(
                `${i + 1} · ${s.mood} · ${formatDate(s.date)}`, s.id
            )));
            byId("emptySky").hidden = !!visible.length;
            byId("starDetails").hidden = !visible.length;
            downloadBtn.disabled = !visible.length;
            byId("resetSky").disabled = !all.length;
            draw();
            select(visible.find(s => s.id === id)?.id || visible.at(-1)?.id);
        }
        month.onchange = () => redraw();
        chosen.onchange = () => select(chosen.value);
        byId("deleteStar").onclick = () => {
            if (!confirm("Remove this star from your sky?")) return;
            if (!storeItems(STARS, getStars().filter(s => s.id !== chosen.value))) {
                return toast("Couldn’t remove this star.");
            }
            redraw();
            resetCheckIn();
            toast("Star removed.");
        };
        byId("resetSky").onclick = () => {
            if (!confirm("Remove all stars from every month? Letters and drafts will stay. This cannot be undone.")) return;
            if (!storeItems(STARS, [])) return toast("Couldn’t reset your sky.");
            redraw();
            resetCheckIn();
            toast("All stars removed.");
        };
        downloadBtn.onclick = () => canvas.toBlob(blob => download(blob, "my-sky-" + month.value + ".png"));
        onPrivacyChange(() => redraw(), cleanup);
        redraw();
        return redraw;
    }

    function openingDate(delay) {
        const date = new Date();
        if (delay === "custom") return byId("letterDate").value;
        if (delay === "month" || delay === "quarter") {
            const day = date.getDate();
            date.setDate(1);
            date.setMonth(date.getMonth() + (delay === "month" ? 1 : 3));
            const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
            date.setDate(Math.min(day, last));
        } else date.setDate(date.getDate() + Number(delay));
        return dateKey(date);
    }

    function letters(cleanup) {
        const form = byId("letterForm");
        const body = byId("letterText");
        const delay = byId("letterDelay");
        const custom = byId("letterDate");
        const status = byId("letterStatus");
        const list = byId("letterList");
        const mail = byId("mailPanel")
            ? initLetterMail({ form, body, status, cleanup, readItems, storeItems, isPrivate: () => privateMode })
            : null;
        const saveText = text => download(new Blob([text], { type: "text/plain;charset=utf-8" }), "future-me.txt");
        function getLetters() {
            return readItems(LETTERS).filter(l => typeof l.text === "string" && /^\d{4}-\d\d-\d\d$/.test(l.open));
        }

        function render() {
            list.replaceChildren();
            const today = dateKey();
            custom.min = openingDate("1");
            for (const letter of getLetters().sort((a, b) => a.open.localeCompare(b.open))) {
                const days = Math.round((Date.parse(letter.open) - Date.parse(today)) / 86400000);
                const row = document.createElement("article");
                row.className = "envelope";
                row.innerHTML = `<div class="sky-row sky-between">
                        <strong></strong>
                        <button class="sky-link remove-letter">Delete</button>
                    </div>`;
                row.querySelector("strong").textContent = days > 0
                    ? `Sealed until ${formatDate(letter.open)} · ${days} day${days === 1 ? "" : "s"} left`
                    : "Ready to open · " + formatDate(letter.open);
                if (days <= 0) {
                    const details = document.createElement("details");
                    details.innerHTML = '<summary>Open letter</summary><p></p><button class="sky-link">Download letter</button>';
                    details.querySelector("p").textContent = letter.text;
                    details.querySelector("button").onclick = () => saveText(letter.text);
                    row.append(details);
                }
                row.querySelector(".remove-letter").onclick = () => {
                    if (!confirm("Delete this letter permanently?")) return;
                    status.textContent = storeItems(LETTERS, getLetters().filter(l => l.id !== letter.id))
                        ? "Letter deleted." : "Couldn’t delete this letter.";
                    render();
                };
                list.append(row);
            }
        }
        function syncDate() {
            custom.hidden = delay.value !== "custom";
            custom.required = !custom.hidden;
            custom.disabled = custom.hidden;
        }
        delay.onchange = syncDate;
        form.onreset = () => {
            status.textContent = "";
            mail?.reset();
            requestAnimationFrame(syncDate);
        };
        byId("downloadDraft").onclick = () => {
            if (!body.value.trim()) return body.focus();
            saveText(body.value);
            status.textContent = "Check your downloads. This file stays on your device until you delete it.";
        };
        form.onsubmit = event => {
            event.preventDefault();
            if (privateMode) return;
            if (mail?.active()) return mail.submit();
            const open = openingDate(delay.value);
            if (!body.value.trim() || !open || open <= dateKey()) {
                status.textContent = "Write a letter and choose a future date.";
                return;
            }
            const letter = { id: itemId(), open, text: body.value };
            if (!storeItems(LETTERS, [...getLetters(), letter])) {
                status.textContent = "Couldn’t save this letter. Download a copy before leaving.";
                return;
            }
            form.reset();
            status.textContent = "Sealed until " + formatDate(open) + ".";
            render();
        };
        onPrivacyChange(() => { form.reset(); render(); }, cleanup);
        syncDate();
        render();
        let today = dateKey();
        const timer = setInterval(() => {
            if (today === dateKey()) return;
            today = dateKey();
            render();
        }, 30000);
        cleanup(() => clearInterval(timer));
        return render;
    }

    function candle(cleanup) {
        const room = byId("candleRoom");
        const sound = byId("candleAudio");
        const toggle = byId("audioToggle");
        const sync = () => {
            sound.textContent = toggle.getAttribute("aria-pressed") === "true" ? "Pause ambient sound" : "Play ambient sound";
        };
        const observer = new MutationObserver(sync);
        observer.observe(toggle, { attributes: true, attributeFilter: ["aria-pressed"] });
        sound.onclick = () => byId("audioPlayBtn").click();
        byId("lightCandle").onclick = () => {
            sync();
            byId("candleFor").textContent = byId("intention").value;
            room.showModal();
        };
        byId("extinguish").onclick = () => room.close();
        room.onclose = () => byId("intention").selectedIndex = 0;
        cleanup(() => { observer.disconnect(); room.close(); });
    }

    function watchItems(key, render, cleanup) {
        const refresh = event => {
            if (!event.key || event.key === key) render();
        };
        window.addEventListener("storage", refresh);
        cleanup(() => window.removeEventListener("storage", refresh));
    }

    function initPage(cleanup, toast, navigate) {
        document.querySelectorAll("[data-privacy]").forEach(el => el.onclick = openPrivacy);
        let redraw;
        const root = document.querySelector("[data-checkin]");
        const resetCheckIn = root && checkIn(root, navigate, (...args) => redraw?.(...args), cleanup);
        if (byId("starMap")) {
            redraw = constellation(cleanup, toast, resetCheckIn);
            watchItems(STARS, redraw, cleanup);
            candle(cleanup);
        }
        if (byId("letterForm")) watchItems(LETTERS, letters(cleanup), cleanup);
        showPrivacyState();
    }
    return { initPage, onPrivacyChange, isPrivate: () => privateMode };
})();
