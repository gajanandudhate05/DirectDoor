(async function initManageProperties() {
    const FALLBACK_IMG = "https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=480&q=80";
    const stack = document.getElementById("propertiesStack");
    const tabs = document.querySelectorAll(".filter-tab");
    if (!stack) return;

    let allProps = [];
    let currentFilter = "all";

    function esc(str) {
        return String(str ?? "").replace(/[&<>"']/g, (c) => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
        }[c]));
    }

    function fmtRent(n) {
        return `₹${Number(n || 0).toLocaleString("en-IN")}`;
    }

    function updateTabCounts() {
        const counts = { all: allProps.length, approved: 0, pending: 0, rejected: 0 };
        allProps.forEach((p) => { counts[p.status] = (counts[p.status] || 0) + 1; });
        const labels = {
            all: `All Properties (${counts.all})`,
            approved: `Approved (${counts.approved})`,
            pending: `Pending Review (${counts.pending})`,
            rejected: `Rejected (${counts.rejected})`,
        };
        tabs.forEach((t) => {
            if (labels[t.dataset.filter]) t.textContent = labels[t.dataset.filter];
        });
    }

    function renderCard(p) {
        const statusClass = `status-${p.status}`;
        const statusLabel = p.status === "pending"
            ? "Pending Admin Review"
            : p.status.charAt(0).toUpperCase() + p.status.slice(1);
        const avail = Boolean(p.is_available);
        const rejectionHtml = p.status === "rejected" && p.rejection_reason
            ? `<div class="feedback-alert" role="alert"><span><strong>Admin Feedback:</strong> ${esc(p.rejection_reason)}</span></div>`
            : "";
        const availHtml = p.status === "approved"
            ? `<div class="availability-toggle-wrap">
                    <span class="toggle-label${avail ? "" : " is-rented"}">${avail ? "Available" : "Rented Out"}</span>
                    <label class="switch">
                        <input type="checkbox" class="avail-toggle" data-id="${p.id}" ${avail ? "checked" : ""}>
                        <span class="slider"></span>
                    </label>
               </div>`
            : "";
        const editText = p.status === "rejected" ? "Edit & Resubmit" : "Edit Listing";
        return `
            <article class="property-mgmt-card" data-status="${p.status}">
                <div class="property-thumb">
                    <img src="${esc(p.image_url || FALLBACK_IMG)}" alt="${esc(p.title)}">
                </div>
                <div class="property-info">
                    <div class="property-info-top">
                        <span class="status-badge ${statusClass}">${statusLabel}</span>
                        <span class="property-id">ID: #DD-${p.id}</span>
                    </div>
                    <h2 class="property-title">
                        <a href="property-details.html?id=${p.id}">${esc(p.title)}</a>
                    </h2>
                    <p class="property-rent">${fmtRent(p.rent_monthly)} / mo <span class="divider">|</span> Deposit: ${fmtRent(p.deposit)}</p>
                    <div class="property-meta"><span>${esc(p.locality)}, ${esc(p.city)}</span></div>
                    ${rejectionHtml}
                </div>
                <div class="property-controls">
                    ${availHtml}
                    <div class="control-buttons">
                        <a href="propertyEdit.html?edit=${p.id}" class="btn ${p.status === "rejected" ? "btn-primary" : "btn-outline"}">${editText}</a>
                    </div>
                </div>
            </article>`;
    }

    function renderList() {
        const items = currentFilter === "all"
            ? allProps
            : allProps.filter((p) => p.status === currentFilter);
        if (!items.length) {
            stack.innerHTML = `<div class="card" style="padding:36px 24px;text-align:center;">
                <h3>No properties here yet</h3>
                <p class="text-muted" style="margin:6px 0 14px;">Submit a rental listing and it will appear here.</p>
                <a href="propertyEdit.html" class="btn btn-primary">+ Add New Property</a>
            </div>`;
            return;
        }
        stack.innerHTML = items.map(renderCard).join("");
    }

    tabs.forEach((tab) => {
        tab.addEventListener("click", () => {
            tabs.forEach((t) => {
                t.classList.remove("active");
                t.setAttribute("aria-selected", "false");
            });
            tab.classList.add("active");
            tab.setAttribute("aria-selected", "true");
            currentFilter = tab.dataset.filter;
            renderList();
        });
    });

    stack.addEventListener("change", async (e) => {
        const cb = e.target.closest(".avail-toggle");
        if (!cb) return;
        const propId = Number(cb.dataset.id);
        const next = cb.checked;
        const fetcher = window.apiFetch || fetch;
        const res = await fetcher(`/api/owner/properties/${propId}/availability`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({ is_available: next }),
        });
        if (res.ok) {
            const prop = allProps.find((p) => p.id === propId);
            if (prop) prop.is_available = next;
            const label = cb.closest(".availability-toggle-wrap")?.querySelector(".toggle-label");
            if (label) {
                label.textContent = next ? "Available" : "Rented Out";
                label.classList.toggle("is-rented", !next);
            }
        } else {
            cb.checked = !next;
        }
    });

    try {
        const fetcher = window.apiFetch || fetch;
        const res = await fetcher("/api/owner/properties", { credentials: "same-origin" });
        if (!res.ok) {
            const err = await res.json().catch(() => null);
            stack.innerHTML = `<div class="card" style="padding:28px 24px;text-align:center;color:#991B1B;">
                Could not load your properties (${res.status}): ${esc(err?.detail || "Please sign in again.")}
            </div>`;
            return;
        }
        const data = await res.json();
        allProps = data.properties || [];
        updateTabCounts();
        renderList();
    } catch {
        stack.innerHTML = `<div class="card" style="padding:28px 24px;text-align:center;color:#991B1B;">
            Network error loading your properties. Make sure uvicorn is running on :8000.
        </div>`;
    }
})();
