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

    function esc(str) {
        return String(str ?? "").replace(/[&<>"']/g, (c) => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
        }[c]));
    }

    function fmtRent(n) {
        return `₹${Number(n || 0).toLocaleString("en-IN")}`;
    }

    async function loadSavedIds() {
        try {
            const res = await fetch("/api/saved", { credentials: "same-origin" });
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
        const btn = e.target.closest(".fav-btn");
        if (!btn) return;
        const propId = Number(btn.dataset.id);
        const currentlySaved = btn.classList.contains("saved");
        const res = await fetch(`/api/saved/${propId}`, {
            method: currentlySaved ? "DELETE" : "POST",
            credentials: "same-origin",
        });
        if (res.status === 401) {
            window.location.href = "/Pages/login.html";
            return;
        }
        if (res.status === 403) {
            window.location.href = "/Pages/subscription.html";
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

    await loadSavedIds();
    await loadProperties();
})();
