(async function initAdminModeration() {
    const FALLBACK_IMG = "https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=600&q=80";
    const area = document.querySelector(".content-area");
    const tabBtns = document.querySelectorAll(".filter-tabs .tab-btn");
    if (!area) return;

    let allProps = [];
    let activeStatus = "pending";

    function esc(str) {
        return String(str ?? "").replace(/[&<>"']/g, (c) => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
        }[c]));
    }

    function fmtRent(n) {
        return `₹${Number(n || 0).toLocaleString("en-IN")}`;
    }

    function updateTabs() {
        const counts = { pending: 0, approved: 0, rejected: 0 };
        allProps.forEach((p) => { counts[p.status] = (counts[p.status] || 0) + 1; });
        const statuses = ["pending", "approved", "rejected"];
        const labels = {
            pending: `Pending Review (${counts.pending})`,
            approved: `Approved (${counts.approved})`,
            rejected: `Rejected (${counts.rejected})`,
        };
        tabBtns.forEach((btn, i) => {
            const st = statuses[i];
            if (!st) return;
            btn.textContent = labels[st];
            btn.classList.toggle("active", st === activeStatus);
            btn.onclick = () => {
                activeStatus = st;
                updateTabs();
                render();
            };
        });
    }

    function renderCard(p) {
        const pillClass = p.status === "approved" ? "pill-emerald" : p.status === "rejected" ? "pill-rose" : "pill-amber";
        const pillText = p.status === "pending" ? "Pending Review" : p.status.charAt(0).toUpperCase() + p.status.slice(1);
        const reasonNote = p.status === "rejected" && p.rejection_reason
            ? `<p style="color:#991B1B;font-size:0.85rem;margin-top:8px;"><strong>Reason:</strong> ${esc(p.rejection_reason)}</p>`
            : "";
        return `
            <article class="mod-card" data-status="${p.status}" data-id="${p.id}">
                <div class="gallery-thumb">
                    <img src="${esc(p.image_url || FALLBACK_IMG)}" alt="${esc(p.title)}">
                </div>
                <div class="prop-details">
                    <div class="prop-header-row">
                        <h2 class="prop-title">${esc(p.title)}</h2>
                        <span class="status-pill ${pillClass}">${pillText}</span>
                    </div>
                    <div class="prop-address"><span><strong>${esc(p.locality)}, ${esc(p.city)}</strong> — ${esc(p.address)}</span></div>
                    <div class="owner-row"><span>Owner: <strong>${esc(p.owner_name)}</strong> (${esc(p.owner_email)})</span></div>
                    <div class="pricing-row">
                        <div class="price-item"><span class="price-label">Monthly Rent</span><span class="price-val">${fmtRent(p.rent_monthly)}/mo</span></div>
                        <div class="price-item"><span class="price-label">Security Deposit</span><span class="price-val">${fmtRent(p.deposit)}</span></div>
                    </div>
                    ${reasonNote}
                </div>
                <div class="action-panel">
                    <span class="action-panel-label">Moderation Decision</span>
                    <button type="button" class="btn btn-approve" data-action="approved" data-id="${p.id}">Approve Listing</button>
                    <button type="button" class="btn btn-reject" data-action="toggle-reject" data-id="${p.id}">Reject</button>
                    <div class="reject-box" data-box="${p.id}" hidden style="margin-top:8px;">
                        <textarea data-reason="${p.id}" placeholder="Reason for rejection (required)" style="width:100%;min-height:60px;padding:6px;margin-bottom:6px;"></textarea>
                        <button type="button" class="btn btn-reject" data-action="rejected" data-id="${p.id}">Confirm Reject</button>
                    </div>
                </div>
            </article>`;
    }

    function render() {
        const items = allProps.filter((p) => p.status === activeStatus);
        if (!items.length) {
            area.innerHTML = `<div class="mod-card" style="display:block;text-align:center;padding:36px;">No ${activeStatus} properties right now.</div>`;
            return;
        }
        area.innerHTML = items.map(renderCard).join("");
    }

    async function load() {
        const fetcher = window.apiFetch || fetch;
        const res = await fetcher("/api/admin/properties", { credentials: "same-origin" });
        if (!res.ok) {
            const err = await res.json().catch(() => null);
            area.innerHTML = `<div class="mod-card" style="display:block;text-align:center;padding:36px;color:#991B1B;">Could not load queue (${res.status}): ${esc(err?.detail || "Please sign in as Admin.")}</div>`;
            return;
        }
        const data = await res.json();
        allProps = data.properties || [];
        updateTabs();
        render();
    }

    area.addEventListener("click", async (e) => {
        const btn = e.target.closest("button[data-action]");
        if (!btn) return;
        const id = Number(btn.dataset.id);
        const action = btn.dataset.action;
        if (action === "toggle-reject") {
            const box = area.querySelector(`.reject-box[data-box="${id}"]`);
            if (box) box.hidden = !box.hidden;
            return;
        }
        const reason = action === "rejected"
            ? (area.querySelector(`textarea[data-reason="${id}"]`)?.value.trim() || "")
            : null;
        if (action === "rejected" && !reason) {
            alert("Please enter a rejection reason.");
            return;
        }
        const res = await fetch(`/api/admin/properties/${id}/moderate`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({ decision: action, rejection_reason: reason }),
        });
        if (res.ok) await load();
    });

    await load().catch(() => {});
})();
