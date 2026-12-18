
const roleButtons = document.querySelectorAll(".role-option");

const roleInput = document.getElementById("account-role");

const form = document.getElementById("registration-form");

const message = document.getElementById("form-message");


// Room Finder / Room Owner Selection

roleButtons.forEach((button) => {

    button.addEventListener("click", () => {

        roleButtons.forEach((item) => {
            item.classList.remove("active");
        });

        button.classList.add("active");

        roleInput.value = button.dataset.role;

    });

});


// Show / Hide Password

document.querySelectorAll("[data-toggle]").forEach((button) => {

    button.addEventListener("click", () => {

        const input = document.getElementById(button.dataset.toggle);

        if (input.type === "password") {

            input.type = "text";
            button.textContent = "Hide";

        } else {

            input.type = "password";
            button.textContent = "Show";

        }

    });

});


// Registration Form Validation

form.addEventListener("submit", (event) => {

    event.preventDefault();

    const password = document.getElementById("password").value;

    const confirmPassword =
        document.getElementById("confirm-password").value;


    // Check Password

    if (password !== confirmPassword) {

        message.textContent = "Passwords do not match!";

        message.style.color = "#991B1B";

        message.classList.add("visible");

        return;

    }


    // Successful frontend validation

    message.textContent =
        "Registration form validated successfully!";

    message.style.color = "#065F46";

    message.classList.add("visible");


    console.log("Account Role:", roleInput.value);

});


// Google Login Button

document.querySelector(".google-btn").addEventListener("click", () => {

    alert("Google OAuth integration is required.");

});
