(async function initBrowse() {
    const FALLBACK_IMG = "https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=800&q=80";
    const filterForm = document.getElementById("filterForm");
    const resetBtn = document.getElementById("resetFiltersBtn");
    const sortSelect = document.getElementById("sortSelect");
    const resultsCount = document.getElementById("resultsCount");
    const grid = document.getElementById("propertyGrid");
    const localityInput = document.getElementById("filterLocality");
    const typeSelect = document.getElementById("filterType");
    const rentSelect = document.getElementById("filterRent");

    let savedIds = new Set();
    let isLoggedIn = false;
    let canViewDetails = false;

    const fetcher = (url, opts) => (window.apiFetch || fetch)(url, { credentials: "same-origin", ...opts });

    function showUpgradeModal(reason = "View full property details, exact address, owner contact, save favourites, book visits & get Complete Rental Assistance.") {
        let modal = document.getElementById("upgradeModal");
        if (!modal) {
            modal = document.createElement("div");
            modal.id = "upgradeModal";
            modal.setAttribute("role", "dialog");
            modal.setAttribute("aria-modal", "true");
            modal.setAttribute("aria-labelledby", "upgradeModalTitle");
            modal.style.cssText = "position:fixed;inset:0;background:rgba(15,23,42,0.55);display:flex;align-items:center;justify-content:center;padding:20px;z-index:2000;";
            modal.innerHTML = `
                <div style="background:#fff;border-radius:14px;max-width:440px;width:100%;padding:28px;box-shadow:0 20px 50px rgba(15,23,42,0.25);text-align:center;">
                    <div style="display:inline-flex;align-items:center;justify-content:center;width:48px;height:48px;border-radius:12px;background:#EFF6FF;color:#1E3A8A;margin-bottom:14px;font-size:22px;">🔒</div>
                    <h2 id="upgradeModalTitle" style="font-size:1.25rem;font-weight:700;color:#0F172A;margin-bottom:8px;">Upgrade to Direct Door Plus</h2>
                    <p id="upgradeModalMsg" style="color:#64748B;font-size:0.92rem;line-height:1.55;margin-bottom:20px;"></p>
                    <div style="display:flex;flex-direction:column;gap:10px;">
                        <a id="upgradeModalCta" href="subscription.html" class="btn btn-primary btn-full">Upgrade Plan →</a>
                        <a id="upgradeModalLogin" href="login.html" class="btn btn-outline btn-full" hidden>Sign In</a>
                        <button type="button" id="upgradeModalClose" style="background:none;border:none;color:#64748B;font-size:0.9rem;cursor:pointer;padding:6px;">Maybe Later</button>
                    </div>
                </div>`;
            document.body.appendChild(modal);
            modal.addEventListener("click", (e) => {
                if (e.target === modal || e.target.id === "upgradeModalClose") modal.style.display = "none";
            });
            document.addEventListener("keydown", (e) => {
                if (e.key === "Escape") modal.style.display = "none";
            });
        }
        modal.querySelector("#upgradeModalMsg").textContent = reason;
        const cta = modal.querySelector("#upgradeModalCta");
        const loginLink = modal.querySelector("#upgradeModalLogin");
        if (isLoggedIn) {
            cta.style.display = "inline-flex";
            loginLink.style.display = "none";
        } else {
            cta.style.display = "none";
            loginLink.style.display = "inline-flex";
        }
        modal.style.display = "flex";
    }

    function esc(str) {
        return String(str ?? "").replace(/[&<>"']/g, (c) => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
        }[c]));
    }

    function fmtRent(n) {
        return `₹${Number(n || 0).toLocaleString("en-IN")}`;
    }

    async function loadAccessAndSaved() {
        try {
            const subRes = await fetcher("/api/subscriptions/me");
            if (subRes.ok) {
                isLoggedIn = true;
                const sub = await subRes.json();
                canViewDetails = Boolean(sub.is_paid || sub.role === "owner" || sub.role === "admin");
            }
        } catch {
            isLoggedIn = false;
            canViewDetails = false;
        }
        if (!canViewDetails) {
            savedIds = new Set();
            return;
        }
        try {
            const res = await fetcher("/api/saved");
            if (res.ok) {
                const data = await res.json();
                savedIds = new Set((data.properties || []).map((p) => p.id));
            }
        } catch {
            savedIds = new Set();
        }
    }

    function renderCard(p) {
        const isSaved = savedIds.has(p.id);
        const tags = (p.facilities || []).slice(0, 3)
            .map((f) => `<span class="facility-tag">${esc(f)}</span>`).join("");
        const img = esc(p.image_url || FALLBACK_IMG);
        return `
            <article class="property-card" data-id="${p.id}">
                <div class="property-img-wrap">
                    <img src="${img}" alt="${esc(p.title)}">
                    <span class="verified-badge-overlay">✓ Verified</span>
                    <button type="button" class="fav-btn${isSaved ? " saved" : ""}" data-id="${p.id}"
                        aria-label="${isSaved ? "Remove from Saved" : "Save Property"}" aria-pressed="${isSaved}">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
                        </svg>
                    </button>
                </div>
                <div class="property-body">
                    <div class="property-price-row">
                        <div class="property-rent">${fmtRent(p.rent_monthly)} <span>/ month</span></div>
                        <div class="property-deposit">Deposit: ${fmtRent(p.deposit)}</div>
                    </div>
                    <h2 class="property-title">${esc(p.title)}</h2>
                    <p class="property-locality">📍 ${esc(p.locality)}, ${esc(p.city)}</p>
                    <div class="facility-tags">${tags}</div>
                    <div class="property-card-footer">
                        <a href="property-details.html?id=${p.id}" class="btn btn-outline-primary btn-full">View Details</a>
                    </div>
                </div>
            </article>`;
    }

    async function loadProperties() {
        const params = new URLSearchParams();
        const loc = localityInput.value.trim();
        if (loc) params.set("locality", loc);
        if (typeSelect.value && typeSelect.value !== "all") params.set("property_type", typeSelect.value);
        if (rentSelect.value) params.set("max_rent", rentSelect.value);
        const facs = Array.from(filterForm.querySelectorAll('input[name="facilities"]:checked')).map((c) => c.value);
        if (facs.length) params.set("facilities", facs.join(","));
        params.set("sort", sortSelect.value === "rent-asc" ? "rent_asc" : "newest");

        try {
            const res = await fetch(`/api/properties?${params.toString()}`, { credentials: "same-origin" });
            if (!res.ok) throw new Error("Failed");
            const data = await res.json();
            const list = data.properties || [];
            resultsCount.textContent = `Showing ${list.length} Approved Rental ${list.length === 1 ? "Property" : "Properties"}`;
            if (!list.length) {
                grid.innerHTML = `<div class="card" style="grid-column:1/-1;text-align:center;padding:40px 24px;">
                    <h3>No matching properties found</h3>
                    <p class="text-muted">Try clearing filters or check back after owners add approved listings.</p>
                </div>`;
                return;
            }
            grid.innerHTML = list.map(renderCard).join("");
        } catch {
            resultsCount.textContent = "Unable to load properties right now";
        }
    }

    grid.addEventListener("click", async (e) => {
        const detailsLink = e.target.closest('a[href^="property-details.html"]');
        if (detailsLink && !canViewDetails) {
            e.preventDefault();
            showUpgradeModal(
                isLoggedIn
                    ? "Basic (Free) shows search results only. Upgrade to Direct Door Plus to open full property details, view owner contact, save favourites, book visits & get Complete Rental Assistance."
                    : "Sign in and upgrade to Direct Door Plus to view full property details, owner contact, save favourites & book visits."
            );
            return;
        }
        const btn = e.target.closest(".fav-btn");
        if (!btn) return;
        const propId = Number(btn.dataset.id);
        const currentlySaved = btn.classList.contains("saved");
        const res = await fetcher(`/api/saved/${propId}`, {
            method: currentlySaved ? "DELETE" : "POST",
        });
        if (res.status === 401 || res.status === 403) {
            showUpgradeModal(
                res.status === 401
                    ? "Sign in and upgrade to Direct Door Plus to save favourite properties."
                    : "Saving favourite properties requires Direct Door Plus. Basic (Free) shows search results only."
            );
            return;
        }
        if (res.ok) {
            const next = !currentlySaved;
            btn.classList.toggle("saved", next);
            btn.setAttribute("aria-pressed", String(next));
            if (next) savedIds.add(propId);
            else savedIds.delete(propId);
        }
    });

    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get("locality")) localityInput.value = urlParams.get("locality");
    if (urlParams.get("type")) typeSelect.value = urlParams.get("type");
    if (urlParams.get("max_rent")) rentSelect.value = urlParams.get("max_rent");

    filterForm.addEventListener("submit", (e) => {
        e.preventDefault();
        loadProperties();
    });
    resetBtn.addEventListener("click", () => setTimeout(loadProperties, 0));
    sortSelect.addEventListener("change", loadProperties);

    await loadAccessAndSaved();
    await loadProperties();
})();
