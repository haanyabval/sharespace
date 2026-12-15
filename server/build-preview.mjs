// Produce a standalone, device-only version. Never copy the repository root.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const vercel = process.argv.includes("--vercel");
const output = vercel ? join(root, "dist") : mkdtempSync(join(tmpdir(), "sharespace-static-"));
const files = [
    "index.html", "about.html", "express.html", "confirmation.html", "read.html", "sky.html",
    "manifest.json", "sw.js", "css/style.css", "css/sky.css", "css/letter-mail.css",
    "js/main.js", "js/sky.js", "assets/background.jpg", "assets/sharespace-logo.svg",
    "assets/sharespace-logo.png"
];

for (const file of files) {
    let data = readFileSync(join(root, file));
    if (file.endsWith(".html")) {
        data = data.toString()
            .replace(/<script src="js\/letter-mail\.js"><\/script>/, "")
            .replace("<head>", '<head>\n    <meta name="robots" content="noindex">');
        if (file === "express.html") {
            data = data
                .replace(/<div class="letter-method sky-row" data-history>[\s\S]*?<\/div>/,
                    '<p class="sky-note" data-history>Email delivery is off for this preview. You can seal a letter on this device.</p>')
                .replace(/<fieldset id="mailPanel"[^>]*>[\s\S]*?<\/fieldset>/, "")
                .replace(/<div id="mailReceipts" data-history><\/div>/, "");
            if (!data.includes('id="localLetter"') || !data.includes("Email delivery is off") ||
                /mailPanel|letterEmail|name="delivery"|mailReceipts|requestCode|type=["']email["']/i.test(data)) {
                throw Error("Review the letter form before publishing the preview.");
            }
        }
    }
    if (file === "sw.js") {
        data = data.toString()
            .replace(/ *"\.\/js\/letter-mail\.js",\r?\n/, "")
            .replace("sharespace-v", "sharespace-preview-v");
    }
    if (typeof data === "string" && data.includes("js/letter-mail.js")) {
        throw Error("Unexpected mail script in " + file);
    }
    const target = join(output, file);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, data);
}
if (vercel) {
    // A previous build must never add unreviewed files to the published directory.
    const allowed = new Set(files.map(file => join(output, file)));
    for (const entry of readdirSync(output, { recursive: true, withFileTypes: true })) {
        if (entry.isDirectory()) continue;
        const file = join(entry.parentPath, entry.name);
        if (!entry.isFile() || !allowed.has(file)) throw Error("Unexpected preview file: " + entry.name);
    }
} else {
    writeFileSync(join(output, ".nojekyll"), "");
}
console.log(output);
