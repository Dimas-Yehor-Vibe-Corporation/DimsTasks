const globalSearch = {
  dialog: document.querySelector("#global-search"),
  input: document.querySelector("#global-search-input"),
  close: document.querySelector("#global-search-close"),
  completed: document.querySelector("#global-search-completed"),
  results: document.querySelector("#global-search-results"),
  status: document.querySelector("#global-search-status"),
  createTask: document.querySelector("#global-search-create-task"),
  more: document.querySelector("#global-search-more"),
  destinationPicker: document.querySelector("#global-search-destination"),
  returnButton: document.querySelector("#global-search-return"),
  type: "all",
  mode: "global",
  limit: 30,
  scrollTop: 0,
  timer: null,
  busy: false,
  prepared: null,
  sources: [],
  destination: null
};
globalSearch.scroll = globalSearch.results.parentElement;
const searchDestination = globalSearch.destinationPicker;
const searchDestinationInput = searchDestination.querySelector("input");
const searchDestinationOptions = searchDestination.querySelector(".global-search-destination-options");
const searchOverlays = [els.toast, els.taskRestoreGroupBackdrop].map(element => ({
  element, anchor: element.nextElementSibling, parent: element.parentElement
}));

function isQuickSearch() {
  return ["today", "tomorrow", "upcoming"].includes(globalSearch.mode);
}

function openSearchDialogMode() {
  return globalSearch.dialog.open ? globalSearch.mode : null;
}

function refreshSearchDialog() {
  if (globalSearch.dialog.open && !globalSearch.busy) updateGlobalSearch();
}

function restoreDesktopSearchDialog(state) {
  const destination = globalSearch.destination;
  if (!destination || state?.globalSearchDestination || destination.mobileOriginIndex !== null) return false;
  restoreMobileNavigation(destination.origin);
  return true;
}

function clearSearchDestination() {
  globalSearch.destination = null;
  globalSearch.returnButton.hidden = true;
}

function searchOriginForTask(taskId) {
  const destination = globalSearch.destination;
  return taskId && destination?.taskId === taskId ? destination.origin : null;
}

function reopenSearchAfterTask(origin) {
  clearTimeout(mobileNavTimer);
  if (origin.menu) openMainMenu({ fromHistory: true });
  showGlobalSearch({ mode: origin.search });
  replaceMobileNavigation();
}

function returnToGlobalSearch() {
  const destination = globalSearch.destination;
  if (!destination) return;
  globalSearch.returnButton.hidden = true;
  const originIndex = destination.mobileOriginIndex;
  if (mobileNavigationEnabled() && originIndex !== null && originIndex < mobileNavIndex
    && history.state?.index === mobileNavIndex && mobileNavEntries[originIndex]?.search === destination.origin.search) {
    clearTimeout(mobileNavTimer);
    history.go(originIndex - mobileNavIndex);
  } else if (!mobileNavigationEnabled() && destination.mobileOriginIndex === null && history.state?.globalSearchDestination) {
    history.back();
  } else {
    restoreMobileNavigation(destination.origin).then(() => replaceMobileNavigation());
  }
}

function globalSearchEntries() {
  const date = localDateValue();
  const sources = [tasks, lists, projects, date, globalSearch.mode];
  if (globalSearch.prepared && sources.every((source, i) => source === globalSearch.sources[i])) return globalSearch.prepared;
  const listNames = new Map(lists.map(list => [list.id, displayListTitle(list)]));
  const archivedListIds = new Set(lists.filter(isListArchived).map(list => list.id));
  const projectNames = new Map(projects.map(project => [project.id, project.title]));
  const activeProjectIds = new Set(projects.filter(project => project.status === "active").map(project => project.id));
  const quickDay = ["today", "tomorrow"].includes(globalSearch.mode);
  const planDate = globalSearch.mode === "tomorrow" ? globalSearch.targetDate : date;
  const entries = lists.map(list => ({ id: list.id, title: list.title, type: "list", description: "", meta: "Список" }));
  for (const [id, title] of [[TODAY_LIST_ID, "Сьогодні"], [TOMORROW_LIST_ID, "Завтра"]]) {
    if (!listNames.has(id)) entries.push({ id, title, type: "list", description: "", meta: "Список" });
  }
  for (const project of projects) entries.push({
    id: project.id, title: project.title, type: "project", description: project.description || "",
    completed: project.status === "completed", meta: project.status === "completed" ? "Проєкт · Завершено" : "Проєкт"
  });
  for (const task of !isQuickSearch() ? tasks : visibleProjectTasks(tasks, projects)) {
    if (task.status === "archived") continue;
    if (quickDay && (task.status !== "active" || isTaskCompleted(task) || isTaskInDayPlan(task, planDate, date))) continue;
    if (globalSearch.mode === "upcoming" && (task.status !== "active" || isTaskCompleted(task))) continue;
    const projectName = projectNames.get(task.projectId);
    const listName = listNames.get(task.listId);
    entries.push({
      id: task.id, title: task.title, type: "task", description: task.description || "",
      completed: task.status === "completed",
      listArchived: archivedListIds.has(task.listId),
      manuallyToday: task.status === "active" && task.addedToTodayDate === date,
      dueToday: task.dueDate === date,
      projectId: task.projectId,
      canMoveList: task.status === "active" && listNames.size > Number(listNames.has(task.listId)),
      canMoveProject: task.status === "active" && !hasSavedProjectContent(task)
        && activeProjectIds.size > Number(activeProjectIds.has(task.projectId)),
      meta: ["Завдання", projectName, listName, task.status === "completed" ? "Виконано" : null].filter(Boolean).join(" · ")
    });
  }
  globalSearch.sources = sources;
  globalSearch.prepared = prepareSearchEntries(entries);
  return globalSearch.prepared;
}

function updateGlobalSearch({ reset = false, invalidate = false, diagnosticOp = null } = {}) {
  clearTimeout(globalSearch.timer);
  if (!globalSearch.dialog.open) return;
  if (invalidate) globalSearch.prepared = null;
  if (reset) {
    globalSearch.limit = 30;
    globalSearch.scroll.scrollTop = 0;
  }
  if (globalSearch.mode === "duplicates") {
    updateDuplicateSearch();
    return;
  }
  const query = globalSearch.input.value;
  const quick = isQuickSearch();
  const ready = searchWords(query).some(word => word.value.length >= 2);
  const results = ready ? searchEntries(globalSearchEntries(), query, {
    type: quick ? "task" : globalSearch.type, includeCompleted: !quick && globalSearch.completed.checked,
    activeListsFirst: searchActiveListsFirst
  }) : [];
  const expanded = new Set([...globalSearch.results.querySelectorAll(".global-search-preview[open]")]
    .map(preview => preview.parentElement.dataset.searchKey));
  const focused = document.activeElement.closest("[data-search-key]");
  const focusAction = document.activeElement.dataset.searchAction;
  const rows = results.slice(0, globalSearch.limit).map(result => {
    const row = renderSearchResult(result, { quickMode: quick ? globalSearch.mode : null });
    if (!reset && expanded.has(row.dataset.searchKey)) row.querySelector(".global-search-preview").open = true;
    return row;
  });
  globalSearch.results.replaceChildren(...rows);
  globalSearch.status.textContent = !ready ? "Введіть щонайменше дві літери або цифри."
    : results.length ? `Знайдено: ${results.length}` : "Нічого не знайдено.";
  globalSearch.createTask.hidden = !quick || !ready || results.length > 0;
  globalSearch.more.hidden = results.length <= globalSearch.limit;
  if (diagnosticOp) diagnostics.capture("view.observed", diagnosticOp, { count: results.length, filterActive: ready });
  if (focused) {
    const row = rows.find(item => item.dataset.searchKey === focused.dataset.searchKey);
    const button = row?.querySelector(`[data-search-action="${focusAction}"]:not([data-search-action="delete"])`);
    (button || row?.querySelector(".global-search-open") || globalSearch.input).focus({ preventScroll: true });
  }
}

function syncSearchViewport() {
  if (!globalSearch.dialog.open || !window.visualViewport) return;
  globalSearch.dialog.style.setProperty("--search-viewport-height", `${visualViewport.height}px`);
  globalSearch.dialog.style.setProperty("--search-viewport-top", `${visualViewport.offsetTop}px`);
}

function openSearchDestination(task, type, trigger) {
  const heading = type === "list" ? "Виберіть список" : "Виберіть проєкт";
  searchDestination.classList.remove("move-section-picker");
  searchDestinationOptions.removeAttribute("role");
  searchDestination.querySelector("label").textContent = heading;
  searchDestinationInput.hidden = false;
  searchDestinationInput.value = "";
  searchDestinationInput.placeholder = type === "list" ? "Пошук списку або секції" : "Пошук";
  searchDestination.dataset.taskId = task.id;
  const options = type === "list"
    ? lists.filter(list => list.id !== task.listId).flatMap(createMoveDestinationOptions)
    : projects.filter(project => project.id !== task.projectId && project.status === "active")
      .sort(compareProjects).map(createTaskProjectOption);
  searchDestinationOptions.setAttribute("aria-label", heading);
  for (const option of options) {
    option.removeAttribute("role");
    option.removeAttribute("aria-selected");
  }
  searchDestinationOptions.replaceChildren(...options);
  searchDestination.scrollTop = 0;
  searchDestination.querySelector("p").hidden = options.length > 0;
  searchDestination.showPopover({ source: trigger });
  searchDestinationInput.focus({ preventScroll: true });
}

searchDestinationInput.addEventListener("input", () => {
  const query = searchDestinationInput.value.trim().toLocaleLowerCase("uk-UA");
  for (const option of searchDestinationOptions.children) {
    option.hidden = !matchesDestinationQuery(option, query);
  }
  searchDestination.querySelector("p").hidden = [...searchDestinationOptions.children].some(option => !option.hidden);
});

searchDestination.addEventListener("click", async event => {
  const diagnosticOp = diagnostics.start("search.destination");
  const option = event.target.closest("[data-list-id], [data-move-list-id], [data-project-id]");
  if (!option || globalSearch.busy) return;
  const task = tasks.find(item => item.id === searchDestination.dataset.taskId);
  if (task?.status !== "active") return;
  const { listId, moveListId, sectionId } = option.dataset;
  const list = lists.find(item => item.id === (listId || moveListId) && item.id !== task.listId);
  if (moveListId && (!list || (sectionId && !listSections(list.id).some(section => section.id === sectionId)))) return;
  if (listId && list && showMoveSectionOptions(searchDestinationOptions, listId, () => searchDestination.hidePopover())) return;
  const project = projects.find(item => item.id === option.dataset.projectId && item.id !== task.projectId && item.status === "active");
  if (!list && (!project || hasSavedProjectContent(task))) return;
  event.stopPropagation();
  globalSearch.busy = true;
  try {
    searchDestination.hidePopover();
    if (list) {
      await persistTaskListMove(task, list.id, sectionId || null);
      await refresh();
      toast(`Завдання переміщено до «${displayListTitle(list)}»`);
    } else {
      await persistTaskProjectMove(task, project.id);
      toast(task.projectId ? "Проєкт завдання змінено" : "Завдання додано до проєкту");
    }
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    toast("Не вдалося перемістити завдання");
  } finally {
    globalSearch.busy = false;
    updateGlobalSearch({ invalidate: true });
  }
});

function showGlobalSearch({ reset = false, mode = "global" } = {}) {
  const diagnosticOp = diagnostics.start("search.open");
  if (globalSearch.dialog.open) return;
  globalSearch.mode = mode;
  globalSearch.targetDate = mode === "upcoming" ? upcomingDate : mode === "tomorrow" ? nextLocalDate() : null;
  globalSearch.dialog.classList.toggle("quick-search", isQuickSearch());
  globalSearch.dialog.classList.toggle("duplicate-search", mode === "duplicates");
  duplicates.open.hidden = mode !== "global";
  duplicates.controls.hidden = mode !== "duplicates";
  globalSearch.dialog.querySelector("h2").textContent = mode === "tomorrow" ? "Додати до «Завтра»" : globalSearch.targetDate
    ? `Додати на ${readableDueDate(globalSearch.targetDate)}`
    : mode === "today" ? "Додати до «Сьогодні»" : mode === "duplicates" ? "Дублікати" : "Пошук";
  if (reset) {
    globalSearch.input.value = "";
    globalSearch.completed.checked = false;
    globalSearch.type = "all";
    globalSearch.limit = 30;
    globalSearch.scrollTop = 0;
    for (const button of globalSearch.dialog.querySelectorAll("[data-search-type]")) {
      button.setAttribute("aria-pressed", String(button.dataset.searchType === "all"));
    }
  }
  clearSearchDestination();
  globalSearch.dialog.showModal();
  for (const { element } of searchOverlays) globalSearch.dialog.append(element);
  syncSearchViewport();
  updateGlobalSearch({ reset });
  globalSearch.scroll.scrollTop = globalSearch.scrollTop;
  (reset ? globalSearch.input : globalSearch.close).focus({ preventScroll: true });
}

function hideGlobalSearch() {
  if (!globalSearch.dialog.open) return;
  if (searchDestination.matches(":popover-open")) searchDestination.hidePopover();
  globalSearch.scrollTop = globalSearch.scroll.scrollTop;
  clearTimeout(globalSearch.timer);
  globalSearch.prepared = null;
  for (const { element, anchor, parent } of [...searchOverlays].reverse()) parent.insertBefore(element, anchor);
  globalSearch.dialog.close();
}

function switchSearchMode(mode) {
  hideGlobalSearch();
  globalSearch.limit = 30;
  globalSearch.scrollTop = 0;
  showGlobalSearch({ mode });
}

function closeGlobalSearch() {
  if (!els.taskRestoreGroupBackdrop.hidden) {
    resolveDeletedTaskRestore(false);
    return;
  }
  if (globalSearch.mode === "duplicates") switchSearchMode("global");
  else hideGlobalSearch();
  recordMobileNavigation();
}

function openGlobalSearchResult(type, id) {
  const entity = ["task", "list", "project"].includes(type) ? { [type]: id } : {};
  const diagnosticOp = diagnostics.start("search.open_result", entity);
  const task = type === "task" ? tasks.find(item => item.id === id) : null;
  const project = type === "project" ? projects.find(item => item.id === id) : null;
  if (type === "task" && !task || type === "project" && !project) {
    diagnostics.capture("operation.rejected", diagnosticOp);
    return;
  }
  recordMobileNavigation(true);
  const destination = {
    origin: mobileNavigationState(),
    mobileOriginIndex: mobileNavigationEnabled() ? mobileNavIndex : null,
    taskId: task?.id ?? null
  };
  hideGlobalSearch();
  closeMainMenu({ fromHistory: true });
  if (task) openTaskDetails(task);
  else if (type === "list") openList(id);
  else if (project) {
    openProjects();
    openProject(project.id, { showOverdue: false });
  }
  globalSearch.destination = destination;
  globalSearch.returnButton.hidden = Boolean(task);
  if (mobileNavigationEnabled()) recordMobileNavigation(true);
  else history.pushState({ globalSearchDestination: true }, "");
}

for (const button of document.querySelectorAll("[data-open-search]")) button.addEventListener("click", () => {
  showGlobalSearch({ reset: true });
  recordMobileNavigation();
});
globalSearch.close.addEventListener("click", closeGlobalSearch);
globalSearch.createTask.addEventListener("click", () => {
  updateGlobalSearch();
  if (globalSearch.createTask.hidden || (["today", "tomorrow"].includes(globalSearch.mode) && !ensureCurrentDay())) return;
  const title = globalSearch.input.value.trim();
  const target = { kind: globalSearch.mode, date: globalSearch.targetDate };
  closeGlobalSearch();
  openQuickTask(target, title);
});
globalSearch.scroll.addEventListener("scroll", () => {
  globalSearch.results.querySelector(".global-search-action-menu:popover-open")?.hidePopover();
});
globalSearch.returnButton.addEventListener("click", () => returnToGlobalSearch());
globalSearch.dialog.addEventListener("cancel", event => {
  event.preventDefault();
  closeGlobalSearch();
});
globalSearch.dialog.addEventListener("click", event => {
  if (!isQuickSearch() || event.target !== globalSearch.dialog) return;
  const bounds = globalSearch.dialog.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right
    || event.clientY < bounds.top || event.clientY > bounds.bottom) closeGlobalSearch();
});
window.visualViewport?.addEventListener("resize", syncSearchViewport);
window.visualViewport?.addEventListener("scroll", syncSearchViewport);
function scheduleGlobalSearch(event) {
  if (event.isComposing) return;
  clearTimeout(globalSearch.timer);
  globalSearch.timer = setTimeout(() => updateGlobalSearch({ reset: true }), 130);
}
globalSearch.input.addEventListener("input", scheduleGlobalSearch);
globalSearch.input.addEventListener("compositionend", scheduleGlobalSearch);
document.querySelector("#global-search-clear").addEventListener("click", () => {
  globalSearch.input.value = "";
  globalSearch.input.focus({ preventScroll: true });
  updateGlobalSearch({ reset: true });
});
globalSearch.completed.addEventListener("change", () => {
  const diagnosticOp = diagnostics.start("search.filter_completed", { completed: globalSearch.completed.checked });
  updateGlobalSearch({ reset: true, diagnosticOp });
});
globalSearch.more.addEventListener("click", () => {
  const previousLimit = globalSearch.limit;
  globalSearch.limit += 30;
  updateGlobalSearch();
  globalSearch.results.children[previousLimit]?.querySelector("[data-search-action]")?.focus();
});
globalSearch.dialog.addEventListener("keydown", event => {
  if (event.isComposing || !["ArrowUp", "ArrowDown", "Enter"].includes(event.key)) return;
  const selector = isQuickSearch() ? ".global-search-quick-add" : ".global-search-open";
  const buttons = [...globalSearch.results.querySelectorAll(selector)];
  const index = buttons.indexOf(event.target);
  if (index < 0 && event.target !== globalSearch.input) return;
  if (event.key === "Enter") {
    if (index < 0) {
      event.preventDefault();
      updateGlobalSearch();
      globalSearch.results.querySelector(selector)?.click();
    }
    return;
  }
  event.preventDefault();
  const next = event.key === "ArrowDown" ? index + 1 : index < 0 ? buttons.length - 1 : index - 1;
  (buttons[next] || globalSearch.input).focus();
});
globalSearch.dialog.addEventListener("click", async event => {
  const filter = event.target.closest("[data-search-type]");
  if (filter) {
    globalSearch.type = filter.dataset.searchType;
    const diagnosticOp = diagnostics.start("search.filter_type", { filter: globalSearch.type });
    for (const button of globalSearch.dialog.querySelectorAll("[data-search-type]")) {
      button.setAttribute("aria-pressed", String(button === filter));
    }
    updateGlobalSearch({ reset: true, diagnosticOp });
    return;
  }
  const row = event.target.closest("[data-search-key]");
  if (!row || globalSearch.busy) return;
  const button = event.target.closest("[data-search-action]")
    || (["today", "tomorrow"].includes(globalSearch.mode) ? row.querySelector(".global-search-open") : null);
  if (!button) return;
  const [type, ...idParts] = row.dataset.searchKey.split(":");
  const id = idParts.join(":");
  if (button.dataset.searchAction === "open") {
    openGlobalSearchResult(type, id);
    return;
  }
  if (button.dataset.searchAction === "pick-list" || button.dataset.searchAction === "pick-project") {
    const task = tasks.find(item => item.id === id && item.status === "active");
    if (!task) return;
    const trigger = button.closest("[data-search-key]").querySelector(".global-search-more-actions");
    button.closest("[popover]").hidePopover();
    openSearchDestination(task, button.dataset.searchAction === "pick-list" ? "list" : "project", trigger);
    return;
  }
  globalSearch.busy = true;
  try {
    if (button.dataset.searchAction === "add-tomorrow") {
      if (!ensureCurrentDay()) {
        closeGlobalSearch();
        els.dayChangeConfirm.focus({ preventScroll: true });
        return;
      }
      const task = tasks.find(item => item.id === id && item.status === "active" && !isTaskCompleted(item));
      const date = globalSearch.targetDate;
      if (!task || !date || isTaskInDayPlan(task, date, localDateValue())) return;
      await taskDb.edit({ ...task, dueDate: date, updatedAt: new Date().toISOString() }, task);
      await refresh();
      toast("Додано до «Завтра»");
    } else if (button.dataset.searchAction === "add-upcoming") {
      const task = tasks.find(item => item.id === id && item.status === "active");
      const date = globalSearch.targetDate;
      if (!task || !date) return;
      await taskDb.edit({ ...task, dueDate: date, updatedAt: new Date().toISOString() }, task);
      await refresh();
      selectUpcomingDate(date, { animate: false });
      closeGlobalSearch();
      toast("Завдання додано");
    } else if (button.dataset.searchAction === "complete") {
      await completeTask(tasks.find(task => task.id === id && task.status === "active"), {}, button);
    } else if (["add-today", "remove-today"].includes(button.dataset.searchAction)) {
      if (!ensureCurrentDay()) {
        closeGlobalSearch();
        els.dayChangeConfirm.focus({ preventScroll: true });
        return;
      }
      button.closest("[popover]")?.hidePopover();
      await setTaskToday(id, button.dataset.searchAction === "add-today", { undoOnRemove: true });
    } else {
      button.disabled = true;
      await deleteTask(id, { preserveDayGroups: true });
    }
  } catch (_error) {
    toast("Не вдалося змінити завдання. Спробуйте ще раз.");
  } finally {
    globalSearch.busy = false;
    updateGlobalSearch({ invalidate: true });
  }
});

function appendSearchHighlight(container, text, matches, start = 0, end = text.length) {
  let offset = start;
  for (const match of [...matches].sort((a, b) => a.start - b.start)) {
    const from = Math.max(offset, match.start);
    const to = Math.min(end, match.end);
    if (from >= to) continue;
    container.append(text.slice(offset, from));
    const highlight = document.createElement("mark");
    highlight.textContent = text.slice(from, to);
    container.append(highlight);
    offset = to;
  }
  container.append(text.slice(offset, end));
}

function searchControl(action, text, label = text, icon = null) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.searchAction = action;
  button.textContent = text;
  button.setAttribute("aria-label", label);
  if (icon) button.prepend(icon);
  return button;
}

function renderSearchResult({ entry, titleMatches, descriptionMatches }, { quickMode = null } = {}) {
  const row = document.createElement("li");
  row.className = "global-search-result";
  row.dataset.searchKey = `${entry.type}:${entry.id}`;
  const quickDay = ["today", "tomorrow"].includes(quickMode);
  const canOpen = !quickMode || quickDay;
  const open = canOpen ? searchControl("open", "", entry.title) : document.createElement("div");
  open.className = "global-search-open";
  const title = document.createElement("strong");
  appendSearchHighlight(title, entry.title, titleMatches);
  const meta = document.createElement("span");
  meta.className = "global-search-meta";
  meta.textContent = entry.meta;
  if (entry.manuallyToday) {
    const sun = document.createElement("span");
    sun.className = "task-today-indicator sun-icon";
    sun.setAttribute("role", "img");
    sun.setAttribute("aria-label", "Додано до «Сьогодні»");
    meta.append(sun);
  }
  open.append(title, meta);
  if (canOpen) open.setAttribute("aria-label", [entry.title, entry.meta, entry.manuallyToday ? "Додано до «Сьогодні»" : null].filter(Boolean).join(" · "));
  if (quickMode) {
    const label = quickMode === "today" ? "Додати до «Сьогодні»" : quickMode === "tomorrow" ? "Додати до «Завтра»" : "Додати на вибраний день";
    const add = searchControl("add-" + quickMode, quickDay ? "" : "+", `${label}: ${entry.title}`);
    add.className = "global-search-quick-add";
    row.append(add);
  } else if (entry.type === "task" && !entry.completed) {
    const toggle = searchControl("complete", "", "Виконати завдання");
    toggle.className = "toggle";
    const icon = document.createElement("span");
    icon.setAttribute("aria-hidden", "true");
    toggle.append(icon);
    row.append(toggle);
  }
  row.append(open);

  if (entry.type === "task" && !quickMode) {
    const actions = document.createElement("div");
    actions.className = "global-search-actions";
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "global-search-more-actions";
    trigger.textContent = "⋯";
    trigger.setAttribute("aria-label", "Дії із завданням");
    const menu = document.createElement("div");
    menu.className = "global-search-action-menu";
    menu.setAttribute("popover", "auto");
    trigger.popoverTargetElement = menu;
    if (!entry.completed) {
      const label = taskTodayActionLabel(entry.manuallyToday, entry.dueToday);
      menu.append(searchControl(entry.manuallyToday ? "remove-today" : "add-today", label, label, menuIcon("today")));
    }
    if (entry.canMoveList) {
      const label = "Перемістити в інший список";
      menu.append(searchControl("pick-list", label, label, menuIcon("move")));
    }
    if (entry.canMoveProject) {
      const label = entry.projectId ? "Перемістити до проєкту" : "Додати до проєкту";
      menu.append(searchControl("pick-project", label, label, menuIcon("project-add")));
    }
    menu.append(searchControl("delete", "Видалити", "Видалити", menuIcon("delete")));
    menu.addEventListener("beforetoggle", event => {
      if (event.newState !== "open") return;
      menu.style.right = `${document.documentElement.clientWidth - trigger.getBoundingClientRect().right}px`;
      positionMenu(menu, trigger, row.closest("dialog"));
    });
    menu.addEventListener("toggle", event => {
      if (event.newState === "open") focusMenuItem(menu);
    });
    actions.append(trigger, menu);
    row.append(actions);
  }
  if (entry.description) {
    if (descriptionMatches.length) {
      const excerpt = document.createElement("span");
      excerpt.className = "global-search-meta";
      const firstMatch = Math.min(...descriptionMatches.map(match => match.start));
      const start = Math.max(0, firstMatch - 24);
      const end = Math.min(entry.description.length, firstMatch + 68);
      if (start) excerpt.append("…");
      appendSearchHighlight(excerpt, entry.description, descriptionMatches, start, end);
      if (end < entry.description.length) excerpt.append("…");
      open.append(excerpt);
    }
    if (!quickDay) {
      const preview = document.createElement("details");
      preview.className = "global-search-preview";
      const summary = document.createElement("summary");
      summary.textContent = "Опис";
      const description = document.createElement("p");
      appendSearchHighlight(description, entry.description, descriptionMatches);
      preview.append(summary, description);
      row.append(preview);
    }
  }
  return row;
}
