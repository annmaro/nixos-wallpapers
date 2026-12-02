const PAGE_SIZE = 24;

const state = {
  baseUrl: "",
  wallpapers: [],
  filtered: [],
  activeCategory: "all",
  searchQuery: "",
  currentPage: 1,
  lightboxIndex: -1,
};

const els = {
  gallery: document.getElementById("gallery"),
  pagination: document.getElementById("pagination"),
  emptyState: document.getElementById("empty-state"),
  emptyMessage: document.getElementById("empty-message"),
  stats: document.getElementById("stats"),
  searchInput: document.getElementById("search-input"),
  categoryFilters: document.getElementById("category-filters"),
  themeToggle: document.getElementById("theme-toggle"),
  lightbox: document.getElementById("lightbox"),
  lightboxImg: document.getElementById("lightbox-img"),
  lightboxTitle: document.getElementById("lightbox-title"),
  lightboxDetails: document.getElementById("lightbox-details"),
  lightboxDownload: document.getElementById("lightbox-download"),
  lightboxCopy: document.getElementById("lightbox-copy"),
  lightboxClose: document.getElementById("lightbox-close"),
  lightboxPrev: document.getElementById("lightbox-prev"),
  lightboxNext: document.getElementById("lightbox-next"),
};

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  const units = ["B", "KB", "MB", "GB"];
  let idx = 0;
  let value = bytes;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

function buildObjectUrl(key) {
  const base = state.baseUrl.replace(/\/+$/, "");
  const encodedKey = key.split("/").map(encodeURIComponent).join("/");
  return `${base}/${encodedKey}`;
}

function getPreviewUrl(item) {
  if (item.thumb) return item.thumb;
  if (item.type === "video") return "";
  return buildObjectUrl(item.key);
}

async function downloadWallpaper(item, button) {
  const url = buildObjectUrl(item.key);
  const originalLabel = button.textContent;
  button.disabled = true;
  button.textContent = "Downloading…";

  try {
    const response = await fetch(url, { mode: "cors" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const blob = await response.blob();
    const blobUrl = URL.createObjectURL(blob);

    const anchor = document.createElement("a");
    anchor.href = blobUrl;
    anchor.download = item.name;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
  } catch {
    // Fallback if R2 CORS headers are not yet configured
    window.open(url, "_blank", "noopener,noreferrer");
  } finally {
    button.disabled = false;
    button.textContent = originalLabel;
  }
}

function renderCategories() {
  const categories = new Set(["all"]);
  for (const item of state.wallpapers) {
    if (item.category) categories.add(item.category);
  }

  els.categoryFilters.replaceChildren();
  if (categories.size <= 1) return;

  for (const category of categories) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "filter-pill";
    btn.textContent = category === "all" ? "All" : category;
    btn.setAttribute("aria-pressed", String(state.activeCategory === category));
    btn.addEventListener("click", () => {
      state.activeCategory = category;
      state.currentPage = 1;
      applyFilters();
    });
    els.categoryFilters.appendChild(btn);
  }
}

function applyFilters() {
  const query = state.searchQuery.trim().toLowerCase();
  state.filtered = state.wallpapers.filter((item) => {
    const matchesCategory =
      state.activeCategory === "all" || item.category === state.activeCategory;
    const matchesQuery =
      !query ||
      item.name.toLowerCase().includes(query) ||
      item.key.toLowerCase().includes(query);
    return matchesCategory && matchesQuery;
  });

  const totalPages = Math.max(1, Math.ceil(state.filtered.length / PAGE_SIZE));
  if (state.currentPage > totalPages) state.currentPage = totalPages;

  renderCategories();
  renderGallery();
}

function goToPage(page) {
  const totalPages = Math.max(1, Math.ceil(state.filtered.length / PAGE_SIZE));
  const nextPage = Math.min(Math.max(1, page), totalPages);
  if (nextPage === state.currentPage) return;

  state.currentPage = nextPage;
  renderGallery();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function getPageTokens(current, total) {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const tokens = [1];
  if (current > 3) tokens.push("...");
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  for (let p = start; p <= end; p += 1) tokens.push(p);
  if (current < total - 2) tokens.push("...");
  tokens.push(total);
  return tokens;
}

function renderPagination(totalPages) {
  els.pagination.replaceChildren();
  if (totalPages <= 1) {
    els.pagination.hidden = true;
    return;
  }

  els.pagination.hidden = false;

  const prevBtn = document.createElement("button");
  prevBtn.type = "button";
  prevBtn.className = "page-btn";
  prevBtn.textContent = "Previous";
  prevBtn.disabled = state.currentPage <= 1;
  prevBtn.addEventListener("click", () => goToPage(state.currentPage - 1));
  els.pagination.appendChild(prevBtn);

  for (const token of getPageTokens(state.currentPage, totalPages)) {
    if (token === "...") {
      const ellipsis = document.createElement("span");
      ellipsis.className = "page-ellipsis";
      ellipsis.textContent = "…";
      ellipsis.setAttribute("aria-hidden", "true");
      els.pagination.appendChild(ellipsis);
      continue;
    }

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "page-btn";
    btn.textContent = String(token);
    if (token === state.currentPage) {
      btn.setAttribute("aria-current", "page");
    }
    btn.addEventListener("click", () => goToPage(token));
    els.pagination.appendChild(btn);
  }

  const nextBtn = document.createElement("button");
  nextBtn.type = "button";
  nextBtn.className = "page-btn";
  nextBtn.textContent = "Next";
  nextBtn.disabled = state.currentPage >= totalPages;
  nextBtn.addEventListener("click", () => goToPage(state.currentPage + 1));
  els.pagination.appendChild(nextBtn);
}

function renderGallery() {
  els.gallery.replaceChildren();

  if (state.wallpapers.length === 0) {
    els.stats.textContent = "0 wallpapers";
    els.pagination.hidden = true;
    els.emptyState.hidden = false;
    els.emptyMessage.textContent =
      "No wallpapers in wallpapers.json yet. Run the Sync Wallpapers GitHub Action to populate from Cloudflare R2.";
    return;
  }

  if (state.filtered.length === 0) {
    els.stats.textContent = `0 of ${state.wallpapers.length} wallpapers`;
    els.pagination.hidden = true;
    els.emptyState.hidden = false;
    els.emptyMessage.textContent = "Try adjusting your search or category filter.";
    return;
  }

  els.emptyState.hidden = true;

  const totalPages = Math.max(1, Math.ceil(state.filtered.length / PAGE_SIZE));
  const startIndex = (state.currentPage - 1) * PAGE_SIZE;
  const pageItems = state.filtered.slice(startIndex, startIndex + PAGE_SIZE);
  const rangeStart = startIndex + 1;
  const rangeEnd = startIndex + pageItems.length;

  els.stats.textContent =
    state.filtered.length > PAGE_SIZE
      ? `Showing ${rangeStart}–${rangeEnd} of ${state.filtered.length} wallpapers`
      : `${state.filtered.length} of ${state.wallpapers.length} wallpapers`;

  const fragment = document.createDocumentFragment();
  pageItems.forEach((item, localIndex) => {
    const filteredIndex = startIndex + localIndex;
    const card = document.createElement("article");
    card.className = "card";

    const previewBtn = document.createElement("button");
    previewBtn.type = "button";
    previewBtn.className = "card-preview";
    previewBtn.setAttribute("aria-label", `Preview ${item.name}`);
    previewBtn.addEventListener("click", () => openLightbox(filteredIndex));

    const previewUrl = getPreviewUrl(item);
    if (previewUrl) {
      const img = document.createElement("img");
      img.src = previewUrl;
      img.alt = item.name;
      img.loading = "lazy";
      img.decoding = "async";
      previewBtn.appendChild(img);
    } else {
      const fallback = document.createElement("span");
      fallback.className = "preview-fallback";
      fallback.textContent = "Video preview unavailable";
      previewBtn.appendChild(fallback);
    }

    if (item.type === "video") {
      const badge = document.createElement("span");
      badge.className = "media-badge";
      badge.textContent = "VIDEO";
      previewBtn.appendChild(badge);
    }

    const footer = document.createElement("div");
    footer.className = "card-footer";

    const info = document.createElement("div");
    info.className = "card-info";

    const title = document.createElement("h2");
    title.className = "card-title";
    title.textContent = item.name;
    title.title = item.key;

    const meta = document.createElement("p");
    meta.className = "card-meta";
    const metaParts = [
      item.type === "video" ? "video" : "",
      item.category || "root",
      formatBytes(item.size),
    ].filter(Boolean);
    meta.textContent = metaParts.join(" · ");

    info.append(title, meta);

    const dlBtn = document.createElement("button");
    dlBtn.type = "button";
    dlBtn.className = "btn btn-primary";
    dlBtn.textContent = "Download";
    dlBtn.addEventListener("click", () => downloadWallpaper(item, dlBtn));

    footer.append(info, dlBtn);
    card.append(previewBtn, footer);
    fragment.appendChild(card);
  });

  els.gallery.appendChild(fragment);
  renderPagination(totalPages);
}

function updateLightbox() {
  const item = state.filtered[state.lightboxIndex];
  if (!item) return;

  const previewUrl = getPreviewUrl(item);
  els.lightboxImg.src = previewUrl;
  els.lightboxImg.alt = item.name;
  els.lightboxImg.hidden = !previewUrl;
  els.lightboxTitle.textContent = item.name;

  const details = [
    item.type === "video" ? "video" : "",
    item.category || "root",
    formatBytes(item.size),
  ].filter(Boolean);
  els.lightboxDetails.textContent = details.join(" · ");

  els.lightboxPrev.hidden = state.filtered.length <= 1;
  els.lightboxNext.hidden = state.filtered.length <= 1;
}

function openLightbox(index) {
  state.lightboxIndex = index;
  updateLightbox();
  if (!els.lightbox.open) {
    els.lightbox.showModal();
  }
}

function stepLightbox(delta) {
  if (state.filtered.length <= 1) return;
  state.lightboxIndex =
    (state.lightboxIndex + delta + state.filtered.length) % state.filtered.length;
  updateLightbox();
}

function initTheme() {
  const saved = localStorage.getItem("theme");
  if (saved === "light" || saved === "dark") {
    document.documentElement.dataset.theme = saved;
  }
  els.themeToggle.addEventListener("click", () => {
    const current = document.documentElement.dataset.theme;
    const prefersLight = window.matchMedia("(prefers-color-scheme: light)").matches;
    const isLight = current ? current === "light" : prefersLight;
    const next = isLight ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("theme", next);
  });
}

function bindEvents() {
  els.searchInput.addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    state.currentPage = 1;
    applyFilters();
  });

  els.lightboxClose.addEventListener("click", () => els.lightbox.close());
  els.lightbox.addEventListener("click", (e) => {
    if (e.target === els.lightbox) els.lightbox.close();
  });

  els.lightboxPrev.addEventListener("click", () => stepLightbox(-1));
  els.lightboxNext.addEventListener("click", () => stepLightbox(1));

  els.lightboxDownload.addEventListener("click", () => {
    const item = state.filtered[state.lightboxIndex];
    if (item) downloadWallpaper(item, els.lightboxDownload);
  });

  els.lightboxCopy.addEventListener("click", async () => {
    const item = state.filtered[state.lightboxIndex];
    if (!item) return;
    const original = els.lightboxCopy.textContent;
    try {
      await navigator.clipboard.writeText(buildObjectUrl(item.key));
      els.lightboxCopy.textContent = "Copied!";
    } catch {
      els.lightboxCopy.textContent = "Copy failed";
    }
    setTimeout(() => {
      els.lightboxCopy.textContent = original;
    }, 1500);
  });

  document.addEventListener("keydown", (e) => {
    if (!els.lightbox.open) return;
    if (e.key === "ArrowLeft") stepLightbox(-1);
    if (e.key === "ArrowRight") stepLightbox(1);
  });
}

async function init() {
  initTheme();
  bindEvents();

  try {
    const res = await fetch("wallpapers.json", { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.baseUrl = data.baseUrl || "";
    state.wallpapers = Array.isArray(data.wallpapers) ? data.wallpapers : [];
    applyFilters();
  } catch (err) {
    els.stats.textContent = "Failed to load wallpapers.json";
    els.emptyState.hidden = false;
    els.emptyMessage.textContent = `Could not load wallpaper manifest (${err.message}).`;
  }
}

init();
