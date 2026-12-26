(function initTenantVisitsEnquiries() {
    const visitsBody = document.getElementById("visitsTableBody");
    const enquiriesList = document.getElementById("enquiriesList");

    const STATUS_BADGE = {
        pending: ["badge-pending", "Pending"],
        accepted: ["badge-approved", "Confirmed"],
        rescheduled: ["badge-pending", "Rescheduled"],
        declined: ["badge-rejected", "Declined"],
        cancelled: ["badge-rejected", "Cancelled"],
    };

    function formatUtc(raw) {
        if (!raw) return { date: "—", time: "" };
        const str = String(raw);
        const dt = new Date(str.endsWith("Z") ? str : `${str}Z`);
        if (Number.isNaN(dt.getTime())) return { date: str, time: "" };
        return {
            date: dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }),
            time: dt.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
        };
    }

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
    }

    function showTableMessage(text, showUpgrade) {
        if (!visitsBody) return;
        visitsBody.textContent = "";
        const tr = document.createElement("tr");
        const td = document.createElement("td");
        td.colSpan = 5;
        td.style.textAlign = "center";
        td.style.padding = "24px";
        td.appendChild(el("p", "text-muted", text));
        if (showUpgrade) {
            const link = el("a", "btn btn-primary btn-sm", "Upgrade to Plus");
            link.href = "subscription.html";
            link.style.marginTop = "10px";
            td.appendChild(link);
        }
        tr.appendChild(td);
        visitsBody.appendChild(tr);
    }

    function showEnquiriesMessage(text) {
        if (!enquiriesList) return;
        enquiriesList.textContent = "";
        const p = el("p", "text-muted", text);
        p.style.padding = "16px 0";
        enquiriesList.appendChild(p);
    }

    async function cancelVisit(visitId, btn) {
        btn.disabled = true;
        try {
            const res = await fetch(`/api/tenant/visits/${visitId}/cancel`, {
                method: "PATCH",
                credentials: "same-origin",
            });
            if (!res.ok) {
                const err = await res.json().catch(() => null);
                alert(err?.detail || "Could not cancel visit.");
                btn.disabled = false;
                return;
            }
            await loadVisits();
        } catch {
            alert("Network error. Please try again.");
            btn.disabled = false;
        }
    }

    function renderVisits(visits) {
        if (!visitsBody) return;
        if (!visits.length) {
            showTableMessage("No property visits requested yet. Browse rentals to schedule a visit.", false);
            return;
        }
        visitsBody.textContent = "";
        visits.forEach((v) => {
            const tr = document.createElement("tr");

            const tdProp = document.createElement("td");
            tdProp.appendChild(el("span", "table-property-name", v.property_title));
            tdProp.appendChild(el("span", "table-property-locality", `${v.locality}, ${v.city}`));

            const slot = formatUtc(v.preferred_slot);
            const tdSlot = document.createElement("td");
            tdSlot.appendChild(el("span", "table-primary-text", slot.date));
            tdSlot.appendChild(el("span", "table-sub-text", slot.time));

            const tdReply = document.createElement("td");
            const ownerPrimary = v.owner_note || (v.status === "pending" ? "Awaiting owner confirmation" : v.status);
            tdReply.appendChild(el("span", "table-primary-text", ownerPrimary));
            if (v.note) {
                tdReply.appendChild(el("span", "table-sub-text", `Your note: ${v.note}`));
            }

            const [badgeCls, badgeLabel] = STATUS_BADGE[v.status] || ["badge-pending", v.status];
            const tdStatus = document.createElement("td");
            tdStatus.appendChild(el("span", `badge ${badgeCls}`, badgeLabel));

            const tdAction = document.createElement("td");
            const viewLink = el("a", "text-link", "View Property");
            viewLink.href = `property-details.html?id=${v.property_id}`;
            tdAction.appendChild(viewLink);

            if (v.status === "pending" || v.status === "rescheduled" || v.status === "accepted") {
                const cancelBtn = el("button", "btn btn-outline btn-sm", "Cancel");
                cancelBtn.type = "button";
                cancelBtn.style.marginLeft = "8px";
                cancelBtn.addEventListener("click", () => cancelVisit(v.id, cancelBtn));
                tdAction.appendChild(cancelBtn);
            }

            tr.append(tdProp, tdSlot, tdReply, tdStatus, tdAction);
            visitsBody.appendChild(tr);
        });
    }

    function renderEnquiries(enquiries) {
        if (!enquiriesList) return;
        if (!enquiries.length) {
            showEnquiriesMessage("No property enquiries sent yet.");
            return;
        }
        enquiriesList.textContent = "";
        enquiries.forEach((e) => {
            const card = el("article", "enquiry-thread-card");

            const header = el("div", "enquiry-thread-header");
            const hLeft = document.createElement("div");
            hLeft.appendChild(el("h3", "enquiry-property-title", e.property_title));
            hLeft.appendChild(el("p", "enquiry-property-meta", `${e.locality}, ${e.city} • Status: ${e.status}`));
            const propLink = el("a", "text-link", "View Property →");
            propLink.href = `property-details.html?id=${e.property_id}`;
            header.append(hLeft, propLink);

            const qBlock = el("div", "enquiry-message-block");
            const qMeta = el("div", "enquiry-message-meta");
            const qTime = formatUtc(e.created_at);
            qMeta.append(
                el("span", "enquiry-sender", "You asked:"),
                el("span", "enquiry-timestamp", `${qTime.date}${qTime.time ? `, ${qTime.time}` : ""}`)
            );
            qBlock.append(qMeta, el("p", "enquiry-question-text", e.message));

            const rBlock = el("div", e.owner_reply ? "owner-reply-box" : "owner-reply-box awaiting");
            const rMeta = el("div", "enquiry-message-meta");
            const rTime = formatUtc(e.updated_at);
            if (e.owner_reply) {
                rMeta.append(
                    el("span", "owner-reply-label", `Room Owner Reply • ${e.owner_name}`),
                    el("span", "enquiry-timestamp", `${rTime.date}${rTime.time ? `, ${rTime.time}` : ""}`)
                );
                rBlock.append(rMeta, el("p", "owner-reply-text", e.owner_reply));
            } else {
                rMeta.append(el("span", "owner-reply-label", "Awaiting Room Owner Reply"));
                rBlock.append(rMeta, el("p", "owner-reply-text", "The owner has been notified and will reply soon."));
            }

            card.append(header, qBlock, rBlock);
            enquiriesList.appendChild(card);
        });
    }

    async function loadVisits() {
        try {
            const res = await fetch("/api/tenant/visits", { credentials: "same-origin" });
            if (res.status === 401) {
                window.location.href = "/Pages/login.html";
                return;
            }
            if (res.status === 403) {
                showTableMessage("Upgrade to Direct Door Plus to view and manage visit requests.", true);
                return;
            }
            if (!res.ok) {
                showTableMessage("Could not load visits right now.", false);
                return;
            }
            const data = await res.json();
            renderVisits(data.visits || []);
        } catch {
            showTableMessage("Network error while loading visits.", false);
        }
    }

    async function loadEnquiries() {
        try {
            const res = await fetch("/api/tenant/enquiries", { credentials: "same-origin" });
            if (res.status === 403) {
                showEnquiriesMessage("Upgrade to Direct Door Plus to send and track enquiries.");
                return;
            }
            if (!res.ok) {
                showEnquiriesMessage("Could not load enquiries right now.");
                return;
            }
            const data = await res.json();
            renderEnquiries(data.enquiries || []);
        } catch {
            showEnquiriesMessage("Network error while loading enquiries.");
        }
    }

    loadVisits();
    loadEnquiries();
})();
