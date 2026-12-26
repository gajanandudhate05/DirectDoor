(function initAdminOwners() {
    const ownersList = document.getElementById("ownersList");
    const ownersCountTitle = document.getElementById("ownersCountTitle");
    const searchInput = document.getElementById("ownerSearch");
    const statusFilter = document.getElementById("statusFilter");
    const detailHeading = document.getElementById("ownerDetailHeading");
    const detailEmail = document.getElementById("ownerDetailEmail");
    const detailPhone = document.getElementById("ownerDetailPhone");
    const detailJoined = document.getElementById("ownerDetailJoined");
    const detailBadge = document.getElementById("ownerDetailBadge");
    const propsStack = document.getElementById("ownerPropsStack");

    let allOwners = [];
    let selectedOwnerId = null;

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
    }

    function initials(name) {
        return (name || "O")
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((p) => (p[0] || "").toUpperCase())
            .join("") || "O";
    }

    function formatMonthYear(raw) {
        if (!raw) return "—";
        const s = String(raw);
        const dt = new Date(s.endsWith("Z") ? s : `${s}Z`);
        if (Number.isNaN(dt.getTime())) return s;
        return dt.toLocaleDateString("en-IN", { month: "short", year: "numeric" });
    }

    function renderOwnerProps(owner, props) {
        if (detailHeading) detailHeading.textContent = `Properties Registered by ${owner.full_name} (${props.length})`;
        if (detailEmail) detailEmail.textContent = owner.email;
        if (detailPhone) detailPhone.textContent = owner.phone || "No phone added";
        if (detailJoined) detailJoined.textContent = `Member since ${formatMonthYear(owner.created_at)}`;
        if (detailBadge) detailBadge.textContent = owner.is_active ? "Active Owner" : "Inactive Owner";

        if (!propsStack) return;
        propsStack.textContent = "";

        if (!props.length) {
            const empty = el("div", "property-item", "This owner has not listed any properties yet.");
            empty.style.color = "var(--text-muted)";
            propsStack.appendChild(empty);
            return;
        }

        props.forEach((p) => {
            const item = el("div", "property-item");
            const main = el("div", "property-main");
            main.appendChild(el("div", "property-title", `${p.title} (${p.locality})`));

            const rent = el("div", "property-rent", `₹${Number(p.rent_monthly || 0).toLocaleString("en-IN")}`);
            rent.appendChild(el("span", "", "/mo"));
            main.appendChild(rent);

            const badges = el("div", "badges-row");
            if (p.status === "approved") badges.appendChild(el("span", "pill pill-emerald", "Approved"));
            else if (p.status === "rejected") badges.appendChild(el("span", "pill pill-slate", "Rejected"));
            else badges.appendChild(el("span", "pill pill-amber", "Pending Review"));

            if (p.status === "approved") {
                badges.appendChild(el("span", p.is_available ? "pill pill-blue" : "pill pill-slate", p.is_available ? "Available" : "Rented Out"));
            }
            main.appendChild(badges);
            item.appendChild(main);

            if (p.status === "pending") {
                const link = el("a", "btn-primary", "Review Listing");
                link.href = "propertyList.html";
                link.style.textDecoration = "none";
                item.appendChild(link);
            }

            propsStack.appendChild(item);
        });
    }

    async function loadOwnerProperties(ownerId) {
        selectedOwnerId = ownerId;
        document.querySelectorAll(".owner-item").forEach((node) => {
            node.classList.toggle("selected", Number(node.dataset.id) === ownerId);
        });
        try {
            const res = await fetch(`/api/admin/owners/${ownerId}/properties`, { credentials: "same-origin" });
            if (res.status === 401) {
                window.location.href = "/Pages/login.html";
                return;
            }
            if (!res.ok) return;
            const data = await res.json();
            renderOwnerProps(data.owner, data.properties || []);
        } catch {
            // Keep previous detail view
        }
    }

    function renderOwners() {
        const statusVal = statusFilter?.value || "all";
        const filtered = allOwners.filter((o) => {
            if (statusVal === "active") return Boolean(o.is_active);
            if (statusVal === "inactive") return !o.is_active;
            return true;
        });

        if (ownersCountTitle) ownersCountTitle.textContent = `All Room Owners (${filtered.length})`;
        if (!ownersList) return;
        ownersList.textContent = "";

        if (!filtered.length) {
            const empty = el("p", "", "No owners found.");
            empty.style.color = "var(--text-muted)";
            empty.style.fontSize = "13px";
            ownersList.appendChild(empty);
            return;
        }

        filtered.forEach((o) => {
            const item = el("div", "owner-item");
            item.dataset.id = String(o.id);
            if (o.id === selectedOwnerId) item.classList.add("selected");

            item.appendChild(el("div", "avatar", initials(o.full_name)));
            const details = el("div", "owner-details");
            const nameRow = el("div", "owner-name-row");
            nameRow.appendChild(el("span", "owner-name", o.full_name));
            nameRow.appendChild(el("span", o.is_active ? "status-dot" : "status-dot inactive", o.is_active ? "Active" : "Inactive"));

            const contact = `${o.email}${o.phone ? ` · ${o.phone}` : ""}`;
            const count = Number(o.total_properties || 0);
            details.append(nameRow, el("div", "owner-contact", contact), el("span", "prop-count-pill", `${count} ${count === 1 ? "Property" : "Properties"}`));
            item.appendChild(details);
            item.addEventListener("click", () => loadOwnerProperties(o.id));
            ownersList.appendChild(item);
        });

        if (!filtered.some((o) => o.id === selectedOwnerId)) {
            loadOwnerProperties(filtered[0].id);
        }
    }

    async function loadOwners(query) {
        const url = query ? `/api/admin/owners?q=${encodeURIComponent(query)}` : "/api/admin/owners";
        try {
            const res = await fetch(url, { credentials: "same-origin" });
            if (res.status === 401) {
                window.location.href = "/Pages/login.html";
                return;
            }
            if (!res.ok) return;
            const data = await res.json();
            allOwners = data.owners || [];
            renderOwners();
        } catch {
            // Leave existing UI
        }
    }

    let searchTimer = null;
    searchInput?.addEventListener("input", () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => loadOwners(searchInput.value.trim()), 250);
    });
    statusFilter?.addEventListener("change", renderOwners);

    loadOwners("");
})();
