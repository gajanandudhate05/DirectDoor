(function initRentalAssistance() {
    const form = document.getElementById("assistanceForm");
    const categoryEl = document.getElementById("assistCategory");
    const propertyIdEl = document.getElementById("assistPropertyId");
    const phoneEl = document.getElementById("assistPhone");
    const detailsEl = document.getElementById("assistDescription");
    const feedback = document.getElementById("assistanceFeedback");
    const tableBody = document.getElementById("assistanceTableBody");

    const SERVICE_LABELS = {
        shortlisting: "Property Shortlisting",
        rent_agreement: "Rent Agreement",
        police_verification: "Police Verification",
        packers_movers: "Packers & Movers",
        deposit_advisory: "Deposit Advisory",
        other: "Other / Visit Coordination",
    };

    const STATUS_BADGE = {
        submitted: ["badge-pending", "Submitted"],
        in_progress: ["badge-in-progress", "In Progress"],
        resolved: ["badge-approved", "Resolved"],
        cancelled: ["badge-rejected", "Cancelled"],
    };

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
    }

    function formatUtcDate(raw) {
        if (!raw) return "";
        const s = String(raw);
        const dt = new Date(s.endsWith("Z") ? s : `${s}Z`);
        if (Number.isNaN(dt.getTime())) return s;
        return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
    }

    function showFeedback(text, isError) {
        if (!feedback) return;
        feedback.textContent = text;
        feedback.style.color = isError ? "#b91c1c" : "";
        feedback.hidden = false;
    }

    function showTableMessage(text, showUpgrade) {
        if (!tableBody) return;
        tableBody.textContent = "";
        const tr = document.createElement("tr");
        const td = document.createElement("td");
        td.colSpan = 6;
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
        tableBody.appendChild(tr);
    }

    async function cancelRequest(reqId, btn) {
        btn.disabled = true;
        try {
            const res = await fetch(`/api/assistance/${reqId}/cancel`, {
                method: "PATCH",
                credentials: "same-origin",
            });
            if (!res.ok) {
                const err = await res.json().catch(() => null);
                showFeedback(err?.detail || "Could not cancel request.", true);
                btn.disabled = false;
                return;
            }
            showFeedback("Assistance request cancelled.", false);
            await loadRequests();
        } catch {
            showFeedback("Network error while cancelling request.", true);
            btn.disabled = false;
        }
    }

    function renderRequests(requests) {
        if (!tableBody) return;
        if (!requests.length) {
            showTableMessage("No assistance requests submitted yet.", false);
            return;
        }
        tableBody.textContent = "";
        requests.forEach((r) => {
            const tr = document.createElement("tr");

            const tdId = document.createElement("td");
            tdId.appendChild(el("span", "table-req-id", `REQ-${r.id}`));

            const tdCat = document.createElement("td");
            tdCat.appendChild(el("span", "table-primary-text", SERVICE_LABELS[r.service_type] || r.service_type));
            tdCat.appendChild(el("span", "table-sub-text", `Submitted ${formatUtcDate(r.created_at)}`));

            const tdDetails = el("td", "table-summary-cell", r.details);

            const [badgeCls, badgeLabel] = STATUS_BADGE[r.status] || ["badge-pending", r.status];
            const tdStatus = document.createElement("td");
            tdStatus.appendChild(el("span", `badge ${badgeCls}`, badgeLabel));

            const tdNote = el("td", "table-notes-cell", r.admin_note || "Queued for review by the coordination desk.");

            const tdAction = document.createElement("td");
            if (r.status === "submitted") {
                const btn = el("button", "cancel-request-btn", "Cancel Request");
                btn.type = "button";
                btn.addEventListener("click", () => cancelRequest(r.id, btn));
                tdAction.appendChild(btn);
            } else {
                tdAction.appendChild(el("span", "action-closed-text", "—"));
            }

            tr.append(tdId, tdCat, tdDetails, tdStatus, tdNote, tdAction);
            tableBody.appendChild(tr);
        });
    }

    async function loadRequests() {
        try {
            const res = await fetch("/api/assistance/me", { credentials: "same-origin" });
            if (res.status === 401) {
                window.location.href = "/Pages/login.html";
                return;
            }
            if (res.status === 403) {
                showTableMessage("Upgrade to Direct Door Plus to submit and track rental assistance requests.", true);
                if (form) {
                    form.querySelectorAll("input, select, textarea, button").forEach((c) => {
                        c.disabled = true;
                    });
                }
                showFeedback("Rental Assistance is available on the Direct Door Plus plan.", true);
                return;
            }
            if (!res.ok) {
                showTableMessage("Could not load assistance requests right now.", false);
                return;
            }
            const data = await res.json();
            renderRequests(data.requests || []);
        } catch {
            showTableMessage("Network error while loading requests.", false);
        }
    }

    form?.addEventListener("submit", async (e) => {
        e.preventDefault();
        const serviceType = categoryEl.value;
        const propRef = propertyIdEl.value.trim();
        const phone = phoneEl.value.trim();
        const bodyText = detailsEl.value.trim();

        const parts = [];
        if (propRef) parts.push(`Property: ${propRef}`);
        if (phone) parts.push(`Phone: ${phone}`);
        parts.push(bodyText);
        const combinedDetails = parts.join(" | ");

        if (!serviceType) {
            showFeedback("Please select a category.", true);
            return;
        }
        if (combinedDetails.length < 10) {
            showFeedback("Please write at least 10 characters in your requirement description.", true);
            return;
        }

        const submitBtn = form.querySelector('button[type="submit"]');
        if (submitBtn) submitBtn.disabled = true;
        try {
            const res = await fetch("/api/assistance", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "same-origin",
                body: JSON.stringify({ service_type: serviceType, details: combinedDetails }),
            });
            const data = await res.json().catch(() => null);
            if (!res.ok) {
                showFeedback(data?.detail || "Could not submit assistance request.", true);
                return;
            }
            form.reset();
            showFeedback(`Request REQ-${data.id} submitted and saved.`, false);
            await loadRequests();
        } catch {
            showFeedback("Network error. Please try again.", true);
        } finally {
            if (submitBtn) submitBtn.disabled = false;
        }
    });

    loadRequests();
})();
