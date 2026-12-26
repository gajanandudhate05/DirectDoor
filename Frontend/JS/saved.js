(async function initSavedProperties() {
    const FALLBACK_IMG = "https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=800&q=80";
    const grid = document.querySelector("#saved-favourites .property-grid");
    const countEl = document.getElementById("savedCountValue");
    if (!grid) return;

    function esc(str) {
        return String(str ?? "").replace(/[&<>"']/g, (c) => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
        }[c]));
    }

    function fmtRent(n) {
        return `₹${Number(n || 0).toLocaleString("en-IN")}`;
    }

    function updateCount(n) {
        if (countEl) countEl.textContent = String(n);
    }

    function renderCard(p) {
        return `
            <article class="property-card" data-id="${p.id}">
                <div class="property-img-wrap">
                    <img src="${esc(p.image_url || FALLBACK_IMG)}" alt="${esc(p.title)}">
                    <span class="verified-badge-overlay">✓ Verified</span>
                    <button type="button" class="fav-btn saved" data-id="${p.id}"
                        aria-label="Remove from Saved Properties" aria-pressed="true">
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
                    <h3 class="property-title">${esc(p.title)}</h3>
                    <p class="property-locality">📍 ${esc(p.locality)}, ${esc(p.city)}</p>
                    <div class="property-card-footer">
                        <a href="property-details.html?id=${p.id}" class="btn btn-outline-primary btn-full">View Details</a>
                    </div>
                </div>
            </article>`;
    }

    try {
        const res = await fetch("/api/saved", { credentials: "same-origin" });
        if (res.status === 401) return; // session.js handles redirect
        if (res.status === 403) {
            updateCount(0);
            grid.innerHTML = `<div class="card" style="grid-column:1/-1;text-align:center;padding:40px 24px;">
                <h3>Saved Properties requires Direct Door Plus</h3>
                <p class="text-muted" style="margin:8px 0 16px;">Basic (Free) shows search results only. Upgrade to shortlist properties, contact owners &amp; book visits.</p>
                <a href="subscription.html" class="btn btn-primary">View Plans →</a>
            </div>`;
            return;
        }
        if (!res.ok) throw new Error("Failed");
        const { properties = [] } = await res.json();
        updateCount(properties.length);
        if (!properties.length) {
            grid.innerHTML = `<div class="card" style="grid-column:1/-1;text-align:center;padding:40px 24px;">
                <h3>No saved properties yet</h3>
                <p class="text-muted" style="margin:8px 0 16px;">Tap the heart icon on any listing in Browse Rentals to save it here.</p>
                <a href="browse.html" class="btn btn-outline-primary">Browse Rentals →</a>
            </div>`;
            return;
        }
        grid.innerHTML = properties.map(renderCard).join("");
    } catch {
        updateCount(0);
    }

    grid.addEventListener("click", async (e) => {
        const btn = e.target.closest(".fav-btn");
        if (!btn) return;
        const propId = btn.dataset.id;
        const res = await fetch(`/api/saved/${encodeURIComponent(propId)}`, {
            method: "DELETE",
            credentials: "same-origin",
        });
        if (res.ok) {
            btn.closest(".property-card")?.remove();
            const remaining = grid.querySelectorAll(".property-card").length;
            updateCount(remaining);
            if (remaining === 0) {
                grid.innerHTML = `<div class="card" style="grid-column:1/-1;text-align:center;padding:40px 24px;">
                    <h3>No saved properties yet</h3>
                    <a href="browse.html" class="btn btn-outline-primary" style="margin-top:12px;">Browse Rentals →</a>
                </div>`;
            }
        }
    });
})();
