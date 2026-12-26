(function initAdminComplaints() {
    const tbody = document.getElementById("complaintsTableBody");
    const resolveCard = document.getElementById("resolutionCard");
    const resolveTitle = document.getElementById("resolveTitle");
    const resolveBadge = document.getElementById("resolveStatusBadge");
    const resolveProp = document.getElementById("resolveProp");
    const resolveReporter = document.getElementById("resolveReporter");
    const resolveReason = document.getElementById("resolveReason");
    const resolveDate = document.getElementById("resolveDate");
    const resolveDesc = document.getElementById("resolveDesc");
    const notesInput = document.getElementById("adminNotes");
    const suspendBox = document.getElementById("suspendProperty");
    const form = document.getElementById("complaintResolveForm");
    const submitBtn = form?.querySelector('button[type="submit"]');
    const toast = document.getElementById("toast");

    let allComplaints = [];
    let selectedComplaint = null;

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

    function badgeInfo(status) {
        if (status === "resolved") return ["badge-resolved", "Resolved"];
        if (status === "in_review") return ["badge-open", "In Review"];
        return ["badge-open", "Open"];
    }

    function selectComplaint(c, shouldScroll) {
        selectedComplaint = c;
        document.querySelectorAll("#complaintsTableBody tr").forEach((r) => {
            r.classList.toggle("selected", Number(r.dataset.id) === c.id);
        });
        if (resolveTitle) resolveTitle.textContent = `Resolve Complaint #CMP-${c.id}`;
        if (resolveProp) resolveProp.textContent = c.property_title || "General / Account Report";
        if (resolveReporter) resolveReporter.textContent = c.reporter_name || "User";
        if (resolveReason) resolveReason.textContent = c.subject || "";
        if (resolveDate) resolveDate.textContent = formatDate(c.created_at);
        if (resolveDesc) resolveDesc.textContent = c.details || "";
        if (notesInput) notesInput.value = c.admin_note || "";
        if (suspendBox) {
            suspendBox.checked = false;
            suspendBox.disabled = !c.property_id;
        }
        if (resolveBadge) {
            const [cls, label] = badgeInfo(c.status);
            resolveBadge.className = `status-badge ${cls}`;
            resolveBadge.textContent = label;
        }
        if (shouldScroll) {
            resolveCard?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
    }

    function renderTable() {
        if (!tbody) return;
        tbody.textContent = "";
        if (!allComplaints.length) {
            const tr = document.createElement("tr");
            const td = el("td", "", "No complaints reported yet.");
            td.colSpan = 7;
            td.style.textAlign = "center";
            td.style.color = "var(--text-muted)";
            tr.appendChild(td);
            tbody.appendChild(tr);
            return;
        }

        allComplaints.forEach((c) => {
            const tr = document.createElement("tr");
            tr.dataset.id = String(c.id);
            if (selectedComplaint && selectedComplaint.id === c.id) tr.classList.add("selected");

            const tdId = el("td", "cmp-id", `#CMP-${c.id}`);
            const tdProp = el("td", "prop-title", c.property_title || "General / Account");
            const tdRep = el("td", "", c.reporter_name || c.reporter_email || "User");
            const tdReason = document.createElement("td");
            tdReason.appendChild(el("span", "reason-pill", c.subject));
            const tdDate = el("td", "", formatDate(c.created_at));

            const [bCls, bLabel] = badgeInfo(c.status);
            const tdStatus = document.createElement("td");
            tdStatus.appendChild(el("span", `status-badge ${bCls}`, bLabel));

            const tdAction = document.createElement("td");
            const btn = el("button", "btn-sm", "Inspect & Resolve");
            btn.type = "button";
            btn.addEventListener("click", () => selectComplaint(c, true));
            tdAction.appendChild(btn);

            tr.append(tdId, tdProp, tdRep, tdReason, tdDate, tdStatus, tdAction);
            tbody.appendChild(tr);
        });

        const current = (selectedComplaint && allComplaints.find((c) => c.id === selectedComplaint.id)) || allComplaints[0];
        if (current) selectComplaint(current, false);
    }

    async function loadComplaints() {
        try {
            const res = await fetch("/api/admin/complaints", { credentials: "same-origin" });
            if (res.status === 401) {
                window.location.href = "/Pages/login.html";
                return;
            }
            if (!res.ok) return;
            const data = await res.json();
            allComplaints = data.complaints || [];
            renderTable();
        } catch {
            showToast("Network error while loading complaints.");
        }
    }

    form?.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!selectedComplaint) return;
        const note = notesInput?.value.trim() || null;
        const shouldSuspend = Boolean(suspendBox?.checked && selectedComplaint.property_id);
        if (submitBtn) submitBtn.disabled = true;
        try {
            const res = await fetch(`/api/admin/complaints/${selectedComplaint.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                credentials: "same-origin",
                body: JSON.stringify({ status: "resolved", admin_note: note }),
            });
            const data = await res.json().catch(() => null);
            if (!res.ok) {
                showToast(data?.detail || "Could not resolve complaint.");
                return;
            }
            if (shouldSuspend) {
                await fetch(`/api/admin/properties/${selectedComplaint.property_id}/moderate`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    credentials: "same-origin",
                    body: JSON.stringify({
                        decision: "rejected",
                        rejection_reason: note || `Suspended following complaint #CMP-${selectedComplaint.id}.`,
                    }),
                });
            }
            showToast(
                shouldSuspend
                    ? `Complaint #CMP-${selectedComplaint.id} resolved and property suspended.`
                    : `Complaint #CMP-${selectedComplaint.id} marked as resolved.`
            );
            await loadComplaints();
        } catch {
            showToast("Network error while saving complaint.");
        } finally {
            if (submitBtn) submitBtn.disabled = false;
        }
    });

    loadComplaints();
})();
