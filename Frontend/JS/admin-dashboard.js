(function initAdminDashboard() {
    const SERVICE_LABELS = {
        shortlisting: "Property Shortlisting",
        rent_agreement: "Rent Agreement",
        police_verification: "Police Verification",
        packers_movers: "Packers & Movers",
        deposit_advisory: "Deposit Advisory",
        other: "Other",
    };

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
    }

    function setText(id, value) {
        const node = document.getElementById(id);
        if (node) node.textContent = String(value);
    }

    function renderPendingProperties(properties) {
        const tbody = document.getElementById("pendingPropsBody");
        const viewAll = document.getElementById("pendingViewAllLink");
        if (viewAll) viewAll.textContent = `View All (${properties.length})`;
        if (!tbody) return;
        tbody.textContent = "";

        if (!properties.length) {
            const tr = document.createElement("tr");
            const td = el("td", "", "No pending property submissions.");
            td.colSpan = 5;
            td.style.textAlign = "center";
            td.style.color = "var(--text-muted)";
            tr.appendChild(td);
            tbody.appendChild(tr);
            return;
        }

        properties.slice(0, 5).forEach((p) => {
            const tr = document.createElement("tr");

            const tdTitle = document.createElement("td");
            tdTitle.appendChild(el("div", "prop-title", p.title));
            tdTitle.appendChild(el("div", "prop-sub", p.furnishing || p.property_type || ""));

            const tdOwner = el("td", "", p.owner_name || "Owner");
            const tdLoc = el("td", "", p.locality || "");
            const tdRent = document.createElement("td");
            tdRent.appendChild(el("strong", "", `₹${Number(p.rent_monthly || 0).toLocaleString("en-IN")}`));
            tdRent.appendChild(document.createTextNode("/mo"));

            const tdAction = document.createElement("td");
            const link = el("a", "btn-sm btn-primary-sm", "Review");
            link.href = "propertyList.html";
            link.style.textDecoration = "none";
            tdAction.appendChild(link);

            tr.append(tdTitle, tdOwner, tdLoc, tdRent, tdAction);
            tbody.appendChild(tr);
        });
    }

    function renderAssistanceQueue(requests) {
        const list = document.getElementById("priorityAssistList");
        if (!list) return;
        list.textContent = "";
        const active = requests.filter((r) => r.status === "submitted" || r.status === "in_progress");

        if (!active.length) {
            const empty = el("p", "", "No open assistance requests right now.");
            empty.style.fontSize = "13px";
            empty.style.color = "var(--text-muted)";
            list.appendChild(empty);
            return;
        }

        active.slice(0, 5).forEach((r) => {
            const item = el("div", "queue-item");
            const info = el("div", "queue-info");
            info.appendChild(el("h3", "", r.tenant_name || "Tenant"));
            const badges = el("div", "queue-badges");
            badges.appendChild(el("span", "pill pill-teal", SERVICE_LABELS[r.service_type] || r.service_type));
            badges.appendChild(el("span", "pill pill-amber", r.status === "in_progress" ? "In Progress" : "Submitted"));
            info.appendChild(badges);

            const link = el("a", "assign-link", "Review");
            link.href = "RentalAssistance.html";
            item.append(info, link);
            list.appendChild(item);
        });
    }

    async function loadDashboard() {
        try {
            const [ovRes, propRes, asstRes] = await Promise.all([
                fetch("/api/admin/overview", { credentials: "same-origin" }),
                fetch("/api/admin/properties?status=pending", { credentials: "same-origin" }),
                fetch("/api/admin/assistance", { credentials: "same-origin" }),
            ]);
            if (ovRes.status === 401) {
                window.location.href = "/Pages/login.html";
                return;
            }
            if (ovRes.ok) {
                const ov = await ovRes.json();
                setText("kpiTenants", ov.total_tenants);
                setText("kpiTenantsSub", `${ov.active_paid_tenants} Active Paid`);
                setText("kpiOwners", ov.total_owners);
                setText("kpiTotalUsers", ov.total_tenants + ov.total_owners);
                setText("kpiOpenComplaints", ov.open_complaints);
                setText("opsPendingProps", ov.pending_properties);
                setText("opsOpenAssist", ov.open_assistance_requests);
                setText("opsActivePaid", ov.active_paid_tenants);
            }
            if (propRes.ok) {
                const pData = await propRes.json();
                renderPendingProperties(pData.properties || []);
            }
            if (asstRes.ok) {
                const aData = await asstRes.json();
                renderAssistanceQueue(aData.requests || []);
            }
        } catch {
            // Keep clean zeros if request fails
        }
    }

    loadDashboard();
})();
