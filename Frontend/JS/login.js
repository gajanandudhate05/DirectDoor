const selectedRoleInput = document.getElementById("selectedRole");
const loginForm = document.getElementById("loginForm");
const msgEl = document.getElementById("authMessage");
const submitBtn = loginForm.querySelector('button[type="submit"]');

initRoleTabs(selectedRoleInput);
initPasswordToggles();

loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearAuthMessage(msgEl);

    const payload = {
        email: document.getElementById("loginEmail").value.trim(),
        password: document.getElementById("loginPassword").value,
        role: selectedRoleInput.value,
    };

    submitBtn.disabled = true;
    const origText = submitBtn.textContent;
    submitBtn.textContent = "Signing in...";
    try {
        const data = await apiPost("/auth/login", payload);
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
    fallbackBtn: document.getElementById("googleSignInBtn"),
    mode: "login",
    getRole: () => selectedRoleInput.value,
    msgEl,
});
