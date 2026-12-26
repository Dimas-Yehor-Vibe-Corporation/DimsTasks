async function searchDayLayout(date) {
  const layout = await settingsDb.todayLayout(date);
  return layout && isValidDayPlanShape(layout) ? normalizeDayPlan(layout, visibleTodayLayoutTasks(date), date) : null;
}

const quickChecklist = {
  backdrop: document.querySelector("#quick-checklist-backdrop"),
  form: document.querySelector("#quick-checklist-form"),
  title: document.querySelector("#quick-checklist-title"),
  search: document.querySelector("#quick-checklist-search"),
  results: document.querySelector("#quick-checklist-tasks"),
  empty: document.querySelector("#quick-checklist-empty"),
  save: document.querySelector("#quick-checklist-save")
};
let quickChecklistSaving = false;
function closeQuickChecklist() {
  quickChecklist.backdrop.hidden = true;
  quickChecklist.form.reset();
}
function checklistTasks() {
  return tasks.filter(task => task.status === "active" && /^\s*[-*+] \[[ xX]\](?: |$)/m.test(task.description || ""));
}
function renderQuickChecklistTasks() {
  const query = quickChecklist.search.value.trim().toLocaleLowerCase("uk-UA");
  const candidates = checklistTasks().filter(task => task.title.toLocaleLowerCase("uk-UA").includes(query));
  quickChecklist.results.replaceChildren();
  for (const task of candidates) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "task-merge-option";
    button.dataset.taskId = task.id;
    button.textContent = task.title;
    button.setAttribute("aria-selected", String(task.id === quickChecklist.results.dataset.selectedId));
    quickChecklist.results.append(button);
  }
  if (!candidates.some(task => task.id === quickChecklist.results.dataset.selectedId)) quickChecklist.results.dataset.selectedId = "";
  quickChecklist.empty.hidden = candidates.length > 0;
  quickChecklist.save.disabled = !quickChecklist.results.dataset.selectedId;
}
function openQuickChecklist() {
  quickChecklist.results.dataset.selectedId = "";
  renderQuickChecklistTasks();
  quickChecklist.backdrop.hidden = false;
  syncKeyboardDialogs();
  quickChecklist.title.focus();
}
quickChecklist.search.addEventListener("input", renderQuickChecklistTasks);
quickChecklist.results.addEventListener("click", event => {
  const button = event.target.closest("[data-task-id]");
  if (!button) return;
  quickChecklist.results.dataset.selectedId = button.dataset.taskId;
  renderQuickChecklistTasks();
});
let addPress = null;
let suppressAddClickUntil = 0;
const fabCreateMenu = document.querySelector("#fab-create-menu");
const fabAddFromSearch = document.querySelector("#fab-add-from-search");
function closeFabCreateMenu({ restoreFocus = false } = {}) {
  if (fabCreateMenu.hidden) return;
  fabCreateMenu.hidden = true;
  els.add.setAttribute("aria-expanded", "false");
  if (restoreFocus) els.add.focus();
}
function openFabCreateMenu() {
  fabAddFromSearch.hidden = activeListId !== TODAY_LIST_ID && upcoming.screen.hidden;
  openPositionedMenu(fabCreateMenu, els.add);
  els.add.setAttribute("aria-expanded", "true");
  document.querySelector("#fab-create-checklist").focus();
}
els.add.addEventListener("pointerdown", event => {
  if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
  addPress = { id: event.pointerId, x: event.clientX, y: event.clientY };
  addPress.timer = setTimeout(() => {
    if (!addPress || addPress.id !== event.pointerId) return;
    addPress = null;
    suppressAddClickUntil = Date.now() + 800;
    openFabCreateMenu();
  }, 500);
});
window.addEventListener("pointermove", event => {
  if (addPress?.id === event.pointerId && Math.hypot(event.clientX - addPress.x, event.clientY - addPress.y) > 12) {
    clearTimeout(addPress.timer);
    addPress = null;
  }
});
for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, event => {
  if (addPress?.id === event.pointerId) { clearTimeout(addPress.timer); addPress = null; }
});
els.add.addEventListener("contextmenu", event => event.preventDefault());
els.add.addEventListener("click", () => {
  if (Date.now() < suppressAddClickUntil) { suppressAddClickUntil = 0; return; }
  if (!fabCreateMenu.hidden) { closeFabCreateMenu(); return; }
  if (activeListId === INBOX_LIST_ID && upcoming.screen.hidden) {
    openQuickTask({ kind: "inbox", listId: INBOX_LIST_ID });
    return;
  }
  openNewTaskEditor(
    isDayList() ? validTodayDefaultListId() : activeListId,
    upcoming.screen.hidden ? activeListId : "upcoming"
  );
});
document.querySelector("#fab-create-checklist").addEventListener("click", () => { closeFabCreateMenu(); openQuickChecklist(); });
fabAddFromSearch.addEventListener("click", () => {
  closeFabCreateMenu({ restoreFocus: true });
  showGlobalSearch({ reset: true, mode: upcoming.screen.hidden ? "today" : "upcoming" });
  recordMobileNavigation();
});
document.querySelector("#fab-create-project").addEventListener("click", () => {
  closeFabCreateMenu();
  openProjects();
  projectEls.add.click();
});
document.addEventListener("pointerdown", event => {
  if (!fabCreateMenu.hidden && !fabCreateMenu.contains(event.target) && event.target !== els.add && !els.add.contains(event.target)) closeFabCreateMenu();
});
fabCreateMenu.addEventListener("keydown", event => {
  if (event.key === "Escape") { event.preventDefault(); closeFabCreateMenu({ restoreFocus: true }); }
});
function requestCloseQuickChecklist() {
  if (quickChecklistSaving) return;
  if (!quickChecklist.title.value.trim()) {
    closeQuickChecklist();
    return;
  }
  confirmEditorSave("Додати введений пункт чекліста?", () => {
    if (!quickChecklist.results.dataset.selectedId) {
      quickChecklist.search.focus();
      toast("Виберіть завдання з чеклістом");
      return;
    }
    quickChecklist.form.requestSubmit(quickChecklist.save);
  }, closeQuickChecklist);
}
document.querySelector("#quick-checklist-cancel").addEventListener("click", requestCloseQuickChecklist);
quickChecklist.backdrop.addEventListener("click", event => { if (event.target === quickChecklist.backdrop) requestCloseQuickChecklist(); });
quickChecklist.backdrop.addEventListener("keydown", event => {
  if (event.key === "Escape") { event.preventDefault(); requestCloseQuickChecklist(); }
});
quickChecklist.form.addEventListener("submit", async event => {
  event.preventDefault();
  if (quickChecklistSaving) return;
  const diagnosticOp = diagnostics.start("task.quick_checklist", { task: quickChecklist.results.dataset.selectedId });
  const title = quickChecklist.title.value.trim();
  const task = checklistTasks().find(item => item.id === quickChecklist.results.dataset.selectedId);
  if (!title || !task) { diagnostics.capture("operation.rejected", diagnosticOp); return; }
  const description = `${task.description.trimEnd()}\n- [ ] ${title.replaceAll("\n", " ")}`;
  quickChecklistSaving = true;
  quickChecklist.save.disabled = true;
  try {
    await diagnostics.bind(diagnosticOp, taskDb.edit)({ ...task, description, updatedAt: new Date().toISOString() }, task);
    closeQuickChecklist();
    await refresh();
    toast("Пункт додано");
  } finally {
    quickChecklistSaving = false;
    quickChecklist.save.disabled = !quickChecklist.results.dataset.selectedId;
  }
});
els.navToday.addEventListener("click", () => openList(TODAY_LIST_ID));
els.navInbox.addEventListener("click", () => openList(INBOX_LIST_ID));
els.navProjects.addEventListener("click", openProjects);
document.querySelector("#desktop-nav-lists").addEventListener("click", event => {
  const button = event.target.closest("[data-list-id]");
  const container = document.querySelector("#desktop-nav-lists");
  if (container.dataset.suppressListClick === button?.dataset.listId) {
    return;
  }
  delete container.dataset.suppressListClick;
  if (!button) return;
  if (selectedListIds.size) toggleListSelection(button.dataset.listId);
  else openList(button.dataset.listId);
});
document.querySelector("#desktop-nav-lists").addEventListener("contextmenu", event => {
  const button = event.target.closest("[data-list-id]");
  if (!button) return;
  event.preventDefault();
  if (!selectedListIds.has(button.dataset.listId)) selectList(button.dataset.listId);
});
document.querySelector("#desktop-list-selection-close").addEventListener("click", clearListSelection);
document.querySelector("#desktop-settings-open").addEventListener("click", openSettings);
const desktopNewListOpen = document.querySelector("#desktop-new-list-open");
const desktopNewListForm = document.querySelector("#desktop-new-list-form");
const desktopNewListTitle = document.querySelector("#desktop-new-list-title");
function closeDesktopNewList() {
  desktopNewListForm.hidden = true;
  desktopNewListOpen.hidden = false;
  desktopNewListOpen.setAttribute("aria-expanded", "false");
  desktopNewListTitle.value = "";
  desktopNewListOpen.focus({ preventScroll: true });
}
desktopNewListOpen.addEventListener("click", () => {
  desktopNewListOpen.hidden = true;
  desktopNewListForm.hidden = false;
  desktopNewListOpen.setAttribute("aria-expanded", "true");
  desktopNewListTitle.focus();
});
document.querySelector("#desktop-new-list-cancel").addEventListener("click", closeDesktopNewList);
desktopNewListForm.addEventListener("keydown", event => {
  if (event.key === "Escape") { event.preventDefault(); closeDesktopNewList(); }
});
desktopNewListForm.addEventListener("submit", async event => {
  event.preventDefault();
  const created = await addList(desktopNewListTitle.value, { fromMainMenu: false });
  if (created) { closeDesktopNewList(); openList(created.id); }
  else desktopNewListTitle.focus();
});
const desktopNavToggle = document.querySelector("#desktop-nav-toggle");
const desktopNav = document.querySelector("#primary-nav");
const desktopNavMedia = matchMedia("(min-width: 760px)");
const desktopNavResize = document.querySelector("#desktop-nav-resize");
const desktopNavWidthKey = "dimstasks-desktop-nav-width";
const desktopNavStyle = document.documentElement.style;
let desktopNavDrag = null;
try {
  const width = Number(localStorage.getItem(desktopNavWidthKey));
  if (Number.isFinite(width) && width > 0) desktopNavStyle.setProperty("--desktop-nav-preferred-width", `${width}px`);
} catch {}
function finishDesktopNavResize(save) {
  if (!desktopNavDrag) return;
  const { pointerId, previousWidth } = desktopNavDrag;
  desktopNavDrag = null;
  if (save) {
    try { localStorage.setItem(desktopNavWidthKey, String(desktopNav.offsetWidth)); } catch {}
  } else {
    desktopNavStyle.setProperty("--desktop-nav-preferred-width", previousWidth);
  }
  document.body.classList.remove("desktop-nav-resizing");
  if (desktopNavResize.hasPointerCapture(pointerId)) desktopNavResize.releasePointerCapture(pointerId);
}
desktopNavResize.addEventListener("pointerdown", event => {
  if (!desktopNavMedia.matches || desktopNav.inert || event.button !== 0 || desktopNavDrag) return;
  event.preventDefault();
  event.stopPropagation();
  desktopNavDrag = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startWidth: desktopNav.offsetWidth,
    previousWidth: desktopNavStyle.getPropertyValue("--desktop-nav-preferred-width")
  };
  desktopNavResize.setPointerCapture(event.pointerId);
  document.body.classList.add("desktop-nav-resizing");
});
desktopNavResize.addEventListener("pointermove", event => {
  if (desktopNavDrag?.pointerId !== event.pointerId) return;
  const width = Math.max(280, Math.min(520, innerWidth * 0.45, desktopNavDrag.startWidth + event.clientX - desktopNavDrag.startX));
  desktopNavStyle.setProperty("--desktop-nav-preferred-width", `${width}px`);
});
desktopNavResize.addEventListener("pointerup", event => {
  if (desktopNavDrag?.pointerId === event.pointerId) finishDesktopNavResize(true);
});
for (const type of ["pointercancel", "lostpointercapture"]) {
  desktopNavResize.addEventListener(type, event => {
    if (desktopNavDrag?.pointerId === event.pointerId) finishDesktopNavResize(false);
  });
}
function syncDesktopNav() {
  const collapsed = document.body.classList.contains("desktop-nav-collapsed");
  desktopNavToggle.setAttribute("aria-expanded", String(!collapsed));
  desktopNavToggle.setAttribute("aria-label", collapsed ? "Розгорнути бічну навігацію" : "Згорнути бічну навігацію");
  desktopNav.inert = desktopNavMedia.matches && collapsed;
  if (collapsed || !desktopNavMedia.matches) finishDesktopNavResize(false);
}
desktopNavToggle.addEventListener("click", () => {
  document.body.classList.toggle("desktop-nav-collapsed");
  syncDesktopNav();
});
desktopNavMedia.addEventListener("change", syncDesktopNav);
const keyboardShortcutsDialog = document.querySelector("#keyboard-shortcuts-dialog");
let keyboardShortcutsReturnFocus;
function closeKeyboardShortcuts() {
  keyboardShortcutsDialog.close();
  keyboardShortcutsReturnFocus?.focus({ preventScroll: true });
}
document.querySelector("#keyboard-shortcuts-close").addEventListener("click", closeKeyboardShortcuts);
keyboardShortcutsDialog.addEventListener("cancel", event => { event.preventDefault(); closeKeyboardShortcuts(); });
let navigationShortcutPending = false;
let navigationShortcutTimer;
async function navigateWithShortcut(destination) {
  const diagnosticOp = diagnostics.start("navigation.shortcut");
  if (!els.editor.hidden) {
    await saveAndLeaveTaskEditor({ allowEmptyNew: true });
    if (!els.editor.classList.contains("is-closing")) return;
    closingScreens.delete(els.editor);
    els.editor.hidden = true;
    els.editor.classList.remove("is-closing");
  }
  if (!projectEls.editor.hidden && !await saveProjectFields({ closeAfter: true })) return;
  if (!els.listEditor.hidden) {
    await saveActiveListName(null, { fromHistory: true });
    if (els.listEditorOpen.getAttribute("aria-expanded") === "true") return;
  }
  if (!remindersScreen.hidden) closeReminders({ fromHistory: true });
  if (!trashScreen.hidden) closeTrash({ fromHistory: true });
  if (!els.completedTasksScreen.hidden) closeCompletedTasks({ fromHistory: true });
  if (!els.settingsScreen.hidden) closeSettings({ fromHistory: true });
  if (!els.mainMenu.hidden) closeMainMenu({ fromHistory: true });
  if (!projectEls.screen.hidden) await closeProject();
  if (destination === "projects") openProjects();
  else if (destination === "upcoming") openUpcoming();
  else openList(destination);
}
document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    navigationShortcutPending = false;
    clearTimeout(navigationShortcutTimer);
    if (keyboardShortcutsDialog.open) { event.preventDefault(); closeKeyboardShortcuts(); }
    return;
  }
  if (event.isComposing || event.repeat || event.altKey || event.metaKey) return;
  const editable = event.target.closest("input,textarea,select,[contenteditable]");
  if (event.ctrlKey) {
    if (event.code === "KeyZ" && !event.shiftKey && !editable && toastAction && els.toast.classList.contains("undoable")) {
      event.preventDefault();
      els.toastAction.click();
    }
    return;
  }
  if (!navigationShortcutPending && !event.shiftKey && (event.code === "KeyT" || event.code === "KeyV")
    && !editable && !event.target.closest("[role='dialog']:not([hidden]),dialog[open]")
    && !document.querySelector("dialog:modal, .project-delete-dialog-backdrop:not([hidden]), .date-picker-backdrop:not([hidden]), .time-dialog-backdrop:not([hidden]), .project-attach-backdrop:not([hidden])")
    && els.editor.hidden && els.listEditor.hidden && els.settingsScreen.hidden && els.mainMenu.hidden
    && selectedTaskIds.size && !selectedTodayGroupIds.size && !selectedListSectionIds.size && !selectedProjectSectionIds.size) {
    const button = projectEls.screen.hidden
      ? event.code === "KeyT" ? els.dateSelected : els.listSelected
      : event.code === "KeyT" ? projectEls.dateSelected : projectEls.listSelected;
    if (!(projectEls.screen.hidden ? els.selectionToolbar : projectEls.selectionToolbar).hidden && !button.hidden && !button.disabled) {
      event.preventDefault();
      navigationShortcutPending = false;
      clearTimeout(navigationShortcutTimer);
      button.click();
      if (event.code === "KeyV") {
        const options = projectEls.screen.hidden ? els.selectedListOptions : projectEls.listOptions;
        if (!options.hidden) requestAnimationFrame(() => options.querySelector(".list-dropdown-search")?.focus());
      }
      return;
    }
  }
  if (editable || event.target.closest("[role='dialog']:not([hidden]),dialog[open]") || document.querySelector("dialog:modal, .project-delete-dialog-backdrop:not([hidden]), .date-picker-backdrop:not([hidden]), .time-dialog-backdrop:not([hidden]), .project-attach-backdrop:not([hidden])")) return;
  if (navigationShortcutPending) {
    navigationShortcutPending = false;
    clearTimeout(navigationShortcutTimer);
    if (["KeyI", "KeyT", "KeyP", "KeyC"].includes(event.code) && !event.shiftKey) {
      event.preventDefault();
      if (event.code === "KeyI") navigateWithShortcut(INBOX_LIST_ID);
      else if (event.code === "KeyT") navigateWithShortcut(TODAY_LIST_ID);
      else if (event.code === "KeyP") navigateWithShortcut("projects");
      else navigateWithShortcut("upcoming");
      return;
    }
    if (/^Digit[1-9]$/.test(event.code) && !event.shiftKey) {
      const list = lists.filter(item => item.kind === "regular")[Number(event.code.slice(-1)) - 1];
      if (list) {
        event.preventDefault();
        navigateWithShortcut(list.id);
      }
      return;
    }
  }
  if (event.code === "KeyG" && !event.shiftKey) {
    event.preventDefault();
    navigationShortcutPending = true;
    navigationShortcutTimer = setTimeout(() => { navigationShortcutPending = false; }, 1500);
  } else if ((event.key === "?" || event.code === "Slash" && event.shiftKey) && !keyboardShortcutsDialog.open) {
    event.preventDefault();
    keyboardShortcutsReturnFocus = document.activeElement;
    keyboardShortcutsDialog.showModal();
  } else if (event.code === "KeyQ" && !event.shiftKey) {
    event.preventDefault();
    els.add.click();
  }
});
document.addEventListener("keydown", event => {
  if (!desktopNavMedia.matches || event.code !== "KeyM" || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing || event.repeat) return;
  if (event.target.closest("input,textarea,select,[contenteditable], [role='dialog'], dialog")) return;
  event.preventDefault();
  desktopNavToggle.click();
});
syncDesktopNav();
els.mainMenuOpen.addEventListener("click", () => {
  if (els.mainMenu.classList.contains("is-open")) {
    if (selectedListIds.size) clearListSelection();
    closeMainMenu();
    return;
  }
  if (selectedTaskIds.size) clearTaskSelection();
  openMainMenu();
});
for (const button of document.querySelectorAll("[data-all-lists-open]")) {
  button.addEventListener("click", () => {
    openMainMenu({ allLists: true });
    recordMobileNavigation();
  });
}
const settingsAllListsOpen = document.querySelector("#settings-all-lists-open");
const allListsDesktopLayout = matchMedia("(min-width:760px)");
function syncSettingsAllListsEntry() {
  settingsAllListsOpen.hidden = allListsDesktopLayout.matches;
}
syncSettingsAllListsEntry();
allListsDesktopLayout.addEventListener("change", syncSettingsAllListsEntry);
settingsAllListsOpen.addEventListener("click", () => {
  closeSettings({ fromHistory: true, returnFocus: false });
  openMainMenu({ allLists: true });
  recordMobileNavigation();
});
document.querySelector("#all-lists-back").addEventListener("click", () => {
  openMainMenu();
  recordMobileNavigation();
});
const allListsColumns = document.querySelector("#all-lists-columns");
const allListsView = document.querySelector("#all-lists-view");
function layoutAllListsColumns() {
  const nav = els.mainMenuLists;
  const width = nav.clientWidth;
  if (!isAllLists() || !width) return;
  const count = matchMedia("(min-width:760px)").matches
    ? Number(allListsColumns.value) || Math.max(1, Math.floor((width + 12) / 272)) : 1;
  const split = allListsView.value === "active-left" && count > 1;
  nav.classList.toggle("all-lists-split", split);
  nav.style.setProperty("--total-columns", count);
  for (const group of nav.querySelectorAll(".all-lists-active,.list-archive-items")) {
    const groupCount = split ? (group.classList.contains("all-lists-active") ? 1 : count - 1) : count;
    const rows = [...group.children].filter(row => !row.classList.contains("drag-source")).length;
    group.style.setProperty("--column-count", groupCount);
    group.style.setProperty("--row-count", Math.max(1, Math.ceil(rows / groupCount)));
  }
}
new ResizeObserver(layoutAllListsColumns).observe(els.mainMenuLists);
function applyAllListsColumns(count) {
  allListsColumns.value = String(count);
  layoutAllListsColumns();
}
allListsColumns.addEventListener("change", async () => {
  const count = Number(allListsColumns.value);
  applyAllListsColumns(count);
  try {
    await settingsDb.setAllListsColumns(count);
  } catch {
    applyAllListsColumns(await settingsDb.allListsColumns());
    toast("Не вдалося зберегти кількість колонок");
  }
});
allListsView.addEventListener("change", async () => {
  const view = allListsView.value;
  if (view === "active-left" && !allListsArchive.expanded) {
    rememberArchiveExpansion(allListsArchive, true);
    renderListMenu();
  }
  layoutAllListsColumns();
  try {
    await settingsDb.setAllListsView(view);
  } catch {
    allListsView.value = await settingsDb.allListsView();
    layoutAllListsColumns();
    toast("Не вдалося зберегти режим перегляду");
  }
});
document.querySelector("#all-lists-sections-toggle").addEventListener("click", toggleMenuSections);
allListsSearch.addEventListener("input", () => {
  allListsSearchArchive.expanded = true;
  renderListMenu();
  els.mainMenuLists.scrollTop = 0;
});
els.mainMenuSelectionClose.addEventListener("click", clearListSelection);
function openSelectedListsDeleteDialog() {
  els.listSelectionDeleteTitle.textContent = selectedListIds.size === 1 ? "Видалити список?" : `Видалити списки (${selectedListIds.size})?`;
  els.listSelectionDeleteBackdrop.hidden = false;
  document.body.classList.add("project-delete-dialog-open");
  requestAnimationFrame(() => els.listSelectionDeleteDialog.focus());
}
els.mainMenuDeleteSelected.addEventListener("click", () => {
  closeConversionMenu(listConversionMore);
  openSelectedListsDeleteDialog();
});
document.querySelector("#desktop-list-delete-selected").addEventListener("click", openSelectedListsDeleteDialog);
els.listSelectionDeleteCancel.addEventListener("click", closeSelectedListsDeleteDialog);
els.listSelectionDeleteConfirm.addEventListener("click", deleteSelectedLists);
els.listSelectionDeleteBackdrop.addEventListener("click", event => { if (event.target === els.listSelectionDeleteBackdrop) closeSelectedListsDeleteDialog(); });
els.mainMenuLists.addEventListener("click", event => {
  const section = event.target.closest("[data-menu-section-id]");
  const button = event.target.closest("[data-list-id]");
  if (els.mainMenuLists.dataset.suppressListClick === button?.dataset.listId) {
    delete els.mainMenuLists.dataset.suppressListClick;
    return;
  }
  delete els.mainMenuLists.dataset.suppressListClick;
  if (!button) return;
  if (selectedListIds.size && button.dataset.listKind === "regular") {
    toggleListSelection(button.dataset.listId);
    return;
  }
  if (isAllLists()) {
    allListsScroll = els.mainMenuLists.scrollTop;
    if (!mobileNavigationEnabled()) history.pushState({ overviewList: button.dataset.listId }, "");
  }
  openList(button.dataset.listId);
  if (section) {
    const target = els.list.querySelector(`[data-section-id="${CSS.escape(section.dataset.menuSectionId)}"]`);
    target?.scrollIntoView({ block: "start" });
  }
  recordMobileNavigation(true);
});
els.newListOpen.addEventListener("click", showNewListForm);
els.newListCancel.addEventListener("click", () => hideNewListForm());
els.newListForm.addEventListener("submit", event => {
  event.preventDefault();
  addList(els.newListTitle.value);
});
els.newListTitle.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    event.preventDefault();
    hideNewListForm();
  }
});
els.completedTasksOpen.addEventListener("click", openCompletedTasks);
els.completedTasksClose.addEventListener("click", () => closeCompletedTasks());
els.completedTasksOlder.addEventListener("click", () => { completedWeekOffset++; renderCompletedTasks(); });
els.completedTasksNewer.addEventListener("click", () => { completedWeekOffset--; renderCompletedTasks(); });
els.completedTasksList.addEventListener("click", event => {
  const row = event.target.closest("[data-task-id]");
  if (!row) return;
  completedDetailId = row.dataset.taskId;
  renderCompletedTasks();
  els.completedTaskDetailBack.focus({ preventScroll: true });
});
els.completedTaskDetailBack.addEventListener("click", () => { completedDetailId = null; renderCompletedTasks(); });
els.completedTaskRestore.addEventListener("click", async () => {
  const task = tasks.find(item => item.id === completedDetailId && item.status === "completed");
  if (!task) return;
  const diagnosticOp = diagnostics.start("task.reopen", { task: task.id, list: task.listId });
  els.completedTaskRestore.disabled = true;
  try {
    await diagnostics.bind(diagnosticOp, taskDb.edit)({ ...task, status: "active", completedAt: null, updatedAt: new Date().toISOString() }, task);
    completedDetailId = null;
    await refresh();
    toast("Завдання повернуто в активні");
  } catch (_error) { diagnostics.error(diagnosticOp, _error); toast("Не вдалося повернути завдання"); }
  finally { els.completedTaskRestore.disabled = false; }
});
window.addEventListener("popstate", event => {
  if (mobileNavigationEnabled()) return;
  if (event.state?.allLists) { openMainMenu({ fromHistory: true, allLists: true }); return; }
  if (event.state?.overviewList) { openList(event.state.overviewList); return; }
  if (event.state?.mainMenu && isAllLists()) { openMainMenu({ fromHistory: true }); return; }
  if (restoreDesktopSearchDialog(event.state)) return;
  if (event.state?.staleReview) { openStaleReview({ fromHistory: true }); return; }
  if (!staleReviewScreen.hidden) { closeStaleReview({ fromHistory: true }); return; }
  if (event.state?.reminders) { openReminders({ fromHistory: true }); return; }
  if (!remindersScreen.hidden) { closeReminders({ fromHistory: true }); return; }
  if (event.state?.trash) { openTrash({ fromHistory: true, detailId: event.state.trashDetailId }); return; }
  if (!trashScreen.hidden) { closeTrash({ fromHistory: true }); return; }
  if (skipCompletedPopstate) { skipCompletedPopstate = false; return; }
  if (!els.completedTasksScreen.hidden) {
    closeCompletedTasks({ fromHistory: true });
    return;
  }
  if (!els.listEditor.hidden) {
    saveActiveListName(null, { fromHistory: true });
    return;
  }
  if (!els.settingsScreen.hidden) {
    closeSettings({ fromHistory: true });
    return;
  }
  if (!els.mainMenu.hidden) closeMainMenu({ fromHistory: true });
});
enableHorizontalSwipe(els.shell, {
  direction: "right",
  canStart: event => projectEls.overview.hidden && selectedTaskIds.size === 0
    && !event.target.closest(".task-card, .upcoming-week-viewport, .upcoming-expand"),
  canComplete: () => selectedTaskIds.size === 0,
  onSwipe: () => openMainMenu({ slide: true })
});
enableHorizontalSwipe(projectEls.overview, {
  direction: "right",
  canStart: event => {
    if (projectEls.overview.hidden || selectedProjectIds.size) return false;
    if (event.target.closest("#projects-swipe-zone")) return true;
    if (event.target.closest(".projects-header")) return !event.target.closest("button");
    return event.target === projectEls.overview
      && event.clientY < (projectEls.overviewHeader.hidden ? projectEls.overviewSelectionToolbar : projectEls.overviewHeader).getBoundingClientRect().top;
  },
  canComplete: () => selectedProjectIds.size === 0,
  onSwipe: openMainMenu
});
enableHorizontalSwipe(els.mainMenu.querySelector(".main-menu-panel"), {
  direction: "left",
  canStart: event => selectedListIds.size === 0 && !event.target.closest(".main-menu-footer, [data-open-search], .list-archive-trigger, .active-lists-trigger"),
  canComplete: () => selectedListIds.size === 0,
  onSwipe: closeMainMenu
});
enableListReordering({
  onReorder: placement => reorderTaskLists({ ...placement, archiveState: isAllLists() ? allListsArchive : mainMenuArchive }),
  canReorder: () => !allListsFiltered(),
  isSelectionMode: () => selectedListIds.size > 0,
  isSelected: id => selectedListIds.has(id),
  onLongPress: selectList,
  onSelectOnly: selectList,
  getSelectedIds: () => new Set(selectedListIds)
});
enableListReordering({
  container: document.querySelector("#desktop-nav-lists"),
  onReorder: placement => reorderTaskLists({ ...placement, archiveState: desktopArchive }),
  isSelectionMode: () => selectedListIds.size > 0,
  isSelected: id => selectedListIds.has(id),
  onLongPress: selectList,
  onSelectOnly: selectList,
  getSelectedIds: () => new Set(selectedListIds)
});
els.editorBack.addEventListener("click", () => saveAndLeaveTaskEditor({ allowEmptyNew: true, returnToSearch: true }));
