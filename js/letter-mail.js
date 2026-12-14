"use strict";

// The letter service runs on the same origin. Leave the local-only form usable offline.
function initLetterMail({ form, body, status, cleanup, readItems, storeItems, isPrivate }) {
    const byId = id => document.getElementById(id);
    const receiptsKey = "sharespace_delivery_receipts";
    const panel = byId("mailPanel");
    const local = byId("localLetter");
    const email = byId("letterEmail");
    const date = byId("mailDate");
    const time = byId("mailTime");
    const zone = byId("mailZone");
    const offset = byId("mailOffset");
    const request = byId("requestCode");
    const code = byId("letterCode");
    const seal = byId("sealLetter");
    const receipts = byId("mailReceipts");
    const summary = byId("mailSummary");
    let demo, challenge, due, choices = [];
    let generation = 0, revision = 0, receiptView = 0;
    let busy = false;
    const timers = new Set();
    const active = () => !panel.disabled && !isPrivate();

    async function api(action, data = {}) {
        let response, result;
        try {
            response = await fetch("./api/letters/" + action, {
                method: "POST", cache: "no-store",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(data), signal: AbortSignal.timeout(22000)
            });
            result = await response.json();
        } catch {
            throw Error("Letter service unavailable. Check your connection or keep the letter on this device.");
        }
        if (!response.ok) {
            const error = Error(result.error || "Couldn’t complete that request.");
            error.status = response.status;
            throw error;
        }
        return result;
    }

    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    const zones = new Set([detected, "UTC", ...(Intl.supportedValuesOf?.("timeZone") || [])]);
    for (const name of zones) zone.add(new Option(name.replaceAll("_", " "), name, name === detected, name === detected));
    function describe(at, tz) {
        return new Intl.DateTimeFormat(undefined, { timeZone: tz, year: "numeric", month: "short",
            day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "longOffset" }).format(at)
            + " · " + tz;
    }
    const selection = () => ({ date: date.value, time: time.value, zone: zone.value });

    function controls() {
        request.disabled = busy || demo === undefined || !due;
        seal.disabled = active() && (busy || !challenge || !due);
        seal.textContent = !active() ? "Seal letter" : demo ? "Verify & schedule test" : "Verify & schedule";
    }
    function chooseTime() {
        due = choices.length === 1 ? choices[0] : Number(offset.value) || null;
        summary.textContent = due ? "Send at " + describe(due, zone.value)
            : "Choose the first or second occurrence.";
        controls();
    }
    async function resolveSelection() {
        const id = ++revision;
        due = null;
        choices = [];
        controls();
        offset.required = false;
        byId("repeatTime").hidden = true;
        summary.textContent = "";
        if (!active() || !date.value || !time.value || !zone.value) return;
        try {
            const result = await api("times", selection());
            if (id !== revision || !active()) return;
            choices = result.options;
            if (choices.every(at => at <= result.now)) throw Error("Choose a future time.");
            if (choices.length > 1) {
                offset.replaceChildren(new Option("Select a time", ""));
                choices.forEach((at, index) => {
                    const offsetName = new Intl.DateTimeFormat("en", { timeZone: zone.value, timeZoneName: "longOffset" })
                        .formatToParts(at).find(part => part.type === "timeZoneName").value;
                    const item = new Option((index ? "Second" : "First") + " · " + offsetName, at);
                    item.disabled = at <= result.now;
                    offset.add(item);
                });
                offset.required = true;
                byId("repeatTime").hidden = false;
            }
            chooseTime();
        } catch (error) {
            if (id === revision) summary.textContent = error.message;
        }
    }
    offset.onchange = chooseTime;
    for (const field of [date, time, zone]) field.oninput = resolveSelection;

    function clearCode() {
        code.disabled = true;
        code.value = "";
        challenge = null;
        byId("verifyLetter").hidden = true;
        byId("codeHint").textContent = "";
        controls();
    }
    email.oninput = () => {
        clearCode();
        status.textContent = "";
    };

    async function switchMode(enabled) {
        const view = ++generation;
        ++revision;
        demo = undefined;
        busy = false;
        due = null;
        local.hidden = local.disabled = enabled;
        panel.hidden = panel.disabled = !enabled;
        status.textContent = "";
        clearCode();
        if (!enabled) return;
        if (!date.value) {
            const tomorrow = new Date();
            tomorrow.setDate(tomorrow.getDate() + 1);
            date.value = [tomorrow.getFullYear(), tomorrow.getMonth() + 1, tomorrow.getDate()]
                .map(n => String(n).padStart(2, "0")).join("-");
        }
        const mode = byId("mailMode");
        mode.textContent = "Checking delivery options…";
        try {
            const options = await api("options");
            if (generation !== view || !active()) return;
            demo = options.demo;
            mode.textContent = demo
                ? "Test inbox · Use sample details. No real emails will be sent. Test letters stay available for 24 hours after the simulated send."
                : options.ownerTest
                ? "Real email test · Only your Resend account address can receive codes and letters."
                : "Verify your own email to schedule a letter. We’ll send at your chosen time. Inbox arrival can vary.";
            request.textContent = demo ? "Get test code" : "Send verification code";
            resolveSelection();
        } catch (error) {
            if (generation === view) mode.textContent = error.message;
        }
    }
    form.querySelectorAll('[name="delivery"]').forEach(radio => {
        radio.onchange = () => switchMode(radio.value === "email");
    });

    request.onclick = async () => {
        if (!active() || busy || !email.reportValidity()) return;
        const view = generation;
        const address = email.value.trim();
        busy = true;
        status.textContent = "Requesting a code…";
        controls();
        try {
            const result = await api("code", { email: address });
            if (view !== generation || address !== email.value.trim() || !active()) return;
            challenge = result.challenge;
            code.disabled = false;
            byId("verifyLetter").hidden = false;
            byId("codeHint").textContent = (demo ? "Test inbox · Code " + result.testCode :
                "Check your inbox for a six-digit code.") + " Expires in 10 minutes.";
            request.textContent = demo ? "Get another test code" : "Resend code";
            status.textContent = "";
            code.focus();
        } catch (error) {
            if (view === generation) status.textContent = error.message;
        } finally {
            if (view === generation) { busy = false; controls(); }
        }
    };

    async function submit() {
        if (!active() || busy || !challenge || !due) return;
        if (!body.value.trim()) return body.focus();
        const view = generation;
        const data = { ...selection(), due, challenge, code: code.value, email: email.value.trim(), text: body.value };
        const label = describe(due, data.zone);
        busy = true;
        controls();
        status.textContent = "Verifying and scheduling…";
        const locked = [...form.elements].filter(el => !el.disabled && el.tagName !== "FIELDSET");
        locked.forEach(el => el.disabled = true);
        try {
            const result = await api("schedule", data);
            const receipt = { id: result.receipt, due: result.due, label, demo: result.demo };
            const saved = storeItems(receiptsKey, [receipt, ...readItems(receiptsKey)]);
            if (view !== generation || !active()) return;
            form.reset();
            status.textContent = (result.demo ? "Test scheduled · " : "Email scheduled · ") + label +
                (saved ? "" : ". Receipt storage was blocked. Delivery is scheduled, but the cancel control couldn’t be saved.");
        } catch (error) {
            if (view === generation) status.textContent = error.message;
        } finally {
            locked.forEach(el => el.disabled = false);
            if (!challenge) code.disabled = true;
            busy = false;
            controls();
        }
    }

    function showReceipts() {
        timers.forEach(clearTimeout);
        timers.clear();
        const view = ++receiptView;
        receipts.replaceChildren();
        if (isPrivate()) return;
        const items = readItems(receiptsKey);
        for (const item of items) {
            const row = document.createElement("article");
            row.className = "envelope";
            row.innerHTML = '<strong></strong><p role="status"></p><div class="sky-row"><button class="sky-link" hidden>Cancel delivery</button><button class="sky-link">Check status</button></div>';
            const [cancel, check] = row.querySelectorAll("button");
            row.querySelector("strong").textContent = (item.demo ? "Test inbox · " : "Email · ") + item.label;
            const message = row.querySelector("p");
            receipts.append(row);
            let timer;
            const update = async action => {
                clearTimeout(timer);
                timers.delete(timer);
                check.disabled = cancel.disabled = true;
                try {
                    const info = await api(action, { receipt: item.id });
                    if (view !== receiptView) return;
                    const states = {
                        queued: info.canCancel ? "Scheduled" : "Retry pending",
                        sending: "Sending…", cancelled: "Cancelled", accepted: "Accepted by Resend. Delivery unconfirmed.",
                        delivered: "Delivered to the receiving mail server.", delayed: "Delivery delayed by the receiving server.",
                        bounced: "The receiving server rejected this email.", suppressed: "Resend suppressed this email.",
                        complained: "The recipient reported this email as spam.",
                        failed: "Delivery could not be confirmed.", simulated: "Test delivered · No real email sent."
                    };
                    message.textContent = states[info.state];
                    cancel.hidden = !info.canCancel;
                    if (info.state === "simulated" && !row.querySelector("details")) {
                        const details = document.createElement("details");
                        details.innerHTML = "<summary>Read test letter</summary><p></p>";
                        details.querySelector("p").textContent = info.preview;
                        row.append(details);
                    }
                    if (["queued", "sending"].includes(info.state)) {
                        const delay = Math.max(5000, Math.min(86400000, info.due - Date.now() + 1500));
                        timer = setTimeout(() => { if (view === receiptView) update("status"); }, delay);
                        timers.add(timer);
                    }
                } catch (error) {
                    if (view !== receiptView) return;
                    if (error.status === 404) {
                        storeItems(receiptsKey, readItems(receiptsKey).filter(row => row.id !== item.id));
                        row.remove();
                    } else message.textContent = error.message;
                }
                finally { check.disabled = cancel.disabled = false; }
            };
            cancel.onclick = () => {
                if (confirm("Cancel this scheduled delivery and delete the queued letter?")) update("cancel");
            };
            check.onclick = () => update("status");
            update("status");
        }
    }
    function onStorage(e) {
        if (!e.key || e.key === receiptsKey) showReceipts();
    }
    window.addEventListener("storage", onStorage);
    cleanup(() => {
        ++generation;
        ++revision;
        ++receiptView;
        timers.forEach(clearTimeout);
        window.removeEventListener("storage", onStorage);
    });
    showReceipts();
    return { active, submit, reset() { switchMode(false); showReceipts(); } };
}
