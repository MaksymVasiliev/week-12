// Картотека Ріка і Морті — застосунок для полювання на баги (тиждень 12)
const API = "https://rickandmortyapi.com/api/character";
const app = document.getElementById("app");

const state = {
  status: "ready",              // "loading" | "ready" | "error" | "empty"
  characters: [],
  info: { next: null, prev: null, pages: 0 },
  query: "",
  page: 1,
  statusFilter: "",             // "" | "alive" | "dead" | "unknown"
  error: null,
  favorites: JSON.parse(localStorage.getItem("favorites")) || [],
  notes: JSON.parse(localStorage.getItem("notes")) || {},
  onlyFavorites: false,
  selectedId: null,
  noteError: null,
};

let currentRequest = 0; // лічильник запитів: відповіді старіших запитів ігноруємо

function save() {
  localStorage.setItem("favorites", JSON.stringify(state.favorites));
  localStorage.setItem("notes", JSON.stringify(state.notes));
}

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children);
  return node;
}

function visibleCharacters() {
  let list = state.characters;
  if (state.onlyFavorites) list = list.filter((c) => state.favorites.includes(c.id));
  return list;
}

function render() {
  app.replaceChildren();

  const searchForm = el("form", { id: "search-form" },
    el("input", { id: "search", name: "q", placeholder: "Ім'я персонажа", value: state.query }),
    el("button", { textContent: "Шукати" }),
  );
  const onlyFav = el("label", { htmlFor: "only-favorite" },
    el("input", { type: "checkbox", id: "only-favorites", checked: state.onlyFavorites }),
    " лише обрані",
  );
  const statusSelect = el("select", { id: "status-filter" },
    el("option", { value: "", textContent: "Усі статуси" }),
    el("option", { value: "alive", textContent: "Живі" }),
    el("option", { value: "dead", textContent: "Мертві" }),
    el("option", { value: "unknown", textContent: "Невідомо" }),
  );
  statusSelect.value = state.statusFilter;
  const randomBtn = el("button", { id: "random", type: "button", textContent: "🎲 Випадковий" });
  const favCount = el("span", { id: "fav-count", textContent: "обраних: " + state.favorites.length });
  app.append(el("div", { className: "toolbar" }, searchForm, onlyFav, statusSelect, randomBtn, favCount));

  if (state.status === "loading") { app.append(el("p", { className: "loading", textContent: "Завантаження…" })); return; }
  if (state.status === "error") { app.append(el("p", { className: "error", textContent: "Не вдалося завантажити: " + state.error })); return; }
  if (state.status === "empty") { app.append(el("p", { className: "empty", textContent: "Нічого не знайдено" })); return; }

  const list = visibleCharacters();
  if (!list.length) app.append(el("p", { className: "empty", textContent: "Нічого не знайдено" }));

  const ul = el("ul", { className: "cards" });
  for (const c of list) {
    const isFav = state.favorites.includes(c.id);
    const li = el("li", { className: "card" + (isFav ? " favorite" : "") + (c.id === state.selectedId ? " selected" : "") });
    li.dataset.id = c.id;
    li.append(
      el("img", { src: c.image, alt: c.name, loading: "lazy" }),
      el("div", { className: "name", textContent: c.name }),
      el("div", { className: "meta", textContent: c.status + " · " + c.species }),
      el("button", { className: "fav", type: "button", textContent: isFav ? "★ в обраних" : "☆ в обрані" }),
    );
    if (state.notes[c.id]) li.append(el("div", { className: "note", textContent: state.notes[c.id] }));
    ul.append(li);
  }
  app.append(ul);

  searchForm.append(el("div", { className: "pager" },
    el("button", { id: "prev", type: "button", textContent: "← Назад", disabled: state.page <= 1 }),
    el("span", { id: "page-info", textContent: "сторінка " + state.page + (state.info.pages ? " з " + state.info.pages : "") }),
    el("button", { id: "next", type: "button", textContent: "Далі →", disabled: !state.info.next }),
  ));

  const selected = state.characters.find((c) => c.id === state.selectedId);
  const noteForm = el("form", { id: "note-form" },
    el("span", { textContent: selected ? "Нотатка для " + selected.name + ": " : "Оберіть картку, щоб додати нотатку" }),
    el("input", { name: "note", placeholder: "Текст нотатки", disabled: !selected }),
    el("button", { textContent: "Зберегти", disabled: !selected }),
  );
  app.append(noteForm);
  if (state.noteError) app.append(el("p", { className: "error", textContent: state.noteError }));
}

async function load() {
  const requestId = ++currentRequest;
  state.status = "loading";
  render();
  try {
    const params = new URLSearchParams({ page: state.page });
    if (state.query) params.set("name", state.query);
    const response = await fetch(API + "?" + params);
    if (requestId !== currentRequest) return;
    if (response.status === 404) { state.status = "empty"; render(); return; }
    if (!response.ok) throw new Error("HTTP " + response.status);
    const data = await response.json();
    if (requestId !== currentRequest) return;
    state.characters = data.results;
    state.info = data.info;
    state.status = "ready";
    render();
  } catch (e) {
    if (requestId !== currentRequest) return;
    state.status = "error";
    state.error = e.message;
    render();
  }
}

async function loadRandom() {
  const requestId = ++currentRequest;
  state.status = "loading";
  render();
  try {
    const id = Math.floor(Math.random() * 826) + 1;
    const response = await fetch(API + "/" + id);
    if (requestId !== currentRequest) return;
    if (!response.ok) throw new Error("HTTP " + response.status);
    const c = await response.json();
    state.characters = [c];
    state.info = { next: null, prev: null, pages: 0 };
    state.status = "ready";
  } catch (e) {
    if (requestId !== currentRequest) return;
    state.status = "error";
    state.error = e.message;
  }
  render();
}

function onSubmit(e) {
  e.preventDefault();
  if (e.target.id === "search-form") {
    state.query = new FormData(e.target).get("q");
    state.page = 1;
    load();
  }
  if (e.target.id === "note-form") {
    const text = new FormData(e.target).get("note").trim();
    if (!text) { state.noteError = "Введіть нотатку"; render(); return; }
    state.notes[state.selectedId] = text;
    state.noteError = null;
    save();
    render();
  }
}

app.addEventListener("submit", onSubmit);

app.addEventListener("click", (e) => {
  if (e.target.id === "next" && state.info.next) { state.page++; load(); return; }
  if (e.target.id === "prev" && state.info.prev) { state.page--; load(); return; }
  if (e.target.id === "random") { loadRandom(); return; }
  const card = e.target.closest(".card");
  if (!card) return;
  const id = Number(card.dataset.id);
  if (e.target.closest(".fav")) {
    state.favorites = state.favorites.includes(id) ? state.favorites.filter((x) => x !== id) : [...state.favorites, id];
    save();
  } else {
    state.selectedId = id;
    state.noteError = null;
  }
  render();
});

app.addEventListener("change", (e) => {
  if (e.target.id === "only-favorites") { state.onlyFavorites = e.target.checked; render(); }
  if (e.target.id === "status-filter") {
    state.statusFilter = e.target.value;
    app.querySelectorAll(".card").forEach((li) => {
      const status = li.querySelector(".meta").textContent.split(" · ")[0].toLowerCase();
      li.style.display = !state.statusFilter || status === state.statusFilter ? "" : "none";
    });
  }
});

render();
load();
