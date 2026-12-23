let editingSlideId = null;

function heroAuthHeaders(extra = {}) {
  return {
    ...extra,
    "x-admin-key": localStorage.getItem("adminKey") || ""
  };
}

function resetSlideForm() {
  editingSlideId = null;
  const titleEl = document.getElementById("title");
  const subtitleEl = document.getElementById("subtitle");
  const btnTextEl = document.getElementById("buttonText");
  const btnLinkEl = document.getElementById("buttonLink");
  const imageEl = document.getElementById("image");
  const fileEl = document.getElementById("heroImageFile");
  const previewEl = document.getElementById("heroPreview");
  const statusEl = document.getElementById("uploadStatus");
  const saveBtn = document.querySelector('button[onclick="saveSlide()"]');

  if (titleEl) titleEl.value = "";
  if (subtitleEl) subtitleEl.value = "";
  if (btnTextEl) btnTextEl.value = "";
  if (btnLinkEl) btnLinkEl.value = "";
  if (imageEl) imageEl.value = "";
  if (fileEl) fileEl.value = "";
  if (previewEl) previewEl.style.display = "none";
  if (statusEl) statusEl.innerHTML = "";
  if (saveBtn) saveBtn.innerHTML = "➕ Add Hero Slide";
}

async function loadSlides() {
  const list = document.getElementById("slidesList");
  if (!list) return;
  if (!list.children.length) list.innerHTML = "<h3>Loading...</h3>";

  try {
    const res = await adminFetch("/api/hero-slides");
    const json = await res.json();

    if (!res.ok || !json.success) {
      list.innerHTML = `<h3 style="color:#d71920">${json.message || "Unable to load slides"}</h3>`;
      return;
    }

    const slides = Array.isArray(json.data) ? json.data : [];
    window.heroSlides = slides;

    if (slides.length === 0) {
      list.innerHTML = `<h3>No Hero Slides Found</h3>`;
      return;
    }

    list.innerHTML = slides
      .map(
        (slide, idx) => `
      <div class="card" style="margin-bottom:20px;padding:18px;border-radius:16px;">
        <img
          src="${escapeHTML(slide.image?.trim() || "/images/no-image.svg")}"
          style="width:220px;height:140px;object-fit:cover;border-radius:12px;display:block;margin-bottom:14px;"
          onerror="this.onerror=null;this.src='/images/no-image.svg'"
          alt="${escapeHTML(slide.title || "Slide")}"
        >
        <h2>${escapeHTML(slide.title || "Untitled Slide")}</h2>
        <p>${escapeHTML(slide.subtitle || "")}</p>
        <p><b>Button :</b> ${escapeHTML(slide.button_text || "-")}</p>
        <p><b>Link :</b> ${escapeHTML(slide.button_link || "-")}</p>
        <p><b>Status :</b> ${slide.active ? "🟢 Active" : "🔴 Disabled"}</p>
        <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn small" onclick="toggleSlide(${slide.id}, ${!slide.active})">
            ${slide.active ? "🚫 Disable" : "✅ Activate"}
          </button>
          <button type="button" class="btn gray small" ${idx === 0 ? "disabled" : ""} onclick="moveSlide(${slide.id},'up')">⬆</button>
          <button type="button" class="btn gray small" ${idx === slides.length - 1 ? "disabled" : ""} onclick="moveSlide(${slide.id},'down')">⬇</button>
          <button type="button" class="btn gray small" onclick="editSlide(${slide.id})">✏ Edit</button>
          <button type="button" class="btn small" style="background:#d32f2f;color:white;" onclick="deleteSlide(${slide.id})">🗑 Delete</button>
        </div>
      </div>
    `
      )
      .join("");
  } catch (err) {
    console.error(err);
    list.innerHTML = `<h3 style="color:#d71920">Server Error</h3>`;
  }
}

async function uploadHeroImage() {
  const fileInput = document.getElementById("heroImageFile");
  const statusEl = document.getElementById("uploadStatus");
  if (!fileInput || !fileInput.files.length) {
    alert("Please choose an image.");
    return;
  }

  if (!validAdminImage(fileInput.files[0])) return;
  const controls = document.querySelectorAll("#uploadHeroBtn, #heroImageFile, button[onclick='saveSlide()'], #slidesList button:not(:disabled)");
  controls.forEach(control => control.disabled = true);
  const formData = new FormData();
  formData.append("image", fileInput.files[0]);
  if (statusEl) statusEl.innerHTML = "⏳ Uploading...";

  try {
    const res = await adminFetch("/api/upload-hero", {
      method: "POST",
      headers: heroAuthHeaders(),
      body: formData
    });
    const json = await res.json();
    if (!res.ok || !json.success || !json.url) {
      if (statusEl) statusEl.innerHTML = "❌ Upload Failed";
      alert(json.message || "Upload Failed");
      return;
    }

    document.getElementById("image").value = json.url;
    fileInput.value = "";
    const preview = document.getElementById("heroPreview");
    if (preview) {
      preview.src = json.url;
      preview.style.display = "block";
    }
    if (statusEl) statusEl.innerHTML = "✅ Upload Complete";
  } catch (err) {
    console.error(err);
    if (statusEl) statusEl.innerHTML = "❌ Upload Failed";
    alert(err.message || "Upload Failed");
  } finally {
    controls.forEach(control => control.disabled = false);
  }
}

async function saveSlide() {
  const title = document.getElementById("title").value.trim();
  const subtitle = document.getElementById("subtitle").value.trim();
  const button_text = document.getElementById("buttonText").value.trim();
  const button_link = document.getElementById("buttonLink").value.trim();
  const image = document.getElementById("image").value.trim();
  if (document.getElementById("heroImageFile").files.length || !image) {
    return alert("Upload the selected image before saving the slide.");
  }

  if (!title) {
    alert("Please enter Slide Title");
    return;
  }

  const isEditing = Boolean(editingSlideId);
  const url = isEditing ? "/api/hero-slides/" + editingSlideId : "/api/hero-slides";
  const method = isEditing ? "PUT" : "POST";

  try {
    const res = await adminFetch(url, {
      method,
      headers: heroAuthHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ title, subtitle, button_text, button_link, image, active: isEditing ? window.heroSlides.find(s => s.id === editingSlideId)?.active : true })
    });

    const json = await res.json();
    if (res.ok && json.success) {
      alert(isEditing ? "Hero Slide Updated Successfully" : "Hero Slide Added Successfully");
      resetSlideForm();
      await loadSlides();
    } else {
      alert(json.message || "Failed to save slide");
    }
  } catch (err) {
    console.error(err);
    alert("Network error while saving slide");
  }
}

async function toggleSlide(id, active) {
  const slide = (window.heroSlides || []).find((s) => s.id === id);
  if (!slide) return;

  try {
    const res = await adminFetch("/api/hero-slides/" + id, {
      method: "PUT",
      headers: heroAuthHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        title: slide.title,
        subtitle: slide.subtitle,
        button_text: slide.button_text,
        button_link: slide.button_link,
        image: slide.image,
        active
      })
    });

    const data = await res.json();
    if (res.ok && data.success) {
      await loadSlides();
    } else {
      alert(data.message || "Unable to update status.");
    }
  } catch (err) {
    console.error(err);
    alert("Network error while updating slide status");
  }
}

async function deleteSlide(id) {
  if (!confirm("Delete this Hero Slide?")) return;
  try {
    const res = await adminFetch("/api/hero-slides/" + id, {
      method: "DELETE",
      headers: heroAuthHeaders()
    });
    const data = await res.json();
    if (res.ok && data.success) {
      alert("Hero Slide Deleted Successfully");
      await loadSlides();
    } else {
      alert(data.message || "Delete Failed");
    }
  } catch (err) {
    console.error(err);
    alert("Network error while deleting slide");
  }
}

async function moveSlide(id, direction) {
  const slides = [...(window.heroSlides || [])];
  const index = slides.findIndex((s) => s.id === id);
  if (index === -1) return;
  if (direction === "up" && index === 0) return;
  if (direction === "down" && index === slides.length - 1) return;

  const swapIndex = direction === "up" ? index - 1 : index + 1;
  [slides[index], slides[swapIndex]] = [slides[swapIndex], slides[index]];

  const payload = slides.map((s, i) => ({ id: s.id, sort_order: i + 1 }));
  try {
    const res = await adminFetch("/api/hero-slides/reorder", {
      method: "PUT",
      headers: heroAuthHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ slides: payload })
    });

    const json = await res.json();
    if (res.ok && json.success) {
      await loadSlides();
    } else {
      alert(json.message || "Unable to reorder");
    }
  } catch (err) {
    console.error(err);
    alert("Network error while reordering slides");
  }
}

function editSlide(id) {
  const slide = (window.heroSlides || []).find((s) => s.id === id);
  if (!slide) return;

  editingSlideId = id;
  document.getElementById("heroImageFile").value = "";
  document.getElementById("uploadStatus").textContent = "";
  document.getElementById("title").value = slide.title || "";
  document.getElementById("subtitle").value = slide.subtitle || "";
  document.getElementById("buttonText").value = slide.button_text || "";
  document.getElementById("buttonLink").value = slide.button_link || "";
  document.getElementById("image").value = slide.image || "";

  const preview = document.getElementById("heroPreview");
  if (preview) {
    if (slide.image) {
      preview.src = slide.image;
      preview.style.display = "block";
    } else {
      preview.style.display = "none";
    }
  }

  const saveBtn = document.querySelector('button[onclick="saveSlide()"]');
  if (saveBtn) saveBtn.innerHTML = "💾 Update Hero Slide";
  window.scrollTo({ top: 0, behavior: "smooth" });
}

window.addEventListener("load", loadSlides);
