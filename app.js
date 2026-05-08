const state = {
  listCode: null,
  items: [],
  pollId: null,
};

const refs = {
  setupPanel: document.getElementById("setupPanel"),
  activeListPanel: document.getElementById("activeListPanel"),
  formPanel: document.getElementById("formPanel"),
  itemsPanel: document.getElementById("itemsPanel"),
  createListBtn: document.getElementById("createListBtn"),
  joinForm: document.getElementById("joinForm"),
  joinCodeInput: document.getElementById("joinCodeInput"),
  activeCode: document.getElementById("activeCode"),
  shareLink: document.getElementById("shareLink"),
  copyLinkBtn: document.getElementById("copyLinkBtn"),
  changeListBtn: document.getElementById("changeListBtn"),
  itemForm: document.getElementById("itemForm"),
  name: document.getElementById("name"),
  area: document.getElementById("area"),
  quantity: document.getElementById("quantity"),
  priority: document.getElementById("priority"),
  requestedBy: document.getElementById("requestedBy"),
  notes: document.getElementById("notes"),
  clearBoughtBtn: document.getElementById("clearBoughtBtn"),
  stats: document.getElementById("stats"),
  emptyState: document.getElementById("emptyState"),
  pendingList: document.getElementById("pendingList"),
  boughtList: document.getElementById("boughtList"),
};

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function activeShareUrl(code) {
  return `${location.origin}/?list=${encodeURIComponent(code)}`;
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.error || "Error de comunicación con el servidor");
  }
  return response.json();
}

function toggleAppVisibility(visible) {
  refs.setupPanel.classList.toggle("hidden", visible);
  refs.activeListPanel.classList.toggle("hidden", !visible);
  refs.formPanel.classList.toggle("hidden", !visible);
  refs.itemsPanel.classList.toggle("hidden", !visible);
  refs.stats.classList.toggle("hidden", !visible);
}

function renderStats() {
  const total = state.items.length;
  const bought = state.items.filter((it) => it.bought).length;
  const pending = total - bought;
  const farmacia = state.items.filter((it) => it.area === "Farmacia").length;

  refs.stats.innerHTML = `
    <article class="stat-card"><div class="label">Total</div><div class="value">${total}</div></article>
    <article class="stat-card"><div class="label">Pendientes</div><div class="value">${pending}</div></article>
    <article class="stat-card"><div class="label">Comprados</div><div class="value">${bought}</div></article>
    <article class="stat-card"><div class="label">Farmacia</div><div class="value">${farmacia}</div></article>
  `;
}

function itemCard(item) {
  const areaClass = item.area === "Farmacia" ? "farma" : "super";
  const highPriority = item.priority === "Alta" ? '<span class="badge high">Alta</span>' : "";
  const buyerInfo = item.requestedBy ? ` · Solicitó: ${escapeHtml(item.requestedBy)}` : "";
  const noteInfo = item.notes ? `<div class="meta">Nota: ${escapeHtml(item.notes)}</div>` : "";

  return `
    <article class="card ${item.bought ? "bought" : ""}">
      <h3>${escapeHtml(item.name)}</h3>
      <div class="meta">
        <span class="badge ${areaClass}">${escapeHtml(item.area)}</span>
        ${highPriority}
        Cant: ${escapeHtml(item.quantity)}${buyerInfo}
      </div>
      ${noteInfo}
      <div class="card-actions">
        <button data-action="toggle" data-id="${item.id}">${item.bought ? "Marcar pendiente" : "Marcar comprado"}</button>
        <button class="danger" data-action="delete" data-id="${item.id}">Eliminar</button>
      </div>
    </article>
  `;
}

function renderLists() {
  const sorted = [...state.items].sort((a, b) => a.name.localeCompare(b.name, "es"));
  const pending = sorted.filter((it) => !it.bought);
  const bought = sorted.filter((it) => it.bought);

  refs.emptyState.classList.toggle("hidden", sorted.length > 0);
  refs.pendingList.innerHTML = `<h3 class="block-title">Pendientes (${pending.length})</h3>${pending.map(itemCard).join("")}`;
  refs.boughtList.innerHTML = `<h3 class="block-title">Comprados (${bought.length})</h3>${bought.map(itemCard).join("")}`;
}

function render() {
  renderStats();
  renderLists();
}

async function loadItems() {
  if (!state.listCode) return;
  const data = await api(`/api/lists/${state.listCode}/items`);
  state.items = data.items;
  render();
}

function setActiveList(code) {
  const normalized = code.trim().toUpperCase();
  state.listCode = normalized;
  refs.activeCode.textContent = normalized;
  refs.shareLink.textContent = activeShareUrl(normalized);
  history.replaceState({}, "", `/?list=${encodeURIComponent(normalized)}`);
  toggleAppVisibility(true);
}

function startPolling() {
  if (state.pollId) clearInterval(state.pollId);
  state.pollId = setInterval(async () => {
    try {
      await loadItems();
    } catch {
      // Ignorar errores transitorios de red durante el polling.
    }
  }, 4000);
}

function resetForm() {
  refs.itemForm.reset();
  refs.quantity.value = 1;
  refs.area.value = "Supermercado";
  refs.priority.value = "Normal";
}

async function createList() {
  const data = await api("/api/lists", { method: "POST" });
  setActiveList(data.code);
  await loadItems();
  startPolling();
}

async function joinList(code) {
  if (!code || code.trim().length < 3) {
    alert("Ingresa un código válido.");
    return;
  }
  setActiveList(code);
  await loadItems();
  startPolling();
}

refs.createListBtn.addEventListener("click", async () => {
  try {
    await createList();
  } catch (error) {
    alert(error.message);
  }
});

refs.joinForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await joinList(refs.joinCodeInput.value);
    refs.joinCodeInput.value = "";
  } catch (error) {
    alert(error.message);
  }
});

refs.copyLinkBtn.addEventListener("click", async () => {
  if (!state.listCode) return;
  try {
    await navigator.clipboard.writeText(activeShareUrl(state.listCode));
    alert("Enlace copiado ✅");
  } catch {
    alert("No se pudo copiar automáticamente. Copia manualmente el enlace mostrado.");
  }
});

refs.changeListBtn.addEventListener("click", () => {
  if (state.pollId) clearInterval(state.pollId);
  state.pollId = null;
  state.listCode = null;
  state.items = [];
  toggleAppVisibility(false);
  history.replaceState({}, "", "/");
});

refs.itemForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!state.listCode) return;
  const name = refs.name.value.trim();
  const quantity = Number(refs.quantity.value);

  if (!name || Number.isNaN(quantity) || quantity <= 0) {
    alert("Completa el nombre y cantidad correctamente.");
    return;
  }

  const payload = {
    name,
    area: refs.area.value,
    quantity,
    priority: refs.priority.value,
    requestedBy: refs.requestedBy.value.trim(),
    notes: refs.notes.value.trim(),
  };

  try {
    await api(`/api/lists/${state.listCode}/items`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    resetForm();
    await loadItems();
  } catch (error) {
    alert(error.message);
  }
});

refs.clearBoughtBtn.addEventListener("click", async () => {
  if (!state.listCode) return;
  const ok = confirm("¿Limpiar todos los artículos comprados?");
  if (!ok) return;
  try {
    await api(`/api/lists/${state.listCode}/items/bought`, { method: "DELETE" });
    await loadItems();
  } catch (error) {
    alert(error.message);
  }
});

refs.itemsPanel.addEventListener("click", async (e) => {
  if (!state.listCode) return;
  const target = e.target;
  if (!(target instanceof HTMLElement)) return;

  const action = target.dataset.action;
  const id = Number(target.dataset.id);
  if (!action || Number.isNaN(id)) return;

  try {
    if (action === "toggle") {
      await api(`/api/lists/${state.listCode}/items/${id}/toggle`, { method: "PATCH" });
    }
    if (action === "delete") {
      await api(`/api/lists/${state.listCode}/items/${id}`, { method: "DELETE" });
    }
    await loadItems();
  } catch (error) {
    alert(error.message);
  }
});

function initFromUrl() {
  const params = new URLSearchParams(location.search);
  const code = params.get("list");
  if (!code) {
    toggleAppVisibility(false);
    return;
  }
  joinList(code).catch((error) => {
    alert(error.message);
    toggleAppVisibility(false);
  });
}

initFromUrl();
