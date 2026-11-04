const expressForm = document.getElementById("expressForm");

// ---- Google Form settings (paste your real values here) ----
const FORM_ID = "1FAIpQLScw_HobVqnDGxDxt295igiwnSaSaPf4nS-jdohChz7xPDLIJw"; const FORM_URL = `https://docs.google.com/forms/d/e/${FORM_ID}/formResponse`;
const ENTRY = {
    name: "entry.1447296113",
    email: "entry.2606285",
    feeling: "entry.1169652296",
    story: "entry.751107227"
};
// ------------------------------------------------------------

const LIMITS = { name: 50, email: 100, feeling: 100, story: 2000 };

if (expressForm) {
    expressForm.addEventListener("submit", async function (event) {
        event.preventDefault();

        // Honeypot: real visitors never fill this hidden field
        if (document.getElementById("website").value) return;

        const name = document.getElementById("name").value.trim();
        const email = document.getElementById("email").value.trim();
        const feeling = document.getElementById("feeling").value.trim();
        const story = document.getElementById("story").value.trim();

        if (!name || !feeling || !story) {
            alert("Please complete all required fields.");
            return;
        }

        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            alert("Please enter a valid email address, or leave it blank.");
            return;
        }

        if (name.length > LIMITS.name || email.length > LIMITS.email ||
            feeling.length > LIMITS.feeling || story.length > LIMITS.story) {
            alert("One of your answers is too long. Please shorten it.");
            return;
        }

        const submitButton = expressForm.querySelector("button[type='submit']");
        submitButton.disabled = true;

        const body = new URLSearchParams();
        body.append(ENTRY.name, name);
        body.append(ENTRY.email, email);
        body.append(ENTRY.feeling, feeling);
        body.append(ENTRY.story, story);

        try {
            const iframe = document.createElement("iframe");
            iframe.name = "hidden_iframe";
            iframe.style.display = "none";
            document.body.appendChild(iframe);

            const form = document.createElement("form");
            form.action = FORM_URL;
            form.method = "POST";
            form.target = "hidden_iframe";

            const fields = {
                [ENTRY.name]: name,
                [ENTRY.email]: email,
                [ENTRY.feeling]: feeling,
                [ENTRY.story]: story
            };

            for (const key in fields) {
                const input = document.createElement("input");
                input.type = "hidden";
                input.name = key;
                input.value = fields[key];
                form.appendChild(input);
            }

            document.body.appendChild(form);
            form.submit();

            setTimeout(() => {
                window.location.href = "confirmation.html";
            }, 1200);
        } catch (error) {
            console.error(error);
            alert("Something went wrong. Your message was not submitted.");
            submitButton.disabled = false;
        }
    });
}