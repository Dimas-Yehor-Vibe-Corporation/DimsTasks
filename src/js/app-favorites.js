const favoritesDialog = document.querySelector("#favorites");
const favoritesResults = document.querySelector("#favorites-results");
let favoriteWrite = Promise.resolve();

function favoriteSelection(store, ids) {
  return (store === "tasks" ? tasks : projects).filter(record => ids.has(record.id));
}

function favoriteActionLabel(isFavorite) {
  return isFavorite ? "Прибрати з улюбленого" : "Додати до улюбленого";
}

function syncFavoriteAction(kind, records) {
  const button = document.querySelector("#" + kind + "-favorite-action");
  button.hidden = !records.length;
  button.lastElementChild.textContent = favoriteActionLabel(records.length && records.every(record => record.isFavorite));
}

function syncFavoriteToggle(kind, record) {
  const button = document.querySelector("#" + kind + "-favorite");
  button.hidden = !record;
  button.setAttribute("aria-pressed", String(record?.isFavorite === true));
  button.setAttribute("aria-label", favoriteActionLabel(record?.isFavorite));
  syncFavoriteAction(kind, record ? [record] : []);
}

function toggleFavorites(store, records) {
  if (!records.length) return;
  const ids = new Set(records.map(record => record.id));
  favoriteWrite = favoriteWrite.then(async () => {
    if (!ensureCurrentDay()) return;
    const updates = new Map();
    const scope = favoriteSelection(store, ids);
    if (!scope.length) return;
    const isFavorite = !scope.every(record => record.isFavorite === true);
    const updatedAt = new Date().toISOString();
    await transact(store, "readwrite", (_tx, stores) => {
      for (const { id } of scope) {
        const request = stores[store].get(id);
        request.onsuccess = () => {
          if (!request.result) return;
          const changes = { isFavorite, updatedAt, ...(request.result.isFavorite !== isFavorite && { lastEditedAt: updatedAt }) };
          stores[store].put({ ...request.result, ...changes });
          updates.set(id, changes);
        };
      }
    });
    const apply = record => updates.has(record.id) ? { ...record, ...updates.get(record.id) } : record;
    if (store === "tasks") tasks = tasks.map(apply);
    else projects = projects.map(apply);
    syncFavoriteToggle("task", tasks.find(task => task.id === els.editor.dataset.taskId));
    syncFavoriteToggle("project", projects.find(project => project.id === activeProjectId));
    if (updates.size) toast(isFavorite ? "Додано до улюбленого" : "Прибрано з улюбленого");
  }).catch(() => toast("Не вдалося змінити улюблене"));
}

function renderFavorites() {
  favoritesResults.replaceChildren();
  for (const { type, title, records } of [
    { type: "task", title: "Завдання", records: tasks },
    { type: "project", title: "Проєкти", records: projects }
  ]) {
    const favorites = records.filter(record => record.isFavorite === true)
      .sort((a, b) => a.title.localeCompare(b.title, "uk"));
    if (!favorites.length) continue;
    const heading = document.createElement("h3");
    heading.textContent = title;
    const list = document.createElement("ul");
    for (const record of favorites) {
      const row = document.createElement("li");
      row.className = "global-search-result";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "global-search-open";
      button.textContent = record.title;
      if (type === "task") {
        const context = document.createElement("span");
        context.className = "global-search-meta";
        const project = projects.find(item => item.id === record.projectId);
        const list = lists.find(item => item.id === record.listId);
        context.textContent = project?.title || (list ? displayListTitle(list) : "");
        if (context.textContent) button.append(context);
      }
      button.addEventListener("click", () => {
        favoritesDialog.close();
        closeMainMenu({ fromHistory: true });
        if (type === "task") openTaskDetails(record);
        else {
          openProjects();
          openProject(record.id, { showOverdue: false });
        }
      });
      row.append(button);
      list.append(row);
    }
    favoritesResults.append(heading, list);
  }
  if (!favoritesResults.childElementCount) {
    const empty = document.createElement("p");
    empty.className = "global-search-meta";
    empty.textContent = "Торкніться зірочки у відкритому завданні чи проєкті, щоб додати його сюди.";
    favoritesResults.append(empty);
  }
}

document.querySelector("#favorites-open").addEventListener("click", async () => {
  await favoriteWrite;
  if (favoritesDialog.open) return;
  renderFavorites();
  favoritesDialog.showModal();
});
document.querySelector("#favorites-close").addEventListener("click", () => favoritesDialog.close());

for (const { id, store, selected, close } of [
  { id: "task", store: "tasks", selected: () => [els.editor.dataset.taskId], close: () => {
    closeTaskActionsMenu();
    els.taskActionsTrigger.focus();
  } },
  { id: "project", store: "projects", selected: () => [activeProjectId], close: () => closeProjectActions({ focus: true }) },
  { id: "selected-task", store: "tasks", selected: () => selectedTaskIds, close: () => closeTaskSelectionMore({ returnFocus: true }) },
  { id: "selected-upcoming", store: "tasks", selected: () => selectedTaskIds, close: () => closeUpcomingMenu({ restoreFocus: true }) },
  { id: "selected-step", store: "tasks", selected: () => selectedTaskIds, close: () => closeProjectSelectionMore({ focus: true }) },
  { id: "selected-project", store: "projects", selected: () => selectedProjectIds, close: () => {
    setOverviewSelectionMenu(false);
    overviewSelectionMore.focus();
  } }
]) {
  const toggle = () => toggleFavorites(store, favoriteSelection(store, new Set(selected())));
  document.querySelector("#" + id + "-favorite")?.addEventListener("click", toggle);
  document.querySelector("#" + id + "-favorite-action").addEventListener("click", () => {
    close();
    toggle();
  });
}
