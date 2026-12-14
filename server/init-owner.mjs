// Write only when absent. This key must remain stable for pending test letters.
import { writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

try {
    writeFileSync(new URL("../.env.local", import.meta.url), [
        "# Local owner test only. Keep this file private and out of Git.",
        "# Paste the sending-only key from https://resend.com/api-keys here.",
        "RESEND_API_KEY=",
        "# Enter the email address used to sign in to Resend.",
        "RESEND_TEST_TO=",
        "# Local encryption key. Keep unchanged. Generate a separate key for production.",
        "LETTER_KEY=" + randomBytes(32).toString("hex"),
        ""
    ].join("\n"), { flag: "wx", mode: 0o600 });
    console.log("Created .env.local. Fill in RESEND_API_KEY and RESEND_TEST_TO.");
} catch (error) {
    if (error.code !== "EEXIST") throw error;
    console.log(".env.local already exists. No change made.");
}
