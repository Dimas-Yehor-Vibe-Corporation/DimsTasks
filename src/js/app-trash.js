function setTrashMenu(open) {
  trashMenu.hidden = !open;
  trashMenuTrigger.setAttribute("aria-expanded", String(open));
  if (open) document.getElementById("trash-clear").focus();
}

function showTrashView(detailId = null) {
  trashDetailId = trashView.entries.some(entry => entry.id === detailId) ? detailId : null;
  setTrashMenu(false);
  renderTrash();
  scheduleMobileNavigationRecord();
  (trashDetailId ? document.getElementById("trash-detail-title") : document.getElementById("trash-back")).focus();
}

function openTrash({ fromHistory = false, detailId = null } = {}) {
  trashScreen.hidden = false;
  showTrashView(detailId);
  if (!mobileNavigationEnabled() && !fromHistory) history.pushState({ trash: true }, "");
  void inspectTrash();
}

function closeTrash({ fromHistory = false } = {}) {
  if (trashScreen.hidden) return;
  if (!fromHistory && !mobileNavigationEnabled() && history.state?.trash) { history.back(); return; }
  trashScreen.hidden = true;
  trashDetailId = null;
  setTrashMenu(false);
  if (trashConfirmDialog.open) trashConfirmDialog.close();
  if (trashRetentionDialog.open) trashRetentionDialog.close();
  document.getElementById("trash-open").focus({ preventScroll: true });
}

function trashDaysLabel(days) { return days === 2 ? "2 дні" : `${days} днів`; }

function trashEntrySummary(entry) {
  if (entry.type === "project") return `Проєкт · Кількість кроків — ${entry.steps.length}`;
  const type = entry.type === "step" ? "Крок" : "Завдання";
  return entry.sourceTitle ? `${type} · ${entry.sourceTitle}` : type;
}

function trashExpiryLabel(entry) {
  return `Видалиться ${trashDateFormat.format(trashExpiresAt(entry, trashView.days))}`;
}

function renderTrash() {
  if (trashScreen.hidden) return;
  const entry = trashView.entries.find(item => item.id === trashDetailId);
  if (!entry) trashDetailId = null;
  document.getElementById("trash-title").textContent = entry
    ? { project: "Видалений проєкт", step: "Видалений крок", task: "Видалене завдання" }[entry.type] : "Кошик";
  document.getElementById("trash-overview").hidden = Boolean(entry);
  document.getElementById("trash-detail").hidden = !entry;
  trashMenuTrigger.hidden = Boolean(entry) || !trashView.entries.length;
  if (trashMenuTrigger.hidden) setTrashMenu(false);
  document.getElementById("trash-days").textContent = trashDaysLabel(trashView.days);
  if (!entry) {
    document.getElementById("trash-empty").hidden = trashView.entries.length > 0;
    const list = document.getElementById("trash-list");
    const focusedId = list.contains(document.activeElement) ? document.activeElement.dataset.trashId : null;
    list.replaceChildren(...trashView.entries.map(item => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "settings-row";
      button.dataset.trashId = item.id;
      const copy = document.createElement("span");
      copy.className = "settings-copy";
      const title = document.createElement("strong");
      title.textContent = item.entity.title;
      const summary = document.createElement("small");
      summary.textContent = trashEntrySummary(item);
      const expiry = document.createElement("small");
      expiry.textContent = trashExpiryLabel(item);
      const arrow = document.createElement("span");
      arrow.setAttribute("aria-hidden", "true");
      arrow.textContent = "›";
      copy.append(title, summary, expiry);
      button.append(copy, arrow);
      if (focusedId === item.id) queueMicrotask(() => button.focus({ preventScroll: true }));
      return button;
    }));
    return;
  }
  document.getElementById("trash-detail-title").textContent = entry.entity.title;
  const completed = entry.steps.filter(isTaskCompleted).length;
  document.getElementById("trash-detail-summary").textContent = trashEntrySummary(entry)
    + (completed ? ` · Завершено — ${completed}` : "");
  document.getElementById("trash-detail-deleted").textContent = `Видалено ${trashDateFormat.format(Date.parse(entry.createdAt))}`;
  document.getElementById("trash-detail-expiration").textContent = trashExpiryLabel(entry);
  const description = document.getElementById("trash-detail-description");
  description.textContent = entry.entity.description;
  description.hidden = !entry.entity.description;
  const missingParent = entry.type === "step" && !projects.some(project => project.id === entry.entity.projectId);
  const parentEntry = missingParent && trashView.entries.find(item => item.type === "project" && item.entity.id === entry.entity.projectId);
  const help = document.getElementById("trash-parent-help");
  help.hidden = !missingParent;
  help.textContent = parentEntry ? "Проєкт у кошику. Відновіть спочатку проєкт або відновіть крок як окреме завдання."
    : "Проєкт видалено. Цей крок можна відновити як окреме завдання.";
  const parentButton = document.getElementById("trash-parent");
  parentButton.hidden = !parentEntry;
  parentButton.dataset.trashId = parentEntry?.id || "";
  const restore = document.getElementById("trash-restore");
  restore.textContent = missingParent ? "Відновити як окреме завдання"
    : entry.steps.length ? "Відновити проєкт і кроки" : "Відновити";
  restore.dataset.standalone = String(missingParent);
}

async function inspectTrash() {
  clearTimeout(trashExpiryTimer);
  try {
    trashView = await trashDb.inspect();
    renderTrash();
  } catch (error) {
    if (!trashScreen.hidden && localDateValue() === currentLocalDate) toast("Не вдалося прочитати кошик");
  } finally {
    clearTimeout(trashExpiryTimer);
    const next = trashView.entries.reduce((time, entry) => Math.min(time, trashExpiresAt(entry, trashView.days)), Infinity);
    trashExpiryTimer = setTimeout(inspectTrash, Math.min(60000, Math.max(1000, next - Date.now())));
  }
}

function confirmTrashAction(title, description, label) {
  document.getElementById("trash-confirm-title").textContent = title;
  document.getElementById("trash-confirm-copy").textContent = description;
  document.getElementById("trash-confirm-yes").textContent = label;
  trashConfirmDialog.returnValue = "";
  trashConfirmDialog.showModal();
  return new Promise(resolve => {
    trashConfirmDialog.addEventListener("close", () => resolve(trashConfirmDialog.returnValue === "yes"), { once: true });
  });
}

async function runTrashAction(action) {
  if (trashBusy) return;
  trashBusy = true;
  try { await action(); await inspectTrash(); }
  catch (_error) { toast("Не вдалося виконати дію в кошику"); }
  finally { trashBusy = false; }
}

function trashBack() {
  if (!trashMenu.hidden) { setTrashMenu(false); trashMenuTrigger.focus(); }
  else if (trashDetailId) {
    if (!mobileNavigationEnabled() && history.state?.trashDetailId) history.back();
    else showTrashView();
  } else closeTrash();
}

document.getElementById("trash-open").addEventListener("click", () => openTrash());
document.getElementById("trash-back").addEventListener("click", trashBack);
trashMenuTrigger.addEventListener("click", () => setTrashMenu(trashMenu.hidden));
trashScreen.addEventListener("click", event => {
  const id = event.target.closest("[data-trash-id]")?.dataset.trashId;
  if (id) {
    showTrashView(id);
    if (!mobileNavigationEnabled()) history.pushState({ trash: true, trashDetailId: id }, "");
  }
  if (!event.target.closest("#trash-menu, #trash-menu-trigger")) setTrashMenu(false);
});
document.getElementById("trash-restore").addEventListener("click", event => {
  const standalone = event.currentTarget.dataset.standalone === "true";
  void runTrashAction(async () => {
    if (await restoreTrashEntries([trashDetailId], { standalone })) trashBack();
  });
});
document.getElementById("trash-remove").addEventListener("click", () => {
  const id = trashDetailId;
  void runTrashAction(async () => {
    if (await confirmTrashAction("Видалити назавжди?", "Запис і всі вкладені кроки буде остаточно видалено.", "Видалити назавжди")) {
      await trashDb.remove([id]);
      trashBack();
      toast("Запис видалено назавжди");
    }
  });
});
document.getElementById("trash-clear").addEventListener("click", () => {
  void runTrashAction(async () => {
    await inspectTrash();
    const ids = trashView.entries.map(entry => entry.id);
    if (ids.length && await confirmTrashAction("Очистити кошик?",
      `Кількість записів для остаточного видалення — ${ids.length}. Разом із проєктами видаляться їхні вкладені кроки.`,
      "Видалити назавжди")) {
      await trashDb.remove(ids);
      toast("Кошик очищено");
    }
  });
});
document.getElementById("trash-retention-open").addEventListener("click", () => {
  trashRetentionDialog.querySelector(`input[value="${trashView.days}"]`).checked = true;
  trashRetentionDialog.showModal();
});
document.getElementById("trash-retention-cancel").addEventListener("click", () => trashRetentionDialog.close());
document.getElementById("trash-retention-form").addEventListener("submit", event => {
  event.preventDefault();
  const days = Number(new FormData(event.currentTarget).get("days"));
  void runTrashAction(async () => {
    let ids = await trashDb.setRetention(days);
    while (ids.length) {
      if (!await confirmTrashAction("Скоротити строк зберігання?",
        `Одразу буде остаточно видалено записів — ${ids.length}.`, "Зберегти")) return;
      ids = await trashDb.setRetention(days, ids);
    }
    trashRetentionDialog.close();
    toast("Строк зберігання збережено");
  });
});

initializeApp({ openStartScreen: true }).then(() => {
  initializeMobileNavigation();
  scheduleDateChangeCheck();
}).catch(() => toast("Не вдалося відкрити локальне сховище")).finally(() => {
  document.documentElement.dataset.appearanceReady = "";
});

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
