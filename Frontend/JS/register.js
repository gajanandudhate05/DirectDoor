const selectedRoleInput = document.getElementById("selectedRole");
const registerForm = document.getElementById("registerForm");
const passwordInput = document.getElementById("registerPassword");
const confirmInput = document.getElementById("confirmPassword");
const msgEl = document.getElementById("authMessage");
const submitBtn = registerForm.querySelector('button[type="submit"]');

initRoleTabs(selectedRoleInput);
initPasswordToggles();

confirmInput.addEventListener("input", () => confirmInput.setCustomValidity(""));

registerForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearAuthMessage(msgEl);

    if (passwordInput.value !== confirmInput.value) {
        confirmInput.setCustomValidity("Passwords do not match.");
        confirmInput.reportValidity();
        return;
    }

    const phone = document.getElementById("registerPhone").value.replace(/\s+/g, "");
    const payload = {
        full_name: document.getElementById("fullName").value.trim(),
        email: document.getElementById("registerEmail").value.trim(),
        phone,
        password: passwordInput.value,
        role: selectedRoleInput.value,
    };

    submitBtn.disabled = true;
    const origText = submitBtn.textContent;
    submitBtn.textContent = "Creating account...";
    try {
        const data = await apiPost("/auth/register", payload);
        window.location.href = data.user.redirect;
    } catch (err) {
        showAuthMessage(msgEl, err.message, true);
    } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = origText;
    }
});

initGoogleAuth({
    wrapEl: document.getElementById("googleBtnWrap"),
    fallbackBtn: document.getElementById("googleRegisterBtn"),
    mode: "register",
    getRole: () => selectedRoleInput.value,
    msgEl,
});
