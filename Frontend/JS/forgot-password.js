(function initForgotPassword() {
    const params = new URLSearchParams(window.location.search);
    const token = (params.get("token") || "").trim();

    const heading = document.getElementById("resetHeading");
    const subtitle = document.getElementById("resetSubtitle");
    const requestForm = document.getElementById("requestResetForm");
    const resetForm = document.getElementById("resetPasswordForm");
    const requestMsg = document.getElementById("requestMessage");
    const resetMsg = document.getElementById("resetMessage");
    const devBox = document.getElementById("devResetBox");
    const devLink = document.getElementById("devResetLink");

    initPasswordToggles();

    if (token) {
        heading.textContent = "Set New Password";
        subtitle.textContent = "Choose a strong new password for your Direct Door account.";
        requestForm.hidden = true;
        requestForm.style.display = "none";
        resetForm.hidden = false;
        resetForm.style.display = "flex";
    } else {
        requestForm.hidden = false;
        requestForm.style.display = "flex";
        resetForm.hidden = true;
        resetForm.style.display = "none";
    }

    requestForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        clearAuthMessage(requestMsg);
        devBox.hidden = true;

        const email = document.getElementById("resetEmail").value.trim();
        const btn = requestForm.querySelector('button[type="submit"]');
        const origText = btn.textContent;
        btn.disabled = true;
        btn.textContent = "Sending...";

        try {
            const data = await apiPost("/auth/forgot-password", { email });
            showAuthMessage(requestMsg, data.message, false);
            if (
                typeof data.dev_reset_url === "string" &&
                data.dev_reset_url.startsWith("/Pages/forgot-password.html?token=")
            ) {
                devLink.href = data.dev_reset_url;
                devLink.textContent = window.location.origin + data.dev_reset_url;
                devBox.hidden = false;
            }
        } catch (err) {
            showAuthMessage(requestMsg, err.message, true);
        } finally {
            btn.disabled = false;
            btn.textContent = origText;
        }
    });

    resetForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        clearAuthMessage(resetMsg);

        if (!token) {
            showAuthMessage(resetMsg, "Please request a reset link first and open it to set a new password.", true);
            return;
        }

        const newPassword = document.getElementById("newPassword").value;
        const confirmPassword = document.getElementById("confirmPassword").value;
        if (newPassword !== confirmPassword) {
            showAuthMessage(resetMsg, "Passwords do not match.", true);
            return;
        }

        const btn = resetForm.querySelector('button[type="submit"]');
        const origText = btn.textContent;
        btn.disabled = true;
        btn.textContent = "Updating...";

        try {
            const data = await apiPost("/auth/reset-password", {
                token,
                new_password: newPassword,
            });
            showAuthMessage(resetMsg, data.message + " Redirecting to Sign In...", false);
            btn.disabled = true;
            setTimeout(() => {
                window.location.href = "login.html";
            }, 1500);
        } catch (err) {
            showAuthMessage(resetMsg, err.message, true);
            btn.disabled = false;
            btn.textContent = origText;
        }
    });
})();
