function showAuthMessage(el, text, isError = true) {
    if (!el) return;
    el.textContent = text;
    el.hidden = false;
    el.classList.toggle("is-error", isError);
    el.classList.toggle("is-success", !isError);
}

function clearAuthMessage(el) {
    if (!el) return;
    el.hidden = true;
    el.textContent = "";
    el.classList.remove("is-error", "is-success");
}

function extractApiError(data, fallback) {
    if (!data) return fallback;
    if (typeof data.detail === "string") return data.detail;
    if (Array.isArray(data.detail) && data.detail.length > 0) {
        return data.detail[0].msg || fallback;
    }
    return fallback;
}

async function apiPost(url, payload) {
    const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
        throw new Error(extractApiError(data, "Something went wrong. Please try again."));
    }
    return data;
}

function initRoleTabs(selectedRoleInput) {
    const roleTabs = document.querySelectorAll(".login-role-tab");
    roleTabs.forEach((tab) => {
        tab.addEventListener("click", () => {
            roleTabs.forEach((t) => {
                t.classList.remove("active");
                t.setAttribute("aria-selected", "false");
            });
            tab.classList.add("active");
            tab.setAttribute("aria-selected", "true");
            selectedRoleInput.value = tab.dataset.role;
        });
    });
}

function initPasswordToggles() {
    document.querySelectorAll(".password-eye-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            const targetId = btn.dataset.target || "loginPassword";
            const input = document.getElementById(targetId);
            if (!input) return;
            const isPassword = input.type === "password";
            input.type = isPassword ? "text" : "password";
            btn.setAttribute("aria-pressed", String(isPassword));
            btn.setAttribute("aria-label", isPassword ? "Hide password" : "Show password");
            const eyeOpen = btn.querySelector(".eye-open") || document.getElementById("eyeOpenIcon");
            const eyeOff = btn.querySelector(".eye-off") || document.getElementById("eyeOffIcon");
            if (eyeOpen) eyeOpen.hidden = isPassword;
            if (eyeOff) eyeOff.hidden = !isPassword;
        });
    });
}

function loadGisScript() {
    if (window.google?.accounts?.id) return Promise.resolve();
    return new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = "https://accounts.google.com/gsi/client";
        s.async = true;
        s.defer = true;
        s.onload = resolve;
        s.onerror = () => reject(new Error("Could not load Google Sign-In."));
        document.head.appendChild(s);
    });
}

async function initGoogleAuth({ wrapEl, fallbackBtn, mode, getRole, msgEl }) {
    let clientId = "";
    try {
        const res = await fetch("/auth/config", { credentials: "same-origin" });
        const cfg = res.ok ? await res.json() : null;
        clientId = cfg?.google_client_id || "";
    } catch {
        clientId = "";
    }

    if (!clientId) {
        fallbackBtn?.addEventListener("click", () => {
            showAuthMessage(
                msgEl,
                "Google Sign-In is not configured yet. Set GOOGLE_CLIENT_ID in Backend/.env.",
                true
            );
        });
        return;
    }

    try {
        await loadGisScript();
        window.google.accounts.id.initialize({
            client_id: clientId,
            callback: async (resp) => {
                clearAuthMessage(msgEl);
                try {
                    const data = await apiPost("/auth/google", {
                        credential: resp.credential,
                        mode,
                        role: getRole(),
                    });
                    window.location.href = data.user.redirect;
                } catch (err) {
                    showAuthMessage(msgEl, err.message, true);
                }
            },
        });
        if (wrapEl) {
            wrapEl.innerHTML = "";
            window.google.accounts.id.renderButton(wrapEl, {
                theme: "outline",
                size: "large",
                shape: "rectangular",
                text: mode === "register" ? "signup_with" : "continue_with",
                width: Math.min(354, wrapEl.offsetWidth || 354),
            });
        }
    } catch (err) {
        fallbackBtn?.addEventListener("click", () => showAuthMessage(msgEl, err.message, true));
    }
}
