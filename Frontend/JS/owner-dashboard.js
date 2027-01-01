(async function initOwnerDashboard() {
    const fetcher = (url) => (window.apiFetch || fetch)(url, { credentials: "same-origin" });
    const cards = document.querySelectorAll(".kpi-grid .kpi-card");
    const nextBadge = document.getElementById("nextVisitBadge");
    const tbody = document.getElementById("recentRequestsBody");

    function parseUtc(raw) {
        if (!raw) return null;
        const s = String(raw);
        const d = new Date(s.endsWith("Z") ? s : `${s}Z`);
        return Number.isNaN(d.getTime()) ? null : d;
    }

    function fmtDate(raw) {
        const d = parseUtc(raw);
        if (!d) return "—";
        return d.toLocaleString("en-IN", {
            month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit",
        });
    }

    function cell(text, cls) {
        const td = document.createElement("td");
        if (cls) td.className = cls;
        td.textContent = text;
        return td;
    }

    function renderRows(items) {
        if (!tbody) return;
        tbody.innerHTML = "";
        if (!items.length) {
            const tr = document.createElement("tr");
            const td = document.createElement("td");
            td.colSpan = 6;
            td.style.cssText = "text-align:center;color:#64748B;padding:28px;";
            td.textContent = "No enquiries or visit requests yet.";
            tr.appendChild(td);
            tbody.appendChild(tr);
            return;
        }
        items.slice(0, 6).forEach((item) => {
            const tr = document.createElement("tr");
            tr.appendChild(cell(item.tenant_name || "Tenant", "cell-primary"));
            tr.appendChild(cell(item.property_title || "Property"));

            const typeTd = document.createElement("td");
            const tag = document.createElement("span");
            tag.className = item.kind === "visit" ? "type-tag type-visit" : "type-tag type-enquiry";
            tag.textContent = item.kind === "visit" ? "Visit Request" : "Enquiry";
            typeTd.appendChild(tag);
            tr.appendChild(typeTd);

            tr.appendChild(cell(fmtDate(item.sortDate)));

            const stTd = document.createElement("td");
            const badge = document.createElement("span");
            const active = item.status === "accepted" || item.status === "replied";
            const closed = item.status === "declined" || item.status === "cancelled" || item.status === "closed";
            badge.className = `badge ${active ? "badge-active" : closed ? "badge-rejected" : "badge-pending"}`;
            badge.textContent = item.status.charAt(0).toUpperCase() + item.status.slice(1);
            stTd.appendChild(badge);
            tr.appendChild(stTd);

            const actTd = document.createElement("td");
            actTd.className = "text-right";
            const btn = document.createElement("a");
            btn.href = "EnquiryVisit.html";
            btn.className = "btn btn-sm btn-primary";
            btn.textContent = "Respond";
            actTd.appendChild(btn);
            tr.appendChild(actTd);

            tbody.appendChild(tr);
        });
    }

    const recent = [];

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
        // Keep 0 placeholders if API is unreachable
    }

    try {
        const res = await fetcher("/api/owner/enquiries");
        if (res.ok) {
            const { enquiries = [] } = await res.json();
            const openCount = enquiries.filter((e) => e.status === "open").length;
            if (cards[2]) cards[2].querySelector(".kpi-value").textContent = String(openCount);
            enquiries.forEach((e) => recent.push({
                kind: "enquiry",
                tenant_name: e.tenant_name,
                property_title: e.property_title,
                status: e.status,
                sortDate: e.created_at,
            }));
        }
    } catch {
        // Keep 0 placeholders if API is unreachable
    }

    try {
        const res = await fetcher("/api/owner/visits");
        if (res.ok) {
            const { visits = [] } = await res.json();
            const upcoming = visits.filter((v) =>
                v.status === "pending" || v.status === "accepted" || v.status === "rescheduled"
            );
            if (cards[3]) cards[3].querySelector(".kpi-value").textContent = String(upcoming.length);
            if (nextBadge) {
                nextBadge.textContent = upcoming.length
                    ? `Next: ${fmtDate(upcoming[0].preferred_slot)}`
                    : "No upcoming visits";
            }
            visits.forEach((v) => recent.push({
                kind: "visit",
                tenant_name: v.tenant_name,
                property_title: v.property_title,
                status: v.status,
                sortDate: v.preferred_slot || v.created_at,
            }));
        }
    } catch {
        // Keep 0 placeholders if API is unreachable
    }

    recent.sort((a, b) => (parseUtc(b.sortDate)?.getTime() || 0) - (parseUtc(a.sortDate)?.getTime() || 0));
    renderRows(recent);
})();
