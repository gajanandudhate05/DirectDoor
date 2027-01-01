(async function initPropertyDetails() {
    const FALLBACK_IMG = "https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=1200&q=80";
    const id = new URLSearchParams(window.location.search).get("id");
    const mainEl = document.querySelector(".details-main");
    const fetcher = (url, opts) => (window.apiFetch || fetch)(url, { credentials: "same-origin", ...opts });

    function showBlockedCard(icon, heading, message, primaryHref, primaryText) {
        if (!mainEl) return;
        mainEl.innerHTML = `
            <div class="container" style="max-width:520px;padding:64px 20px;">
                <div class="card" style="text-align:center;padding:36px 28px;">
                    <div style="font-size:36px;margin-bottom:12px;">${icon}</div>
                    <h1 style="font-size:1.5rem;font-weight:700;color:#0F172A;margin-bottom:10px;">${heading}</h1>
                    <p class="text-muted" style="margin-bottom:22px;">${message}</p>
                    <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
                        <a href="${primaryHref}" class="btn btn-primary">${primaryText}</a>
                        <a href="browse.html" class="btn btn-outline">Back to Browse</a>
                    </div>
                </div>
            </div>`;
    }

    if (!id) {
        try {
            const subRes = await fetcher("/api/subscriptions/me");
            if (subRes.status === 401) {
                window.location.href = "/Pages/login.html";
                return;
            }
            const sub = subRes.ok ? await subRes.json() : null;
            if (!sub || (!sub.is_paid && sub.role !== "owner" && sub.role !== "admin")) {
                showBlockedCard(
                    "🔒",
                    "Upgrade Required",
                    "Basic (Free) shows search results only. Upgrade to <strong>Direct Door Plus</strong> to view full property details, exact address, owner contact, save favourites, book visits &amp; use Rental Assistance.",
                    "subscription.html",
                    "Upgrade Plan →"
                );
                return;
            }
        } catch {
            // Fall through to clean message
        }
        showBlockedCard("🏠", "No Property Selected", "Please select a listing from Browse Rentals to view its details.", "browse.html", "Browse Rentals →");
        return;
    }

    function esc(str) {
        return String(str ?? "").replace(/[&<>"']/g, (c) => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
        }[c]));
    }

    function fmtRent(n) {
        return `₹${Number(n || 0).toLocaleString("en-IN")}`;
    }

    try {
        const res = await fetcher(`/api/properties/${encodeURIComponent(id)}`);
        if (res.status === 401) {
            window.location.href = "/Pages/login.html";
            return;
        }
        if (res.status === 403) {
            showBlockedCard(
                "🔒",
                "Upgrade Required",
                "Basic (Free) shows search results only. Upgrade to <strong>Direct Door Plus</strong> to view full property details, exact address, owner contact, save favourites, book visits &amp; use Rental Assistance.",
                "subscription.html",
                "Upgrade Plan →"
            );
            return;
        }
        if (!res.ok) {
            showBlockedCard("🏠", "Property Not Found", "This listing does not exist or is no longer available.", "browse.html", "Browse Rentals →");
            return;
        }
        const { property: p } = await res.json();

        document.title = `${p.title} — Direct Door`;
        const titleEl = document.querySelector(".details-title");
        if (titleEl) titleEl.textContent = p.title;

        const crumbCur = document.querySelector(".breadcrumb-current");
        if (crumbCur) crumbCur.textContent = p.title;

        const mainImg = document.getElementById("mainGalleryImg");
        if (mainImg && p.image_url) {
            mainImg.src = p.image_url || FALLBACK_IMG;
            mainImg.alt = p.title;
        }

        const addrEl = document.querySelector(".details-address");
        if (addrEl) {
            const locText = p.contact_locked
                ? `${p.locality}, ${p.city} (exact address unlocked on Direct Door Plus)`
                : `${p.address}, ${p.locality}, ${p.city}`;
            addrEl.textContent = `📍 ${locText}`;
        }

        const TYPE_LABELS = { flat: "Flat", house: "Independent House", pg: "PG", shared: "Shared Room" };
        const FURN_LABELS = { furnished: "Furnished", semi: "Semi-Furnished", unfurnished: "Unfurnished" };
        const setTxt = (elId, val) => { const el = document.getElementById(elId); if (el) el.textContent = val; };
        setTxt("statType", TYPE_LABELS[p.property_type] || p.property_type || "—");
        setTxt("statFurnishing", FURN_LABELS[p.furnishing] || p.furnishing || "—");
        setTxt("statLocality", `${p.locality || "—"}, ${p.city || ""}`.replace(/,\s*$/, ""));
        setTxt("statAvailability", p.is_available ? "Available" : "Rented Out");

        const descEl = document.querySelector(".details-description");
        if (descEl && p.description) {
            descEl.innerHTML = `<p>${esc(p.description)}</p>`;
        }

        const amenitiesEl = document.querySelector(".amenities-grid");
        if (amenitiesEl && p.facilities?.length) {
            amenitiesEl.innerHTML = p.facilities.map((f) => `
                <div class="amenity-item">
                    <div><strong>${esc(f)}</strong><span>Available</span></div>
                </div>`).join("");
        }

        const rentEl = document.querySelector(".action-rent");
        if (rentEl) rentEl.innerHTML = `${fmtRent(p.rent_monthly)} <span>/ month</span>`;
        const depEl = document.querySelector(".action-deposit");
        if (depEl) depEl.textContent = `Security Deposit: ${fmtRent(p.deposit)}`;

        const sidebarCard = document.querySelector(".details-sidebar .card");
        const saveBtn = document.getElementById("saveFavBtn");
        const saveText = document.getElementById("saveFavText");

        if (p.contact_locked) {
            const lockBox = document.createElement("div");
            lockBox.className = "card";
            lockBox.style.cssText = "margin-top:16px;padding:14px;background:#EFF6FF;border:1px solid #BFDBFE;";
            lockBox.innerHTML = `
                <strong style="color:#1E3A8A;display:block;margin-bottom:6px;">Unlock Owner Contact &amp; Booking</strong>
                <p class="text-muted" style="font-size:0.875rem;margin-bottom:10px;">
                    Basic (Free) shows search results only. Upgrade to Direct Door Plus for owner contact, saving, visits, enquiries &amp; rental assistance.
                </p>
                <a href="subscription.html" class="btn btn-primary btn-full">Upgrade Plan →</a>`;
            sidebarCard?.appendChild(lockBox);

            const tabs = sidebarCard?.querySelector(".action-tabs");
            const vPanel = document.getElementById("panelVisit");
            const ePanel = document.getElementById("panelEnquiry");
            if (tabs) tabs.hidden = true;
            if (vPanel) vPanel.hidden = true;
            if (ePanel) ePanel.hidden = true;
            if (saveBtn) {
                saveBtn.onclick = () => { window.location.href = "/Pages/subscription.html"; };
                if (saveText) saveText.textContent = "Upgrade to Save Property";
            }
        } else if (p.owner_contact) {
            const contactBox = document.createElement("div");
            contactBox.style.cssText = "margin-top:16px;padding:12px;border-radius:8px;background:#F0FDFA;border:1px solid #99F6E4;font-size:0.875rem;";
            contactBox.innerHTML = `
                <strong style="color:#0F766E;display:block;margin-bottom:4px;">Direct Owner Contact</strong>
                <div>${esc(p.owner_contact.full_name)}</div>
                <div>${esc(p.owner_contact.phone || "No phone added")}</div>
                <div>${esc(p.owner_contact.email)}</div>`;
            sidebarCard?.querySelector(".action-card-price")?.after(contactBox);

            if (saveBtn) {
                const fetcher = window.apiFetch || fetch;
                if (window.currentUser?.role === "tenant") {
                    try {
                        const sr = await fetcher("/api/saved", { credentials: "same-origin" });
                        if (sr.ok) {
                            const sdata = await sr.json();
                            const alreadySaved = (sdata.properties || []).some((sp) => sp.id === p.id);
                            if (alreadySaved) {
                                saveBtn.setAttribute("aria-pressed", "true");
                                saveBtn.classList.add("saved");
                                if (saveText) saveText.textContent = "Saved to Properties";
                            }
                        }
                    } catch {
                        // Ignore pre-check error
                    }
                }
                saveBtn.onclick = async () => {
                    const isSaved = saveBtn.getAttribute("aria-pressed") === "true";
                    const r = await fetcher(`/api/saved/${encodeURIComponent(p.id)}`, {
                        method: isSaved ? "DELETE" : "POST",
                        credentials: "same-origin",
                    });
                    if (r.ok) {
                        const next = !isSaved;
                        saveBtn.setAttribute("aria-pressed", String(next));
                        saveBtn.classList.toggle("saved", next);
                        if (saveText) saveText.textContent = next ? "Saved to Properties" : "Save to Favourites";
                    }
                };
            }

            // Wire real Request Visit (POST /api/visits) & Send Enquiry (POST /api/enquiries)
            const fetcher = window.apiFetch || fetch;
            const SLOT_HOURS = {
                "10:00 AM - 12:00 PM": "10:00:00",
                "12:00 PM - 02:00 PM": "12:00:00",
                "03:00 PM - 05:00 PM": "15:00:00",
                "05:00 PM - 07:00 PM": "17:00:00",
            };

            const visitForm = document.getElementById("panelVisit");
            const visitFeedback = document.getElementById("visitFeedback");
            visitForm?.addEventListener("submit", async (e) => {
                e.preventDefault();
                if (!visitFeedback) return;
                const dateVal = document.getElementById("visitDate")?.value;
                const slotVal = document.getElementById("visitSlot")?.value;
                const noteVal = document.getElementById("visitNote")?.value.trim() || null;
                const timePart = SLOT_HOURS[slotVal] || "10:00:00";
                const localDate = new Date(`${dateVal}T${timePart}`);
                const res = await fetcher("/api/visits", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    credentials: "same-origin",
                    body: JSON.stringify({
                        property_id: p.id,
                        preferred_slot: localDate.toISOString(),
                        note: noteVal,
                    }),
                });
                const data = await res.json().catch(() => null);
                visitFeedback.hidden = false;
                if (res.ok) {
                    visitFeedback.style.color = "#065F46";
                    visitFeedback.textContent = "Visit request submitted! The owner will confirm your slot shortly.";
                    visitForm.reset();
                } else {
                    visitFeedback.style.color = "#991B1B";
                    visitFeedback.textContent = (Array.isArray(data?.detail) ? data.detail[0]?.msg : data?.detail) || "Could not schedule visit.";
                }
            });

            const enquiryForm = document.getElementById("panelEnquiry");
            const enquiryFeedback = document.getElementById("enquiryFeedback");
            enquiryForm?.addEventListener("submit", async (e) => {
                e.preventDefault();
                if (!enquiryFeedback) return;
                const msg = document.getElementById("enquiryMessage")?.value.trim() || "";
                const res = await fetcher("/api/enquiries", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    credentials: "same-origin",
                    body: JSON.stringify({ property_id: p.id, message: msg }),
                });
                const data = await res.json().catch(() => null);
                enquiryFeedback.hidden = false;
                if (res.ok) {
                    enquiryFeedback.style.color = "#065F46";
                    enquiryFeedback.textContent = "Message sent directly to the verified owner!";
                    enquiryForm.reset();
                } else {
                    enquiryFeedback.style.color = "#991B1B";
                    enquiryFeedback.textContent = (Array.isArray(data?.detail) ? data.detail[0]?.msg : data?.detail) || "Could not send enquiry.";
                }
            });
        }
    } catch {
        // Keep page intact if API is unavailable
    }
})();
