const expressForm = document.getElementById("expressForm");

// Supabase connection
const SUPABASE_URL = "https://jlnnpjkfvlygazxrmygy.supabase.co";
const SUPABASE_KEY = "sb_publishable_OlBOR0amyKx8LugDufoOeA_4M_aQPoM";

const supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY
);

if (expressForm) {
    expressForm.addEventListener("submit", async function (event) {
        event.preventDefault();

        const name = document.getElementById("name").value.trim();
        const email = document.getElementById("email").value.trim();
        const feeling = document.getElementById("feeling").value.trim();
        const story = document.getElementById("story").value.trim();

        if (!name || !feeling || !story) {
            alert("Please complete all required fields.");
            return;
        }

        const { error } = await supabaseClient
            .from("messages")
            .insert([
                {
                    name_alias: name,
                    email: email || null,
                    feeling: feeling,
                    story: story
                }
            ]);

        if (error) {
            console.error(error);
            alert("Something went wrong. Your message was not submitted.");
            return;
        }

        alert("Thank you for sharing your feelings. Your message has been received.");

        expressForm.reset();
    });
}