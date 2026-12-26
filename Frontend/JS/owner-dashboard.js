(async function initOwnerDashboard() {
    const fetcher = (url) => (window.apiFetch || fetch)(url, { credentials: "same-origin" });
    const cards = document.querySelectorAll(".kpi-grid .kpi-card");

    try {
        const res = await fetcher("/api/owner/properties");
        if (res.ok) {
            const { properties = [] } = await res.json();
            const total = properties.length;
            const pending = properties.filter((p) => p.status === "pending").length;
            const approved = properties.filter((p) => p.status === "approved").length;
            if (cards[0]) {
                cards[0].querySelector(".kpi-value").textContent = String(total);
                cards[0].querySelector(".kpi-meta").textContent = `${approved} approved · ${pending} in review`;
            }
            if (cards[1]) {
                cards[1].querySelector(".kpi-value").textContent = String(pending);
            }
        }
    } catch {
        // Keep existing UI if API is unreachable
    }

    try {
        const res = await fetcher("/api/owner/enquiries");
        if (res.ok && cards[2]) {
            const { enquiries = [] } = await res.json();
            const openCount = enquiries.filter((e) => e.status === "open").length;
            cards[2].querySelector(".kpi-value").textContent = String(openCount);
        }
    } catch {
        // Keep existing UI if API is unreachable
    }

    try {
        const res = await fetcher("/api/owner/visits");
        if (res.ok && cards[3]) {
            const { visits = [] } = await res.json();
            const upcoming = visits.filter((v) =>
                v.status === "pending" || v.status === "accepted" || v.status === "rescheduled"
            ).length;
            cards[3].querySelector(".kpi-value").textContent = String(upcoming);
        }
    } catch {
        // Keep existing UI if API is unreachable
    }
})();
