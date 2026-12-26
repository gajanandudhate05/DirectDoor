(async function initSession() {
    const scriptEl = document.currentScript;
    const allowedRoles = (scriptEl?.dataset.roles || "")
        .split(",")
        .map((r) => r.trim())
        .filter(Boolean);
    const isOptional = scriptEl?.dataset.optional === "true";

    async function apiFetch(url, options = {}) {
        const opts = { credentials: "same-origin", ...options };
        let res = await fetch(url, opts);
        if (res.status === 401) {
            const refreshed = await fetch("/auth/refresh", {
                method: "POST",
                credentials: "same-origin",
            });
            if (refreshed.ok) {
                res = await fetch(url, opts);
            }
        }
        return res;
    }

    window.apiFetch = apiFetch;

    async function fetchMe() {
        const res = await apiFetch("/auth/me");
        if (!res.ok) return null;
        const data = await res.json().catch(() => null);
        return data?.user || null;
    }

    function getInitials(name) {
        return (name || "U")
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((part) => part[0]?.toUpperCase() || "")
            .join("");
    }

    function applyUserProfile(user) {
        const initials = getInitials(user.full_name);
        document.querySelectorAll(".topbar-profile-name, .profile-name").forEach((el) => {
            el.textContent = user.full_name;
        });
        document.querySelectorAll(".user-avatar, .profile-avatar, .user-badge .avatar").forEach((el) => {
            el.textContent = initials;
            el.setAttribute("title", user.full_name);
        });
    }

    function bindLogoutLinks() {
        const selector = [
            ".sidebar-logout",
            ".nav-logout",
            ".logout-link",
            "a.logout",
            '.sidebar a[href="login.html"]',
        ].join(", ");

        document.querySelectorAll(selector).forEach((link) => {
            link.addEventListener("click", async (e) => {
                e.preventDefault();
                try {
                    await fetch("/auth/logout", {
                        method: "POST",
                        credentials: "same-origin",
                    });
                } finally {
                    window.location.href = "/Pages/login.html";
                }
            });
        });
    }

    let user = null;
    try {
        user = await fetchMe();
    } catch {
        user = null;
    }

    if (!user) {
        if (!isOptional) {
            window.location.href = "/Pages/login.html";
        }
        return;
    }

    if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
        window.location.href = user.redirect || "/Pages/login.html";
        return;
    }

    window.currentUser = user;
    applyUserProfile(user);
    bindLogoutLinks();
})();
