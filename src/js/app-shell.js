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
const clearDataDialog = document.querySelector("#clear-data-dialog");
const clearDataPhrase = document.querySelector("#clear-data-phrase");
const clearDataConfirm = document.querySelector("#clear-data-confirm");
let clearDataSnapshot = null;
function resetClearDataDialog() {
  document.querySelector("#clear-data-form").reset();
  document.querySelector("#clear-data-error").hidden = true;
  clearDataConfirm.disabled = true;
}
document.querySelector("#clear-data-open").addEventListener("click", () => {
  resetClearDataDialog();
  clearDataDialog.showModal();
  clearDataPhrase.focus();
});
document.querySelector("#clear-data-cancel").addEventListener("click", () => {
  diagnostics.capture("operation.cancelled", diagnostics.start("data.clear"));
  clearDataDialog.close();
});
document.querySelectorAll('#clear-data-form input[type="checkbox"]').forEach(input => input.addEventListener("change", () => {
  clearDataConfirm.disabled = !document.querySelector('#clear-data-form input[type="checkbox"]:checked')
    || clearDataPhrase.value.trim().toLocaleLowerCase("uk-UA").replace(/\s+/g, " ") !== "так, видалити";
}));
clearDataPhrase.addEventListener("input", () => {
  clearDataConfirm.disabled = !document.querySelector('#clear-data-form input[type="checkbox"]:checked')
    || clearDataPhrase.value.trim().toLocaleLowerCase("uk-UA").replace(/\s+/g, " ") !== "так, видалити";
  document.querySelector("#clear-data-error").hidden = true;
});
document.querySelector("#clear-data-form").addEventListener("submit", async event => {
  const diagnosticOp = diagnostics.start("data.clear");
  event.preventDefault();
  if (clearDataConfirm.disabled) { diagnostics.capture("operation.rejected", diagnosticOp); document.querySelector("#clear-data-error").hidden = false; return; }
  clearDataConfirm.disabled = true;
  const selection = { completed: document.querySelector("#clear-completed").checked,
    active: document.querySelector("#clear-active").checked,
    lists: document.querySelector("#clear-lists").checked,
    projects: document.querySelector("#clear-projects").checked,
    settings: document.querySelector("#clear-settings").checked };
  try {
    diagnostics.capture("clear.selection", diagnosticOp, selection);
    const snapshot = await diagnostics.bind(diagnosticOp, appDb.clearUserData)(selection);
    clearDataSnapshot = { data: snapshot, expected: selection.lists
      ? placementInventory({ lists: [{ id: INBOX_LIST_ID }], sections: [] }) : placementInventory(snapshot) };
    clearDataDialog.close();
    await initializeApp();
    toast(selection.completed && !selection.active && !selection.lists && !selection.projects && !selection.settings ? "Історію видалено" : "Вибрані дані видалено", { duration: 3000, action: async () => {
      if (!clearDataSnapshot) return;
      const undoOp = diagnostics.start("action.undo", { parent: diagnosticOp?.id });
      const saved = clearDataSnapshot;
      clearDataSnapshot = null;
      try {
        await diagnostics.bind(undoOp, appDb.replaceAll)(saved.data, saved.expected);
        await initializeApp();
        toast("Очищення скасовано");
      } catch (_error) { diagnostics.error(undoOp, _error);
        clearDataSnapshot = saved;
        toast("Не вдалося відновити дані");
      }
    } });
    setTimeout(() => { if (clearDataSnapshot?.data === snapshot) clearDataSnapshot = null; }, 3000);
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    clearDataConfirm.disabled = false;
    toast("Не вдалося очистити дані");
  }
});
clearDataDialog.addEventListener("click", event => { if (event.target === clearDataDialog) clearDataDialog.close(); });
 els.navUpcoming.addEventListener("click", openUpcoming);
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
els.settingsOpen.addEventListener("click", openSettings);
els.settingsClose.addEventListener("click", () => closeSettings());
const titleHelpDialog = document.querySelector("#title-help-dialog");
document.querySelector("#title-help-open").addEventListener("click", () => titleHelpDialog.showModal());
document.querySelector("#title-help-close").addEventListener("click", () => titleHelpDialog.close());
titleHelpDialog.addEventListener("keydown", event => {
  if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); titleHelpDialog.close(); }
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
els.backupExport.addEventListener("click", async () => {
  const diagnosticOp = diagnostics.start("backup.export");
  if (backupBusy) return;
  const useFolder = !!backupDirectoryHandle && typeof window.showDirectoryPicker === "function";
  if (!useFolder && els.backupDownloadLink.href) {
    els.backupDownloadLink.click();
    clearPreparedBackupDownload();
    els.backupStatus.textContent = "Завантаження бекапу повторено.";
    return;
  }
  backupBusy = true;
  els.backupStatus.textContent = "Підготовка копії…";
  try {
    const exportDirectory = useFolder ? await pickBackupDirectory("readwrite") : null;
    const prefix = normalizeBackupPrefix(els.backupPrefix.value);
    els.backupPrefix.value = prefix;
    const version = backupNextVersion;
    let counts;
    let savedName;
    if (useFolder) {
      clearPreparedBackupDownload();
      const prepared = await prepareBackup({ prefix, version });
      savedName = await writeBackupToDirectory(exportDirectory, prepared.fileName, prepared.blob);
      counts = prepared.counts;
    } else {
      counts = await downloadBackup(els.backupDownloadLink, { prefix, version });
    }
    diagnostics.capture("backup.prepared", diagnosticOp, { count: counts.tasks });
    backupNextVersion = version + 1;
    try { await diagnostics.bind(diagnosticOp, settingsDb.setBackupNaming)(prefix, backupNextVersion); } catch (_error) { diagnostics.error(diagnosticOp, _error);
      // The file is ready; keep the next number for this session.
    }
    els.backupStatus.textContent = useFolder
      ? `Бекап ${savedName} збережено в папці ${backupDirectoryHandle.name}: ${counts.tasks} завдань, ${counts.projects} проєктів, ${counts.lists} списків.`
      : `Бекап підготовлено: ${counts.tasks} завдань, ${counts.projects} проєктів, ${counts.lists} списків. Якщо завантаження не почалося, натисніть «Експорт бекапу» ще раз.`;
  } catch (error) { diagnostics.error(diagnosticOp, error);
    els.backupStatus.textContent = error.name === "NotAllowedError"
      ? "Не вдалося записати бекап у папку. Перевірте дозвіл Chrome або виберіть папку ще раз."
      : error.message || "Не вдалося створити копію";
  } finally { backupBusy = false; }
});
els.backupImportOpen.addEventListener("click", importFromBackupDirectory);
els.backupFolderChoose.addEventListener("click", async () => {
  if (backupBusy || backupImportPending) return;
  els.backupStatus.textContent = "Відкриваємо вибір папки… Перевірте діалог браузера.";
  try {
    await pickBackupDirectory();
    clearBackupSelection();
    els.backupStatus.textContent = "Папку бекапів вибрано.";
  } catch (error) {
    els.backupStatus.textContent = error.name === "AbortError" ? "Вибір папки скасовано." : error.message || "Не вдалося вибрати папку.";
  }
});
els.backupPrefix.addEventListener("input", clearPreparedBackupDownload);
els.backupFile.addEventListener("change", () => chooseBackup(els.backupFile.files[0]));
els.backupMerge.addEventListener("click", () => applyBackup("merge"));
els.backupReplace.addEventListener("click", () => applyBackup("replace"));
els.backupCancel.addEventListener("click", () => { diagnostics.capture("operation.cancelled", diagnostics.start("backup.import")); clearBackupSelection(); els.backupStatus.textContent = "Імпорт скасовано"; });
els.listEditorOpen.addEventListener("click", openListEditor);
els.currentListHeading.addEventListener("click", editListHeading);
els.listEditorClose.addEventListener("click", saveActiveListName);
els.listEditorForm.addEventListener("submit", saveActiveListName);
els.listEditorName.addEventListener("input", () => showListEditorError());
els.listDeleteOpen.addEventListener("click", () => {
  els.listDeleteOpen.hidden = true;
  els.listDeleteConfirm.hidden = false;
  els.listDeleteCancel.focus();
});
els.listDeleteCancel.addEventListener("click", () => {
  els.listDeleteConfirm.hidden = true;
  els.listDeleteOpen.hidden = false;
  els.listDeleteOpen.focus();
});
els.listDeleteConfirmButton.addEventListener("click", deleteActiveList);
window.addEventListener("popstate", event => {
  if (mobileNavigationEnabled()) return;
  if (event.state?.allLists) { openMainMenu({ fromHistory: true, allLists: true }); return; }
  if (event.state?.overviewList) { openList(event.state.overviewList); return; }
  if (event.state?.mainMenu && isAllLists()) { openMainMenu({ fromHistory: true }); return; }
  if (restoreDesktopSearchDialog(event.state)) return;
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
document.querySelector("#interface-accent-options").addEventListener("change", async event => {
  const options = event.currentTarget;
  const previous = options.querySelector(".color-options").dataset.preferredAccent;
  const selected = event.target.value;
  options.disabled = true;
  try {
    await settingsDb.setInterfaceAccent(selected);
    renderInterfaceAccent(selected);
  } catch {
    renderInterfaceAccent(previous);
    toast("Не вдалося зберегти акцент");
  } finally {
    options.disabled = false;
  }
});

els.themeToggle.addEventListener("change", async () => {
  const diagnosticOp = diagnostics.start("settings.theme_toggle");
  const previousTheme = manualTheme;
  manualTheme = els.themeToggle.checked ? "dark" : "light";
  renderAppearanceSettings();
  try {
    await diagnostics.bind(diagnosticOp, settingsDb.setTheme)(manualTheme);
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    manualTheme = previousTheme;
    renderAppearanceSettings();
    toast("Не вдалося зберегти тему");
  }
});
els.systemThemeToggle.addEventListener("change", async () => {
  const diagnosticOp = diagnostics.start("settings.system_theme_toggle");
  const previous = useSystemTheme;
  useSystemTheme = els.systemThemeToggle.checked;
  renderAppearanceSettings();
  try {
    await diagnostics.bind(diagnosticOp, settingsDb.setUseSystemTheme)(useSystemTheme);
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    useSystemTheme = previous;
    renderAppearanceSettings();
    toast("Не вдалося зберегти режим теми");
  }
});
els.returnOverdueToggle.addEventListener("change", async () => {
  const diagnosticOp = diagnostics.start("settings.return_overdue_toggle");
  const previous = returnOverdueToInbox;
  returnOverdueToInbox = els.returnOverdueToggle.checked;
  try {
    await diagnostics.bind(diagnosticOp, settingsDb.setReturnOverdueToInbox)(returnOverdueToInbox);
    if (await processOverdueTasks()) renderCurrentTasks();
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    returnOverdueToInbox = previous;
    els.returnOverdueToggle.checked = previous;
    toast("Не вдалося зберегти налаштування");
  }
});
els.searchActiveListsFirstToggle.addEventListener("change", async () => {
  const toggle = els.searchActiveListsFirstToggle;
  const diagnosticOp = diagnostics.start("settings.search_active_lists_first");
  toggle.disabled = true;
  try {
    await diagnostics.bind(diagnosticOp, settingsDb.setSearchActiveListsFirst)(toggle.checked);
    searchActiveListsFirst = toggle.checked;
  } catch (error) {
    diagnostics.error(diagnosticOp, error);
    toggle.checked = searchActiveListsFirst;
    toast("Не вдалося зберегти налаштування");
  } finally { toggle.disabled = false; }
});
els.showEarliestGroupTimeToggle.addEventListener("change", async () => {
  const toggle = els.showEarliestGroupTimeToggle;
  const diagnosticOp = diagnostics.start("settings.show_earliest_group_time");
  toggle.disabled = true;
  try {
    await diagnostics.bind(diagnosticOp, settingsDb.setShowEarliestGroupTime)(toggle.checked);
  } catch (error) {
    diagnostics.error(diagnosticOp, error);
    toggle.checked = showEarliestGroupTime;
    toast("Не вдалося зберегти налаштування");
    return;
  } finally { toggle.disabled = false; }
  showEarliestGroupTime = toggle.checked;
  renderCurrentTasks();
});
els.taskDescriptionExpandedToggle.addEventListener("change", async () => {
  const toggle = els.taskDescriptionExpandedToggle;
  const diagnosticOp = diagnostics.start("settings.task_description_expanded");
  toggle.disabled = true;
  try {
    await diagnostics.bind(diagnosticOp, settingsDb.setTaskDescriptionExpanded)(toggle.checked);
    taskDescriptionExpanded = toggle.checked;
  } catch (error) {
    diagnostics.error(diagnosticOp, error);
    toggle.checked = taskDescriptionExpanded;
    toast("Не вдалося зберегти налаштування");
  } finally { toggle.disabled = false; }
});
els.inboxContinuousAddToggle.addEventListener("change", async () => {
  const toggle = els.inboxContinuousAddToggle;
  const diagnosticOp = diagnostics.start("settings.inbox_continuous_add");
  toggle.disabled = true;
  try {
    await diagnostics.bind(diagnosticOp, settingsDb.setInboxContinuousAdd)(toggle.checked);
    inboxContinuousAdd = toggle.checked;
  } catch (error) {
    diagnostics.error(diagnosticOp, error);
    toggle.checked = inboxContinuousAdd;
    toast("Не вдалося зберегти налаштування");
  } finally { toggle.disabled = false; }
});
els.todayTaskCreationSelect.addEventListener("change", async () => {
  const diagnosticOp = diagnostics.start("settings.today_task_creation_select");
  const select = els.todayTaskCreationSelect;
  select.disabled = true;
  try {
    await diagnostics.bind(diagnosticOp, settingsDb.setTodayTaskCreationMode)(select.value);
    todayTaskCreationMode = select.value;
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    select.value = todayTaskCreationMode;
    toast("Не вдалося зберегти налаштування");
  } finally { select.disabled = false; }
});
els.showCompletedProjectsToggle.addEventListener("change", async () => {
  const toggle = els.showCompletedProjectsToggle;
  const enabled = toggle.checked;
  toggle.disabled = true;
  try {
    await settingsDb.setShowCompletedProjects(enabled);
    showCompletedProjects = enabled;
    renderProjects();
  } catch {
    toggle.checked = showCompletedProjects;
    toast("Не вдалося зберегти налаштування");
  } finally {
    toggle.disabled = false;
  }
});

els.projectPreviewToggle.addEventListener("change", async () => {
  const diagnosticOp = diagnostics.start("settings.project_preview_toggle");
  const previous = projectPreview;
  projectPreview = els.projectPreviewToggle.checked;
  try { await diagnostics.bind(diagnosticOp, settingsDb.setProjectPreview)(projectPreview); delete projectEls.steps.dataset.previewProjectId; }
  catch (_error) { diagnostics.error(diagnosticOp, _error); projectPreview = previous; els.projectPreviewToggle.checked = previous; toast("Не вдалося зберегти налаштування"); }
});
els.startScreenSelect.addEventListener("change", async () => {
  const diagnosticOp = diagnostics.start("settings.start_screen_select");
  const previous = startScreen;
  startScreen = els.startScreenSelect.value;
  try {
    await diagnostics.bind(diagnosticOp, settingsDb.setStartScreen)(startScreen);
    toast("Стартовий екран збережено");
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    startScreen = previous;
    els.startScreenSelect.value = previous;
    toast("Не вдалося зберегти стартовий екран");
  }
});
els.calendarRangeSelect.addEventListener("change", async () => {
  const diagnosticOp = diagnostics.start("settings.calendar_range_select");
  const previous = calendarRangeMode;
  calendarRangeMode = els.calendarRangeSelect.value;
  try { await diagnostics.bind(diagnosticOp, settingsDb.setCalendarRange)(calendarRangeMode); }
  catch (_error) { diagnostics.error(diagnosticOp, _error);
    calendarRangeMode = previous;
    els.calendarRangeSelect.value = previous;
    toast("Не вдалося зберегти період календаря");
  }
});
els.editorBack.addEventListener("click", () => saveAndLeaveTaskEditor({ allowEmptyNew: true, returnToSearch: true }));
