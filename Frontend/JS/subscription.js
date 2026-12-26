(async function initSubscriptionPage() {
    const activeName = document.getElementById("activePlanName");
    const activeSub = document.getElementById("activePlanSub");
    const freeBtn = document.getElementById("freePlanBtn");
    const paidBtn = document.getElementById("activatePaidBtn");
    const notice = document.getElementById("planNotice");

    function showNotice(text) {
        if (notice) notice.textContent = text;
    }

    try {
        const res = await fetch("/api/plans", { credentials: "same-origin" });
        if (res.ok) {
            const { plans } = await res.json();
            const free = plans.find((p) => p.code === "free");
            const paid = plans.find((p) => p.code === "paid");
            if (free) {
                document.getElementById("freePlanTitle").textContent = free.name;
                document.getElementById("freePlanPrice").textContent = `₹${Math.round(free.price_paise / 100)}`;
            }
            if (paid) {
                document.getElementById("paidPlanTitle").textContent = paid.name;
                document.getElementById("paidPlanPrice").textContent = `₹${Math.round(paid.price_paise / 100)}`;
                document.getElementById("paidPlanDuration").textContent = `${paid.duration_days} Days · One-Time Payment`;
            }
        }
    } catch {
        // Keep fallback copy if API is offline
    }

    try {
        const res = await fetch("/api/subscriptions/me", { credentials: "same-origin" });
        if (res.ok) {
            const data = await res.json();
            if (data.is_paid && data.active_plan) {
                const rawExp = String(data.active_plan.expires_at);
                const exp = new Date(rawExp.endsWith("Z") ? rawExp : `${rawExp}Z`).toLocaleDateString();
                activeName.textContent = `Current Active Plan: ${data.active_plan.name}`;
                activeSub.textContent = `Active until ${exp} (UTC verified)`;
                freeBtn.textContent = "Included";
                paidBtn.textContent = "Extend Plan →";
            }
        }
    } catch {
        // Leave default Free state
    }

    paidBtn?.addEventListener("click", async () => {
        paidBtn.disabled = true;
        try {
            const res = await fetch("/api/subscriptions/checkout", {
                method: "POST",
                credentials: "same-origin",
            });
            if (res.status === 401) {
                window.location.href = "/Pages/login.html";
                return;
            }
            const data = await res.json().catch(() => null);
            if (!res.ok) {
                showNotice(data?.detail || "Could not start checkout. Please try again.");
                return;
            }
            const rupees = Math.round(data.amount_paise / 100);
            showNotice(`Order ${data.order_id} created for ₹${rupees}. Connect your payment gateway to complete activation via /api/subscriptions/webhook.`);
        } catch {
            showNotice("Network error. Please try again.");
        } finally {
            paidBtn.disabled = false;
        }
    });
})();
