(function initAdminAssistance() {
    const tbody = document.getElementById("requestsTableBody");
    const filterBtns = document.querySelectorAll(".summary-pill");
    const panelTitle = document.getElementById("panelTitle");
    const detailTenant = document.getElementById("detailTenant");
    const detailPhone = document.getElementById("detailPhone");
    const detailCategory = document.getElementById("detailCategory");
    const detailProp = document.getElementById("detailProp");
    const detailDesc = document.getElementById("detailDesc");
    const statusSelect = document.getElementById("statusSelect");
    const notesInput = document.getElementById("resolutionNotes");
    const form = document.getElementById("assistanceUpdateForm");
    const saveBtn = form?.querySelector('button[type="submit"]');
    const toast = document.getElementById("toast");

    const SERVICE_LABELS = {
        shortlisting: "Shortlisting",
        rent_agreement: "Rent Agreement",
        police_verification: "Police Verification",
        packers_movers: "Packers & Movers",
        deposit_advisory: "Deposit Advisory",
        other: "Other",
    };

    const STATUS_META = {
        submitted: ["badge-amber", "Submitted"],
        in_progress: ["badge-blue", "In Progress"],
        resolved: ["badge-emerald", "Resolved"],
        cancelled: ["badge-amber", "Cancelled"],
    };

    let allRequests = [];
    let activeFilter = "all";
    let selectedId = null;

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

    function updateFilterCounts() {
        const cAll = allRequests.length;
        const cSub = allRequests.filter((r) => r.status === "submitted").length;
        const cProg = allRequests.filter((r) => r.status === "in_progress").length;
        const cRes = allRequests.filter((r) => r.status === "resolved").length;
        filterBtns.forEach((btn) => {
            const f = btn.dataset.status;
            if (f === "all") btn.textContent = `All Requests (${cAll})`;
            if (f === "submitted") btn.textContent = `Submitted (${cSub})`;
            if (f === "in_progress") btn.textContent = `In Progress (${cProg})`;
            if (f === "resolved") btn.textContent = `Resolved (${cRes})`;
        });
    }

    function selectRequest(req) {
        selectedId = req.id;
        document.querySelectorAll("#requestsTableBody tr").forEach((r) => {
            r.classList.toggle("selected", Number(r.dataset.id) === req.id);
        });
        if (panelTitle) panelTitle.textContent = `Update Selected Request — #REQ-${req.id}`;
        if (detailTenant) detailTenant.textContent = req.tenant_name || "Tenant";
        if (detailPhone) detailPhone.textContent = req.tenant_phone ? ` · ${req.tenant_phone}` : ` · ${req.tenant_email || ""}`;
        if (detailCategory) detailCategory.textContent = SERVICE_LABELS[req.service_type] || req.service_type;
        if (detailProp) detailProp.textContent = req.status.toUpperCase();
        if (detailDesc) detailDesc.textContent = req.details || "";
        if (statusSelect) {
            statusSelect.value = req.status === "cancelled" ? "submitted" : req.status;
            statusSelect.disabled = req.status === "cancelled";
        }
        if (notesInput) {
            notesInput.value = req.admin_note || "";
            notesInput.disabled = req.status === "cancelled";
        }
        if (saveBtn) {
            saveBtn.disabled = req.status === "cancelled";
            saveBtn.textContent = req.status === "cancelled" ? "Request Cancelled by Tenant" : "Save & Send Update";
        }
    }

    function renderTable() {
        updateFilterCounts();
        if (!tbody) return;
        tbody.textContent = "";
        const visible = allRequests.filter((r) => activeFilter === "all" || r.status === activeFilter);

        if (!visible.length) {
            const tr = document.createElement("tr");
            const td = el("td", "", "No assistance requests in this queue.");
            td.colSpan = 5;
            td.style.textAlign = "center";
            td.style.color = "var(--text-muted)";
            tr.appendChild(td);
            tbody.appendChild(tr);
            return;
        }

        visible.forEach((r) => {
            const tr = document.createElement("tr");
            tr.dataset.id = String(r.id);
            if (r.id === selectedId) tr.classList.add("selected");

            const tdId = el("td", "req-id", `#REQ-${r.id}`);
            const tdTenant = document.createElement("td");
            tdTenant.appendChild(el("div", "tenant-name", r.tenant_name || "Tenant"));
            tdTenant.appendChild(el("div", "tenant-phone", r.tenant_phone || r.tenant_email || ""));

            const tdCat = document.createElement("td");
            tdCat.appendChild(el("span", "category-tag", SERVICE_LABELS[r.service_type] || r.service_type));

            const tdDate = document.createElement("td");
            const rawDate = String(r.created_at || "");
            const dt = new Date(rawDate.endsWith("Z") ? rawDate : `${rawDate}Z`);
            tdDate.appendChild(el("span", "prop-id", Number.isNaN(dt.getTime()) ? "—" : dt.toLocaleDateString("en-IN")));

            const [bCls, bLabel] = STATUS_META[r.status] || ["badge-amber", r.status];
            const tdStatus = document.createElement("td");
            tdStatus.appendChild(el("span", `status-badge ${bCls}`, bLabel));

            tr.append(tdId, tdTenant, tdCat, tdDate, tdStatus);
            tr.addEventListener("click", () => selectRequest(r));
            tbody.appendChild(tr);
        });

        const current = visible.find((r) => r.id === selectedId) || visible[0];
        if (current) selectRequest(current);
    }

    async function loadRequests() {
        try {
            const res = await fetch("/api/admin/assistance", { credentials: "same-origin" });
            if (res.status === 401) {
                window.location.href = "/Pages/login.html";
                return;
            }
            if (!res.ok) return;
            const data = await res.json();
            allRequests = data.requests || [];
            renderTable();
        } catch {
            showToast("Network error while loading assistance requests.");
        }
    }

    filterBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
            filterBtns.forEach((b) => b.classList.remove("active"));
            btn.classList.add("active");
            activeFilter = btn.dataset.status || "all";
            renderTable();
        });
    });

    form?.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!selectedId) return;
        const payload = {
            status: statusSelect?.value || "submitted",
            admin_note: notesInput?.value.trim() || null,
        };
        if (saveBtn) saveBtn.disabled = true;
        try {
            const res = await fetch(`/api/admin/assistance/${selectedId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                credentials: "same-origin",
                body: JSON.stringify(payload),
            });
            const data = await res.json().catch(() => null);
            if (!res.ok) {
                showToast(data?.detail || "Could not update request.");
                return;
            }
            showToast(`Updated #REQ-${selectedId} to ${payload.status}.`);
            await loadRequests();
        } catch {
            showToast("Network error while saving update.");
        } finally {
            if (saveBtn) saveBtn.disabled = false;
        }
    });

    loadRequests();
})();
