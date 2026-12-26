(async function initSubscriptionPage() {
    const activeName = document.getElementById("activePlanName");
    const activeSub = document.getElementById("activePlanSub");
    const freeBtn = document.getElementById("freePlanBtn");
    const paidBtn = document.getElementById("activatePaidBtn");
    const notice = document.getElementById("planNotice");

    const api = (url, opts) => (window.apiFetch || fetch)(url, { credentials: "same-origin", ...opts });

    function showNotice(text) {
        if (notice) notice.textContent = text;
    }

    async function loadPlans() {
        try {
            const res = await api("/api/plans");
            if (!res.ok) return;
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
        } catch {
            // Keep fallback copy if API is offline
        }
    }

    async function loadSubscriptionStatus() {
        try {
            const res = await api("/api/subscriptions/me");
            if (!res.ok) return;
            const data = await res.json();
            if (data.is_paid && data.active_plan) {
                const rawExp = String(data.active_plan.expires_at);
                const exp = new Date(rawExp.endsWith("Z") ? rawExp : `${rawExp}Z`).toLocaleDateString();
                activeName.textContent = `Current Active Plan: ${data.active_plan.name}`;
                activeSub.textContent = `Active until ${exp} (UTC verified)`;
                freeBtn.textContent = "Included";
                paidBtn.textContent = "Extend Plan →";
            }
        } catch {
            // Leave default Free state
        }
    }

    paidBtn?.addEventListener("click", async () => {
        paidBtn.disabled = true;
        try {
            const res = await api("/api/subscriptions/checkout", { method: "POST" });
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
            if (!notice) return;
            notice.innerHTML = "";
            const text = document.createElement("span");
            text.textContent = `Order ${data.order_id} created for ₹${rupees}. `;
            const simBtn = document.createElement("button");
            simBtn.type = "button";
            simBtn.className = "btn btn-primary";
            simBtn.style.cssText = "width:auto;display:inline-flex;margin-left:10px;padding:6px 14px;";
            simBtn.textContent = "Complete Payment (Dev Mode)";
            simBtn.addEventListener("click", async () => {
                simBtn.disabled = true;
                try {
                    const act = await api("/api/subscriptions/dev-activate", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ order_id: data.order_id }),
                    });
                    const actData = await act.json().catch(() => null);
                    if (!act.ok) {
                        showNotice(actData?.detail || "Could not activate subscription.");
                        return;
                    }
                    await loadSubscriptionStatus();
                    showNotice("Payment verified! Direct Door Plus is now active — owner contact, saving, visits, enquiries & rental assistance are unlocked.");
                } catch {
                    showNotice("Network error completing payment.");
                }
            });
            notice.appendChild(text);
            notice.appendChild(simBtn);
        } catch {
            showNotice("Network error. Please try again.");
        } finally {
            paidBtn.disabled = false;
        }
    });

    await loadPlans();
    await loadSubscriptionStatus();
})();
