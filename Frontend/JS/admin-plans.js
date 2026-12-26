(function initAdminPlans() {
    const plansBody = document.getElementById("plansTableBody");
    const subsBody = document.getElementById("subsTableBody");
    const modal = document.getElementById("planModal");
    const modalTitle = document.getElementById("modalTitle");
    const form = document.getElementById("planEditForm");
    const nameInput = document.getElementById("planNameInput");
    const priceInput = document.getElementById("planPriceInput");
    const durationInput = document.getElementById("planDurationInput");
    const cancelBtn = document.getElementById("cancelPlanModalBtn");
    const toast = document.getElementById("toast");

    let editingPlanId = null;

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
    }

    function showToast(msg) {
        if (!toast) return;
        toast.textContent = msg;
        toast.classList.add("show");
        setTimeout(() => toast.classList.remove("show"), 2800);
    }

    function formatDate(raw) {
        if (!raw) return "—";
        const s = String(raw);
        const dt = new Date(s.endsWith("Z") ? s : `${s}Z`);
        if (Number.isNaN(dt.getTime())) return s;
        return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
    }

    function openEdit(plan) {
        editingPlanId = plan.id;
        if (modalTitle) modalTitle.textContent = `Edit Plan — ${plan.name}`;
        if (nameInput) nameInput.value = plan.name;
        if (priceInput) priceInput.value = String(Math.round(Number(plan.price_paise || 0) / 100));
        if (durationInput) durationInput.value = String(plan.duration_days);
        modal?.classList.add("open");
    }

    function closeModal() {
        editingPlanId = null;
        modal?.classList.remove("open");
    }

    async function patchPlan(planId, payload, message) {
        try {
            const res = await fetch(`/api/admin/plans/${planId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                credentials: "same-origin",
                body: JSON.stringify(payload),
            });
            const data = await res.json().catch(() => null);
            if (!res.ok) {
                showToast(data?.detail || "Could not update plan.");
                return false;
            }
            showToast(message);
            await loadPlans();
            return true;
        } catch {
            showToast("Network error while updating plan.");
            return false;
        }
    }

    function renderPlans(plans) {
        if (!plansBody) return;
        plansBody.textContent = "";
        if (!plans.length) {
            const tr = document.createElement("tr");
            const td = el("td", "", "No subscription plans found.");
            td.colSpan = 6;
            td.style.textAlign = "center";
            tr.appendChild(td);
            plansBody.appendChild(tr);
            return;
        }

        plans.forEach((p) => {
            const tr = document.createElement("tr");
            const tdName = document.createElement("td");
            tdName.appendChild(el("span", "plan-name", p.name));

            const rupees = Math.round(Number(p.price_paise || 0) / 100);
            const tdPrice = el("td", "price-cell", `₹${rupees.toLocaleString("en-IN")}`);
            const tdDur = el("td", "", `${p.duration_days} Days`);
            const summary = p.code === "free"
                ? "Property search results only (Free Basic tier)."
                : "Full details, saved list, owner contact, enquiries, visits & rental assistance.";
            const tdSum = el("td", "benefits-text", summary);

            const tdToggle = document.createElement("td");
            const label = el("label", "toggle-switch");
            const checkbox = document.createElement("input");
            checkbox.type = "checkbox";
            checkbox.checked = Boolean(p.is_active);
            checkbox.addEventListener("change", () => {
                patchPlan(p.id, { is_active: checkbox.checked }, `${p.name} ${checkbox.checked ? "activated" : "deactivated"}.`);
            });
            label.append(checkbox, el("span", "slider"));
            tdToggle.appendChild(label);

            const tdAct = document.createElement("td");
            const editBtn = el("button", "btn-sm", "Edit");
            editBtn.type = "button";
            editBtn.addEventListener("click", () => openEdit(p));
            tdAct.appendChild(editBtn);

            tr.append(tdName, tdPrice, tdDur, tdSum, tdToggle, tdAct);
            plansBody.appendChild(tr);
        });
    }

    function renderSubscriptions(subs) {
        if (!subsBody) return;
        subsBody.textContent = "";
        if (!subs.length) {
            const tr = document.createElement("tr");
            const td = el("td", "", "No tenant subscriptions recorded yet.");
            td.colSpan = 6;
            td.style.textAlign = "center";
            td.style.color = "var(--text-muted)";
            tr.appendChild(td);
            subsBody.appendChild(tr);
            return;
        }

        const nowMs = Date.now();
        subs.forEach((s) => {
            const tr = document.createElement("tr");
            const tdUser = document.createElement("td");
            tdUser.append(
                el("div", "user-name", s.tenant_name || "Tenant"),
                el("div", "user-role", s.tenant_email || "Tenant")
            );
            const tdPlan = document.createElement("td");
            tdPlan.appendChild(el("strong", "", s.plan_name || s.plan_code));
            const tdStart = el("td", "", formatDate(s.starts_at));
            const tdExp = el("td", "", formatDate(s.expires_at));
            const tdPrice = document.createElement("td");
            tdPrice.appendChild(el("span", "mode-pill", `₹${Math.round(Number(s.price_paise || 0) / 100)}`));

            const expStr = String(s.expires_at || "");
            const expMs = new Date(expStr.endsWith("Z") ? expStr : `${expStr}Z`).getTime();
            const isActive = s.status === "active" && expMs > nowMs;
            const tdStatus = document.createElement("td");
            tdStatus.appendChild(el("span", `status-badge ${isActive ? "badge-active" : "badge-expired"}`, isActive ? "Active" : s.status === "cancelled" ? "Cancelled" : "Expired"));

            tr.append(tdUser, tdPlan, tdStart, tdExp, tdPrice, tdStatus);
            subsBody.appendChild(tr);
        });
    }

    async function loadPlans() {
        const res = await fetch("/api/admin/plans", { credentials: "same-origin" });
        if (res.status === 401) {
            window.location.href = "/Pages/login.html";
            return;
        }
        if (res.ok) {
            const data = await res.json();
            renderPlans(data.plans || []);
        }
    }

    async function loadSubscriptions() {
        const res = await fetch("/api/admin/subscriptions", { credentials: "same-origin" });
        if (res.ok) {
            const data = await res.json();
            renderSubscriptions(data.subscriptions || []);
        }
    }

    cancelBtn?.addEventListener("click", closeModal);
    form?.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!editingPlanId) return;
        const name = nameInput?.value.trim() || "";
        const pricePaise = Math.max(0, Math.round(Number(priceInput?.value || 0) * 100));
        const durationDays = Math.max(1, Number(durationInput?.value || 30));
        const ok = await patchPlan(
            editingPlanId,
            { name, price_paise: pricePaise, duration_days: durationDays },
            `Saved changes to "${name}".`
        );
        if (ok) closeModal();
    });

    loadPlans();
    loadSubscriptions();
})();
