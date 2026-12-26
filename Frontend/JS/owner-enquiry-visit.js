(function initOwnerEnquiryVisit() {
    const container = document.getElementById("ownerCardsContainer");
    const tabBtns = document.querySelectorAll(".filter-tabs .tab-btn");
    const modal = document.getElementById("rescheduleModal");
    const modalText = document.getElementById("modalTenantText");
    const rescheduleForm = document.getElementById("rescheduleForm");
    const cancelRescheduleBtn = document.getElementById("cancelRescheduleBtn");
    const newDateEl = document.getElementById("newDate");
    const newTimeEl = document.getElementById("newTime");
    const ownerNoteEl = document.getElementById("rescheduleNote");
    const toast = document.getElementById("toast");

    let allVisits = [];
    let allEnquiries = [];
    let activeFilter = "all";
    let rescheduleVisitId = null;

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
    }

    function showToast(message) {
        if (!toast) return;
        toast.textContent = message;
        toast.classList.add("show");
        setTimeout(() => toast.classList.remove("show"), 2800);
    }

    function initials(name) {
        return (name || "T")
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((p) => (p[0] || "").toUpperCase())
            .join("") || "T";
    }

    function formatUtc(raw) {
        if (!raw) return "—";
        const s = String(raw);
        const dt = new Date(s.endsWith("Z") ? s : `${s}Z`);
        if (Number.isNaN(dt.getTime())) return s;
        return (
            dt.toLocaleDateString("en-IN", { month: "short", day: "numeric", year: "numeric" }) +
            " at " +
            dt.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })
        );
    }

    function visitPill(status) {
        if (status === "accepted") return ["pill-emerald", "Confirmed"];
        if (status === "declined" || status === "cancelled") return ["pill-rose", status === "cancelled" ? "Cancelled" : "Declined"];
        if (status === "rescheduled") return ["pill-blue", "Rescheduled"];
        return ["pill-amber", "Pending"];
    }

    function buildHeader(name, phone, email, propertyTitle, pillCls, pillLabel) {
        const header = el("div", "card-header");
        const info = el("div", "tenant-info");
        info.appendChild(el("div", "avatar", initials(name)));
        const meta = el("div", "tenant-meta");
        meta.appendChild(el("h2", "", name));
        meta.appendChild(el("div", "tenant-phone", phone || email || ""));
        info.appendChild(meta);
        info.appendChild(el("span", "property-tag", propertyTitle));
        header.append(info, el("span", `status-pill ${pillCls}`, pillLabel));
        return header;
    }

    async function patchVisit(visitId, payload) {
        try {
            const res = await fetch(`/api/owner/visits/${visitId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                credentials: "same-origin",
                body: JSON.stringify(payload),
            });
            const data = await res.json().catch(() => null);
            if (!res.ok) {
                showToast(data?.detail || "Could not update visit request.");
                return false;
            }
            showToast(`Visit ${payload.status}.`);
            await loadAll();
            return true;
        } catch {
            showToast("Network error while updating visit.");
            return false;
        }
    }

    async function sendReply(enquiryId, input, btn) {
        const reply = input.value.trim();
        if (reply.length < 2) {
            showToast("Reply must be at least 2 characters.");
            return;
        }
        btn.disabled = true;
        try {
            const res = await fetch(`/api/owner/enquiries/${enquiryId}/reply`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "same-origin",
                body: JSON.stringify({ reply, close: false }),
            });
            const data = await res.json().catch(() => null);
            if (!res.ok) {
                showToast(data?.detail || "Could not send reply.");
                btn.disabled = false;
                return;
            }
            showToast("Reply sent to tenant.");
            await loadAll();
        } catch {
            showToast("Network error while sending reply.");
            btn.disabled = false;
        }
    }

    function openReschedule(visit) {
        rescheduleVisitId = visit.id;
        if (modalText) modalText.textContent = `Suggest a new date and time for ${visit.tenant_name}.`;
        const s = String(visit.preferred_slot || "");
        const dt = new Date(s.endsWith("Z") ? s : `${s}Z`);
        if (!Number.isNaN(dt.getTime())) {
            const pad = (n) => String(n).padStart(2, "0");
            if (newDateEl) newDateEl.value = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
            if (newTimeEl) newTimeEl.value = `${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
        }
        if (ownerNoteEl) ownerNoteEl.value = visit.owner_note || "";
        modal?.classList.add("open");
    }

    function closeReschedule() {
        rescheduleVisitId = null;
        modal?.classList.remove("open");
    }

    function renderVisitCard(v) {
        const bucket = v.status === "accepted" ? "confirmed" : "pending";
        const [pillCls, pillLabel] = visitPill(v.status);
        const card = el("article", "interaction-card");
        card.dataset.status = bucket;
        card.appendChild(buildHeader(v.tenant_name, v.tenant_phone, v.tenant_email, v.property_title, pillCls, `Visit: ${pillLabel}`));

        const panel = el("div", "sub-panel");
        const pHeader = el("div", "sub-panel-header");
        pHeader.append(el("span", "sub-panel-title", "Scheduled Visit Request"), el("span", `status-pill ${pillCls}`, pillLabel));

        const slotBox = el("div", "visit-slot-box");
        const slotInfo = document.createElement("div");
        slotInfo.append(el("div", "slot-label", "Proposed Date & Time"), el("div", "slot-datetime", formatUtc(v.preferred_slot)));
        slotBox.appendChild(slotInfo);
        panel.append(pHeader, slotBox);

        if (v.note) panel.appendChild(el("div", "message-bubble bubble-tenant", `Tenant note: ${v.note}`));
        if (v.owner_note) panel.appendChild(el("div", "message-bubble bubble-owner", `Your note: ${v.owner_note}`));

        if (v.status !== "cancelled") {
            const actions = el("div", "action-row");
            if (v.status !== "accepted") {
                const acceptBtn = el("button", "btn btn-emerald", "Accept Visit");
                acceptBtn.type = "button";
                acceptBtn.addEventListener("click", () => patchVisit(v.id, { status: "accepted" }));
                actions.appendChild(acceptBtn);
            }
            const reschedBtn = el("button", "btn btn-outline", "Propose New Time");
            reschedBtn.type = "button";
            reschedBtn.addEventListener("click", () => openReschedule(v));
            actions.appendChild(reschedBtn);

            if (v.status !== "declined") {
                const decBtn = el("button", "btn btn-danger-outline", "Decline");
                decBtn.type = "button";
                decBtn.addEventListener("click", () => patchVisit(v.id, { status: "declined" }));
                actions.appendChild(decBtn);
            }
            panel.appendChild(actions);
        }

        card.appendChild(panel);
        return card;
    }

    function renderEnquiryCard(e) {
        const isPending = e.status === "open";
        const [pillCls, pillLabel] = isPending ? ["pill-blue", "Awaiting Reply"] : ["pill-emerald", e.status === "closed" ? "Closed" : "Replied"];
        const card = el("article", "interaction-card");
        card.dataset.status = isPending ? "pending" : "confirmed";
        card.appendChild(buildHeader(e.tenant_name, e.tenant_phone, e.tenant_email, e.property_title, pillCls, pillLabel));

        const panel = el("div", "sub-panel");
        const pHeader = el("div", "sub-panel-header");
        pHeader.appendChild(el("span", "sub-panel-title", "Property Enquiry"));

        const thread = el("div", "thread-messages");
        const qBubble = el("div", "message-bubble bubble-tenant", e.message);
        qBubble.style.maxWidth = "100%";
        qBubble.appendChild(el("span", "bubble-meta", `${e.tenant_name} • ${formatUtc(e.created_at)}`));
        thread.appendChild(qBubble);

        if (e.owner_reply) {
            const rBubble = el("div", "message-bubble bubble-owner", e.owner_reply);
            rBubble.appendChild(el("span", "bubble-meta", `You • ${formatUtc(e.updated_at)}`));
            thread.appendChild(rBubble);
        }

        const form = el("form", "reply-form");
        const input = el("input", "reply-input");
        input.type = "text";
        input.placeholder = e.owner_reply ? "Update your reply..." : `Reply to ${e.tenant_name}...`;
        input.required = true;
        const submitBtn = el("button", "btn btn-primary", e.owner_reply ? "Update Reply" : "Send Reply");
        submitBtn.type = "submit";
        form.addEventListener("submit", (ev) => {
            ev.preventDefault();
            sendReply(e.id, input, submitBtn);
        });
        form.append(input, submitBtn);

        panel.append(pHeader, thread, form);
        card.appendChild(panel);
        return card;
    }

    function updateTabCounts() {
        const total = allVisits.length + allEnquiries.length;
        const pending =
            allVisits.filter((v) => v.status === "pending" || v.status === "rescheduled").length +
            allEnquiries.filter((e) => e.status === "open").length;
        const confirmed =
            allVisits.filter((v) => v.status === "accepted").length +
            allEnquiries.filter((e) => e.status !== "open").length;
        tabBtns.forEach((btn) => {
            const key = btn.dataset.filter;
            if (key === "all") btn.textContent = `All (${total})`;
            if (key === "pending") btn.textContent = `Pending Action (${pending})`;
            if (key === "confirmed") btn.textContent = `Confirmed / Replied (${confirmed})`;
        });
    }

    function render() {
        if (!container) return;
        updateTabCounts();
        container.textContent = "";
        const cards = [
            ...allVisits.map(renderVisitCard),
            ...allEnquiries.map(renderEnquiryCard),
        ].filter((c) => activeFilter === "all" || c.dataset.status === activeFilter);

        if (!cards.length) {
            const empty = el("div", "interaction-card");
            const msg = el("p", "", "No enquiries or visit requests found in this view.");
            msg.style.color = "var(--text-muted)";
            msg.style.textAlign = "center";
            empty.appendChild(msg);
            container.appendChild(empty);
            return;
        }
        cards.forEach((c) => container.appendChild(c));
    }

    async function loadAll() {
        try {
            const [vRes, eRes] = await Promise.all([
                fetch("/api/owner/visits", { credentials: "same-origin" }),
                fetch("/api/owner/enquiries", { credentials: "same-origin" }),
            ]);
            if (vRes.status === 401 || eRes.status === 401) {
                window.location.href = "/Pages/login.html";
                return;
            }
            if (!vRes.ok || !eRes.ok) {
                if (container) {
                    container.textContent = "";
                    const box = el("div", "interaction-card", "Could not load enquiries or visits right now.");
                    container.appendChild(box);
                }
                return;
            }
            const [vData, eData] = await Promise.all([vRes.json(), eRes.json()]);
            allVisits = vData.visits || [];
            allEnquiries = eData.enquiries || [];
            render();
        } catch {
            showToast("Network error while loading owner requests.");
        }
    }

    tabBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
            tabBtns.forEach((b) => b.classList.remove("active"));
            btn.classList.add("active");
            activeFilter = btn.dataset.filter || "all";
            render();
        });
    });

    cancelRescheduleBtn?.addEventListener("click", closeReschedule);
    rescheduleForm?.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!rescheduleVisitId) return;
        const dateVal = newDateEl?.value;
        const timeVal = newTimeEl?.value;
        if (!dateVal || !timeVal) return;
        const dt = new Date(`${dateVal}T${timeVal}`);
        const payload = {
            status: "rescheduled",
            preferred_slot: dt.toISOString(),
            owner_note: ownerNoteEl?.value.trim() || null,
        };
        const ok = await patchVisit(rescheduleVisitId, payload);
        if (ok) closeReschedule();
    });

    loadAll();
})();
