(async function initHomePage() {
    const FALLBACK_IMG = "https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=800&q=80";
    const grid = document.getElementById("featuredGrid");

    function esc(str) {
        return String(str ?? "").replace(/[&<>"']/g, (c) => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
        }[c]));
    }

    function fmtRent(n) {
        return `₹${Number(n || 0).toLocaleString("en-IN")}`;
    }

    if (grid) {
        try {
            const res = await fetch("/api/properties?sort=newest", { credentials: "same-origin" });
            if (res.ok) {
                const { properties = [] } = await res.json();
                const featured = properties.slice(0, 6);
                if (!featured.length) {
                    grid.innerHTML = `<div class="card" style="grid-column:1/-1;text-align:center;padding:36px 24px;">
                        <p class="text-muted">No approved listings yet. Check back soon!</p>
                    </div>`;
                } else {
                    grid.innerHTML = featured.map((p) => {
                        const tags = (p.facilities || []).slice(0, 3)
                            .map((f) => `<span class="facility-tag">${esc(f)}</span>`).join("");
                        return `
                            <article class="property-card">
                                <div class="property-img-wrap">
                                    <img src="${esc(p.image_url || FALLBACK_IMG)}" alt="${esc(p.title)}">
                                    <span class="verified-badge-overlay">✓ Verified</span>
                                </div>
                                <div class="property-body">
                                    <div class="property-price-row">
                                        <div class="property-rent">${fmtRent(p.rent_monthly)} <span>/ month</span></div>
                                        <div class="property-deposit">Deposit: ${fmtRent(p.deposit)}</div>
                                    </div>
                                    <h3 class="property-title">${esc(p.title)}</h3>
                                    <p class="property-locality">📍 ${esc(p.locality)}, ${esc(p.city)}</p>
                                    <div class="facility-tags">${tags}</div>
                                    <div class="property-card-footer">
                                        <a href="browse.html" class="btn btn-outline-primary btn-full">View in Browse</a>
                                    </div>
                                </div>
                            </article>`;
                    }).join("");
                }
            }
        } catch {
            grid.innerHTML = `<div class="card" style="grid-column:1/-1;text-align:center;padding:36px 24px;">
                <p class="text-muted">Unable to load featured listings right now.</p>
            </div>`;
        }
    }

    try {
        const res = await fetch("/api/plans", { credentials: "same-origin" });
        if (res.ok) {
            const { plans = [] } = await res.json();
            const free = plans.find((p) => p.code === "free");
            const paid = plans.find((p) => p.code === "paid");
            if (free) {
                const fn = document.getElementById("homeFreeTitle");
                const fp = document.getElementById("homeFreePrice");
                if (fn) fn.textContent = free.name;
                if (fp) fp.innerHTML = `₹${Math.round(free.price_paise / 100)} <span>/ forever</span>`;
            }
            if (paid) {
                const pn = document.getElementById("homePaidTitle");
                const pp = document.getElementById("homePaidPrice");
                if (pn) pn.textContent = paid.name;
                if (pp) pp.innerHTML = `₹${Math.round(paid.price_paise / 100)} <span>/ ${paid.duration_days} days</span>`;
            }
        }
    } catch {
        // Keep fallback copy if API is unreachable
    }
})();
