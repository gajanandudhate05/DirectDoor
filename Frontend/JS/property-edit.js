(async function initPropertyEdit() {
    const form = document.getElementById("propertyForm");
    if (!form) return;

    const editId = new URLSearchParams(window.location.search).get("edit");
    let existingImageUrl = null;
    const submitBtn = form.querySelector('button[type="submit"]');
    const actionsEl = form.querySelector(".form-actions");

    const msgEl = document.createElement("p");
    msgEl.setAttribute("role", "alert");
    msgEl.hidden = true;
    msgEl.style.cssText = "margin-bottom:12px;padding:10px 12px;border-radius:8px;font-size:0.9rem;font-weight:500;";
    actionsEl?.parentNode?.insertBefore(msgEl, actionsEl);

    function showMsg(text, isError = true) {
        msgEl.textContent = text;
        msgEl.hidden = false;
        msgEl.style.backgroundColor = isError ? "#FEE2E2" : "#D1FAE5";
        msgEl.style.color = isError ? "#991B1B" : "#065F46";
        msgEl.style.border = isError ? "1px solid #FECACA" : "1px solid #A7F3D0";
    }

    const FAC_MAP = {
        covered_parking: "parking",
        power_backup: "power-backup",
    };

    const REVERSE_FAC_MAP = {
        parking: "covered_parking",
        "power-backup": "power_backup",
    };

    if (editId) {
        try {
            const fetcher = window.apiFetch || fetch;
            const res = await fetcher("/api/owner/properties", { credentials: "same-origin" });
            if (res.ok) {
                const { properties = [] } = await res.json();
                const prop = properties.find((p) => String(p.id) === String(editId));
                if (prop) {
                    document.getElementById("propertyTitle").value = prop.title || "";
                    document.getElementById("propertyType").value = prop.property_type || "flat";
                    document.getElementById("description").value = prop.description || "";
                    document.getElementById("city").value = prop.city || "";
                    document.getElementById("locality").value = prop.locality || "";
                    document.getElementById("streetAddress").value = prop.address || "";
                    document.getElementById("monthlyRent").value = prop.rent_monthly || "";
                    document.getElementById("securityDeposit").value = prop.deposit ?? 0;
                    existingImageUrl = prop.image_url || null;
                    if (existingImageUrl) {
                        const grid = document.getElementById("previewGrid");
                        if (grid) {
                            const item = document.createElement("div");
                            item.className = "preview-item";
                            const img = document.createElement("img");
                            img.src = existingImageUrl;
                            img.alt = prop.title || "Current property photo";
                            const btn = document.createElement("button");
                            btn.type = "button";
                            btn.className = "remove-thumb";
                            btn.setAttribute("aria-label", "Remove photo");
                            btn.textContent = "×";
                            btn.addEventListener("click", () => { existingImageUrl = null; });
                            const label = document.createElement("span");
                            label.className = "preview-label";
                            label.textContent = "Saved photo";
                            item.append(img, btn, label);
                            grid.appendChild(item);
                        }
                    }
                    const activeFacs = new Set(
                        (prop.facilities || "").split(",").map((f) => REVERSE_FAC_MAP[f] || f)
                    );
                    form.querySelectorAll('input[name="amenities[]"]').forEach((cb) => {
                        cb.checked = activeFacs.has(cb.value);
                    });
                    if (submitBtn) submitBtn.textContent = "Save Changes & Resubmit";
                }
            }
        } catch {
            showMsg("Could not load existing property details.");
        }
    }

    form.addEventListener("submit", async (e) => {
        e.preventDefault();
        msgEl.hidden = true;

        const facilities = Array.from(form.querySelectorAll('input[name="amenities[]"]:checked'))
            .map((cb) => FAC_MAP[cb.value] || cb.value);

        const payload = {
            title: document.getElementById("propertyTitle").value.trim(),
            description: document.getElementById("description").value.trim(),
            property_type: document.getElementById("propertyType").value,
            furnishing: facilities.includes("furnished") ? "furnished" : "unfurnished",
            city: document.getElementById("city").value.trim(),
            locality: document.getElementById("locality").value.trim(),
            address: document.getElementById("streetAddress").value.trim(),
            rent_monthly: Number(document.getElementById("monthlyRent").value),
            deposit: Number(document.getElementById("securityDeposit").value || 0),
            facilities,
            image_url: existingImageUrl,
        };

        const url = editId
            ? `/api/owner/properties/${encodeURIComponent(editId)}`
            : "/api/owner/properties";
        const method = editId ? "PUT" : "POST";

        const origText = submitBtn?.textContent || "Submit";
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = "Submitting...";
        }

        try {
            const fetcher = window.apiFetch || fetch;
            if (window.ddSelectedPhotoFile) {
                const file = window.ddSelectedPhotoFile;
                if (file.size > 5 * 1024 * 1024) {
                    showMsg("Image must be 5 MB or smaller.");
                    return;
                }
                const upRes = await fetcher("/api/owner/properties/upload-image", {
                    method: "POST",
                    headers: { "Content-Type": file.type || "application/octet-stream" },
                    credentials: "same-origin",
                    body: file,
                });
                const upData = await upRes.json().catch(() => null);
                if (upRes.status === 401) {
                    window.location.href = "/Pages/login.html";
                    return;
                }
                if (!upRes.ok || !upData?.image_url) {
                    showMsg(upData?.detail || "Could not upload image. Use JPG, PNG, or WEBP (max 5 MB).");
                    return;
                }
                payload.image_url = upData.image_url;
                existingImageUrl = upData.image_url;
                window.ddSelectedPhotoFile = null;
            }
            const res = await fetcher(url, {
                method,
                headers: { "Content-Type": "application/json" },
                credentials: "same-origin",
                body: JSON.stringify(payload),
            });
            const data = await res.json().catch(() => null);
            if (res.status === 401) {
                window.location.href = "/Pages/login.html";
                return;
            }
            if (!res.ok) {
                const detail = Array.isArray(data?.detail) ? data.detail[0]?.msg : data?.detail;
                showMsg(detail || "Could not submit property. Please check all fields.");
                return;
            }
            showMsg("Property submitted for admin approval! Redirecting...", false);
            setTimeout(() => {
                window.location.href = "/Pages/ManageProperty.html";
            }, 900);
        } catch {
            showMsg("Network error. Make sure the backend server is running.");
        } finally {
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = origText;
            }
        }
    });
})();
