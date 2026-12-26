(async function initOwnerDashboard() {
    try {
        const fetcher = window.apiFetch || fetch;
        const res = await fetcher("/api/owner/properties", { credentials: "same-origin" });
        if (!res.ok) return;
        const { properties = [] } = await res.json();
        const total = properties.length;
        const pending = properties.filter((p) => p.status === "pending").length;
        const approved = properties.filter((p) => p.status === "approved").length;

        const cards = document.querySelectorAll(".kpi-grid .kpi-card");
        if (cards[0]) {
            cards[0].querySelector(".kpi-value").textContent = String(total);
            cards[0].querySelector(".kpi-meta").textContent = `${approved} approved · ${pending} in review`;
        }
        if (cards[1]) {
            cards[1].querySelector(".kpi-value").textContent = String(pending);
        }
    } catch {
        // Keep existing UI if API is unreachable
    }
})();
