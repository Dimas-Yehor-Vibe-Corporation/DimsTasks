function openList(listId) {
  clearSearchDestination();
  const diagnosticOp = diagnostics.start("navigation.list", { list: listId });
  closeUpcoming();
  closeProjects();
  if (!isDayList(listId) && !lists.some(list => list.id === listId)) return;
  selectedListSectionIds.clear();
  activeListId = listId;
  todayLayout = null;
  selectedTaskIds = new Set();
  selectedTodayGroupIds = new Set();
  selectedListIds = new Set();
  renderListNavigation();
  const rendered = diagnostics.observe(diagnosticOp, renderCurrentTasks);
  diagnostics.capture("view.observed", diagnosticOp, { list: listId, count: rendered.length });
  if (isDayList()) syncTodayLayout().then(() => renderCurrentTasks()).catch(error => { diagnostics.error(diagnosticOp, error); todayLayout = null; });
  closeMainMenu();
  window.scrollTo(0, 0);
}
els.daySwitch.addEventListener("click", () => {
  openList(activeListId === TODAY_LIST_ID ? TOMORROW_LIST_ID : TODAY_LIST_ID);
  clearTimeout(mobileNavTimer);
  recordMobileNavigation(true);
});
els.dayChangeConfirm.addEventListener("click", () => window.location.reload());
document.addEventListener("click", event => {
  if (event.target.closest(".selection-more-placeholder:not([data-conversion-more])")) toast("В розробці");
});
document.addEventListener("click", event => {
  if (ensureCurrentDay() || event.target.closest("#day-change-confirm")) return;
  event.preventDefault();
  event.stopImmediatePropagation();
}, true);
document.addEventListener("submit", event => {
  if (ensureCurrentDay()) return;
  event.preventDefault();
  event.stopImmediatePropagation();
}, true);

async function addList(title, { fromMainMenu = true } = {}) {
  const diagnosticOp = diagnostics.start("list.create");
  const normalizedTitle = title.trim();
  if (!normalizedTitle) { diagnostics.capture("operation.rejected", diagnosticOp); return null; }
  if (listTitleTaken(lists, normalizedTitle)) {
    diagnostics.capture("operation.rejected", diagnosticOp);
    toast("Список із такою назвою вже існує");
    if (fromMainMenu) els.newListTitle.focus();
    return null;
  }
  const nextPosition = Math.max(-1, ...lists.filter(list => list.kind !== "inbox").map(list => Number.isFinite(list.position) ? list.position : -1)) + 1;
  const list = createList({ title: normalizedTitle, kind: "regular", position: nextPosition });
  try {
    diagnostics.capture("list.prepared", diagnosticOp, { list: list.id, position: list.position });
    await diagnostics.bind(diagnosticOp, listDb.put)(list);
    lists = [...lists, list].sort(compareLists);
    renderListMenu();
    if (fromMainMenu) hideNewListForm();
    toast("Список додано");
    return list;
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    toast("Не вдалося додати список");
    return null;
  }
}

const conversionPicker = document.querySelector("#list-conversion-picker");
const conversionDestination = document.querySelector("#list-conversion-destination");
const conversionError = document.querySelector("#list-conversion-error");
let pendingListConversion;
let listConversionBusy = false;

function renderListSelectOptions(select, records) {
  select.replaceChildren(...records.map(list => new Option(displayListTitle(list), list.id)));
}

function syncConversionMenu(kind, available) {
  const trigger = document.getElementById(`${kind}-conversion-more`);
  trigger.hidden = !available;
  if (!available) closeConversionMenu(trigger);
}

function closeConversionMenu(trigger, returnFocus = false) {
  document.getElementById(trigger.getAttribute("aria-controls")).hidden = true;
  trigger.setAttribute("aria-expanded", "false");
  if (returnFocus) trigger.focus({ preventScroll: true });
}

for (const trigger of document.querySelectorAll("[data-conversion-more]")) {
  const menu = document.getElementById(trigger.getAttribute("aria-controls"));
  trigger.addEventListener("click", () => {
    if (!menu.hidden) { closeConversionMenu(trigger); return; }
    menu.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    focusMenuItem(menu);
  });
  document.addEventListener("click", event => {
    if (!menu.hidden && !menu.contains(event.target) && !trigger.contains(event.target)) closeConversionMenu(trigger);
  });
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || menu.hidden) return;
    event.preventDefault();
    event.stopPropagation();
    closeConversionMenu(trigger, true);
  }, true);
  menu.querySelector("[data-convert-placement]").addEventListener("click", async event => {
    closeConversionMenu(trigger, true);
    if (listConversionBusy) return;
    const fromSection = event.currentTarget.dataset.convertPlacement === "section";
    const selectedIds = fromSection ? selectedListSectionIds : selectedListIds;
    if (selectedIds.size !== 1) {
      toast(fromSection ? "Виділіть одну секцію, щоб перетворити її на список"
        : "Виділіть один список, щоб перетворити його на секцію");
      return;
    }
    const [id] = selectedIds;
    const request = fromSection ? { listId: activeListId, sectionId: id } : { listId: id };
    try {
      const data = await appDb.exportAll();
      if (fromSection) {
        confirmListConversion(request, data);
        return;
      }
      validateListConversion(data.lists, data.sections, request);
      const destinations = conversionDestinations(data.lists, request.listId).sort(compareLists);
      pendingListConversion = { request, data };
      renderSelectedListOptions(destinations, null, conversionDestination, false, () => conversionPicker.close());
      conversionDestination.scrollTop = 0;
      conversionError.hidden = true;
      conversionError.textContent = "";
      const search = conversionDestination.querySelector(".list-dropdown-search");
      search.autofocus = true;
      syncProjectDialogViewport();
      conversionPicker.showModal();
    } catch (error) {
      toast(error.message);
    }
  });
}

const listBulkColorDialog = document.querySelector("#list-bulk-color-dialog");
const listBulkColorOptions = document.querySelector("#list-bulk-color-options");
const listBulkColorApply = listBulkColorDialog.querySelector('[type="submit"]');
const listBulkColorCancel = document.querySelector("#list-bulk-color-cancel");
const listBulkColorError = listBulkColorDialog.querySelector(".form-error");
const listBulkColorChoice = document.querySelector("#list-bulk-color-choice");
let bulkColorListIds;
let bulkColorSaving = false;

const listConversionMore = document.querySelector("#list-conversion-more");
document.querySelector("#list-bulk-color-open").addEventListener("click", () => {
  closeConversionMenu(listConversionMore, true);
  if (!selectedListIds.size) return;
  bulkColorListIds = new Set(selectedListIds);
  renderListColorOptions(listBulkColorOptions);
  document.querySelector("#list-bulk-color-count").textContent = `Вибрано списків: ${bulkColorListIds.size}`;
  listBulkColorChoice.textContent = "Виберіть колір";
  listBulkColorError.hidden = true;
  listBulkColorApply.disabled = true;
  syncProjectDialogViewport();
  listBulkColorDialog.showModal();
});
listBulkColorOptions.addEventListener("change", event => {
  listBulkColorChoice.textContent = event.target.getAttribute("aria-label");
  listBulkColorError.hidden = true;
  listBulkColorApply.disabled = bulkColorSaving;
});
listBulkColorCancel.addEventListener("click", () => listBulkColorDialog.close());
listBulkColorDialog.addEventListener("keydown", event => {
  if (event.key === "Escape") event.stopPropagation();
});
listBulkColorDialog.addEventListener("cancel", event => {
  if (bulkColorSaving) event.preventDefault();
});
listBulkColorDialog.querySelector("form").addEventListener("submit", async event => {
  event.preventDefault();
  const color = listBulkColorOptions.dataset.pickedColor;
  if (bulkColorSaving || color === undefined) return;
  bulkColorSaving = listBulkColorApply.disabled = listBulkColorCancel.disabled = true;
  try {
    const updated = await listDb.setAccentColor(bulkColorListIds, color);
    const updatedById = new Map(updated.map(list => [list.id, list]));
    lists = lists.map(list => updatedById.get(list.id) || list).sort(compareLists);
    renderListNavigation();
    renderCurrentTasks();
    listBulkColorDialog.close();
    toast("Колір вибраних списків збережено");
  } catch (error) {
    listBulkColorError.textContent = error instanceof DOMException ? "Не вдалося зберегти колір. Спробуйте ще раз." : error.message;
    listBulkColorError.hidden = false;
  } finally {
    bulkColorSaving = listBulkColorApply.disabled = listBulkColorCancel.disabled = false;
  }
});

function validateConversionDestination() {
  const { request } = pendingListConversion;
  let message = "";
  try { validateListConversion(pendingListConversion.data.lists, pendingListConversion.data.sections, request); }
  catch (error) { message = error.message; }
  conversionError.textContent = message;
  conversionError.hidden = !message;
  return !message;
}

conversionDestination.addEventListener("click", event => {
  const option = event.target.closest("[data-list-id]");
  if (!option || listConversionBusy) return;
  pendingListConversion.request.destinationId = option.dataset.listId;
  for (const item of conversionDestination.querySelectorAll("[data-list-id]")) {
    item.classList.toggle("is-selected", item === option);
    item.setAttribute("aria-selected", String(item === option));
  }
  if (!validateConversionDestination()) return;
  const { request, data } = pendingListConversion;
  const source = data.lists.find(list => list.id === request.listId);
  const destination = data.lists.find(list => list.id === request.destinationId);
  conversionPicker.close();
  confirmListConversion(request, data, `Перетворити список «${source.title}» на секцію списку «${destination.title}»?`, () => {
    syncProjectDialogViewport();
    conversionPicker.showModal();
  });
});
document.querySelector("#list-conversion-cancel").addEventListener("click", () => conversionPicker.close());

function confirmListConversion(request, data, question, returnToPicker) {
  const { source, titles, taskIds, sourceArchived } = listConversionConfirmation(data.lists, data.sections, data.tasks, request);
  if (request.sectionId) {
    const listType = sourceArchived ? "архівований список" : "список";
    question = `Перетворити секцію «${source.title}» на ${listType}?`;
  }
  request = { ...request, confirmation: { titles, taskIds, sourceArchived } };
  confirmEditorSave(`${question} Завдань буде перенесено: ${taskIds.length}.`, async () => {
    if (listConversionBusy) return;
    listConversionBusy = true;
    try {
      let placement;
      try {
        placement = await convertListPlacement(request);
      } catch (error) {
        toast(error instanceof DOMException ? "Не вдалося зберегти перетворення" : error.message);
        return;
      }
      const [nextLists, nextSections, nextProjects, nextTasks, defaultListId] = await Promise.all([
        listDb.all(), sectionDb.all(), projectDb.all(), taskDb.all(), settingsDb.todayListId()
      ]);
      lists = nextLists.sort(compareLists);
      sections = nextSections;
      projects = nextProjects;
      tasks = nextTasks.sort(compareTasks);
      todayDefaultListId = defaultListId || INBOX_LIST_ID;
      openList(placement.listId);
      renderProjects();
      renderCompletedTasks();
      refreshSearchDialog();
      if (placement.sectionId) {
        els.list.querySelector(`[data-section-id="${CSS.escape(placement.sectionId)}"]`)
          ?.scrollIntoView({ block: "nearest" });
      }
      recordMobileNavigation(true);
    } catch (_error) {
      toast("Перетворення збережено. Перезавантажте застосунок, щоб оновити екран");
    } finally {
      listConversionBusy = false;
    }
  }, returnToPicker || (() => {}), { saveLabel: "Перетворити", discardLabel: "Скасувати", listConversion: true, returnOnCancel: Boolean(returnToPicker) });
}

function showListEditorError(message = "") {
  els.listEditorError.textContent = message;
  els.listEditorError.hidden = !message;
}

function orderedListSections(listId = activeListId) {
  return listSectionOrder(sections, listId);
}

const listCollapseAll = createCollapseAllButton(els.list, els.currentListHeading);

function syncListCollapseAll() {
  const day = isDayList();
  const items = day
    ? (todayLayout?.date === activePlanDate() ? todayLayout.groups : [])
    : (activeList()?.kind === "regular" ? orderedListSections() : []);
  syncCollapseAllButton(listCollapseAll, items, day ? "групи" : "секції",
    selectedTaskIds.size > 0 || selectedTodayGroupIds.size > 0 || selectedListSectionIds.size > 0);
}

listCollapseAll.addEventListener("click", async () => {
  listCollapseAll.disabled = true;
  try {
    if (isDayList()) {
      await changeTodayLayout(layout => {
        if (!layout) return layout;
        const collapsed = layout.groups.some(group => !group.collapsed);
        return { ...layout, groups: layout.groups.map(group => ({ ...group, collapsed })) };
      });
    } else {
      const listSections = orderedListSections();
      const collapsed = listSections.some(section => !section.collapsed);
      const updatedAt = new Date().toISOString();
      const updates = new Map(listSections.map(section => [section.id, { ...section, collapsed, updatedAt }]));
      await sectionDb.editMany([...updates.values()], listSections);
      sections = sections.map(section => updates.get(section.id) || section);
    }
    renderCurrentTasks();
  } catch (_error) {
    toast("Не вдалося змінити стан секцій або груп");
  } finally {
    listCollapseAll.disabled = false;
  }
});

function syncListSectionSelection() {
  const regular = activeList()?.kind === "regular" && projectEls.screen.hidden;
  const valid = new Set(regular ? orderedListSections().map(section => section.id) : []);
  for (const id of selectedListSectionIds) if (!valid.has(id)) selectedListSectionIds.delete(id);
  const selected = selectedListSectionIds.size > 0;
  syncConversionMenu("section", selected);
  document.querySelector("#list-section-selection-toolbar").hidden = !selected;
  document.querySelector("#list-section-selection-count").textContent = `Секцій: ${selectedListSectionIds.size}`;
  document.querySelector("#list-section-rename").disabled = selectedListSectionIds.size !== 1 || projectSectionBusy;
  for (const id of ["list-section-dissolve", "list-section-delete"]) document.getElementById(id).disabled = projectSectionBusy;
  document.querySelector("#list-assign-section").hidden = !regular || !selectedTaskIds.size;
  syncListCollapseAll();
  if (regular) {
    els.normalHeader.hidden = selected || selectedTaskIds.size > 0;
    els.selectionToolbar.hidden = selected || !selectedTaskIds.size;
    els.shell.classList.toggle("selection-active", selected || selectedTaskIds.size > 0);
  }
  for (const row of els.list.querySelectorAll(":scope > .list-section")) {
    const section = sections.find(section => section.id === row.dataset.sectionId && section.listId === activeListId);
    if (!section) continue;
    const chosen = selectedListSectionIds.has(section.id);
    row.classList.toggle("section-selected", chosen);
    const toggle = row.querySelector(".list-section-toggle");
    toggle.setAttribute("aria-pressed", String(chosen));
    const members = row.querySelector(".list-section-tasks");
    const containsSelected = [...members.querySelectorAll("[data-id]")].some(task => selectedTaskIds.has(task.dataset.id));
    members.hidden = chosen || (section.collapsed && !containsSelected);
    toggle.setAttribute("aria-expanded", String(!members.hidden));
  }
}
function clearListSectionSelection() {
  selectedListSectionIds.clear();
  syncListSectionSelection();
}
function selectListSection(id, only = false) {
  if (projectSectionBusy || activeList()?.kind !== "regular" || !sections.some(section => section.id === id && section.listId === activeListId)) return;
  if (only) selectedListSectionIds.clear();
  selectedListSectionIds.add(id);
  selectedTaskIds.clear();
  selectedTodayGroupIds.clear();
  closeSelectedListDropdown();
  els.list.classList.remove("selection-mode");
  els.list.querySelectorAll(".swipe-row.selected").forEach(row => { row.classList.remove("selected"); row.setAttribute("aria-selected", "false"); });
  syncListSectionSelection();
}
async function changeListSections(transform, expectedListId = activeListId) {
  const diagnosticOp = diagnostics.start("list.sections", { list: expectedListId });
  if (projectSectionBusy) return false;
  projectSectionBusy = true;
  syncListSectionSelection();
  try {
    const list = activeList();
    if (!projectEls.screen.hidden || list?.kind !== "regular" || list.id !== expectedListId) throw new Error("Список змінився. Спробуйте ще раз");
    const plan = transform(list);
    await diagnostics.bind(diagnosticOp, sectionDb.applyChanges)(plan, { sections, tasks });
    const sectionUpdates = new Map((plan.sections || []).map(section => [section.id, section]));
    const deletedSections = new Set(plan.deletedSectionIds || []);
    sections = sections.filter(section => !deletedSections.has(section.id)).map(section => {
      const updated = sectionUpdates.get(section.id);
      sectionUpdates.delete(section.id);
      return updated || section;
    }).concat([...sectionUpdates.values()]);
    const taskUpdates = new Map((plan.tasks || []).map(task => [task.id, task]));
    const deletedTasks = new Set(plan.deletedTaskIds || []);
    tasks = tasks.filter(task => !deletedTasks.has(task.id)).map(task => taskUpdates.get(task.id) || task);
    selectedTaskIds = new Set([...selectedTaskIds].filter(id => !deletedTasks.has(id)));
    renderCurrentTasks();
    renderCompletedTasks();
    return true;
  } catch (error) { diagnostics.error(diagnosticOp, error);
    const field = projectEls.newSectionDialog.open ? projectEls.newSectionError
      : document.querySelector(projectEls.sectionActionDialog.open ? "#project-section-action-error" : "#project-section-picker-error");
    if (projectEls.newSectionDialog.open || projectEls.sectionActionDialog.open || projectEls.sectionsDialog.open) {
      field.textContent = error.message || "Не вдалося змінити секції";
      field.hidden = false;
    } else toast("Не вдалося змінити секції");
    return false;
  } finally { projectSectionBusy = false; syncListSectionSelection(); }
}
document.querySelector("#list-assign-section").addEventListener("click", openProjectSections);
document.querySelector("#list-section-selection-close").addEventListener("click", clearListSectionSelection);
for (const action of ["rename", "dissolve", "delete"]) document.getElementById(`list-section-${action}`).addEventListener("click", () => openProjectSectionAction(action));
els.list.addEventListener("contextmenu", event => { if (event.target.closest(".list-section-toggle")) event.preventDefault(); });
els.list.addEventListener("keydown", event => {
  const header = event.target.closest(".list-section-toggle");
  if (!header || activeList()?.kind !== "regular") return;
  const id = header.closest(".list-section").dataset.sectionId;
  if (event.key === "Escape") { clearListSectionSelection(); event.preventDefault(); }
  if (event.key === " " && event.shiftKey) { selectListSection(id); event.preventDefault(); }
  if (event.altKey && ["ArrowUp", "ArrowDown"].includes(event.key)) {
    event.preventDefault();
    const ordered = orderedListSections();
    const index = ordered.findIndex(section => section.id === id);
    if ((event.key === "ArrowUp" && index <= 0) || (event.key === "ArrowDown" && index >= ordered.length - 1)) return;
    const target = event.key === "ArrowUp" ? index - 1 : index + 2;
    changeListSections(list => reorderListSections(sections, list.id, new Set([id]), ordered[target]?.id || null));
  }
});
enableProjectCardReorder({
  container: els.list, cardSelector: ".list-section", handleSelector: ".list-section-toggle", insertionSelector: ".list-section-heading", idKey: "sectionId", requireSelectionForDrag: true,
  isSelectionMode: () => !projectSectionBusy && selectedListSectionIds.size > 0,
  isSelected: id => !projectSectionBusy && selectedListSectionIds.has(id),
  onLongPress: id => selectListSection(id), onSelectOnly: id => selectListSection(id, true),
  getSelectedIds: () => new Set(selectedListSectionIds),
  onReorder: ({ selectedIds, beforeId }) => changeListSections(list => reorderListSections(sections, list.id, selectedIds, beforeId))
});

function openListEditor() {
  const list = activeList();
  if (list?.kind !== "regular") return;
  closingScreens.delete(els.listEditor);
  cancelAnimationFrame(listEditorOpenFrame);
  els.listEditorName.value = displayListTitle(list);
  els.listEditorArchived.checked = isListArchived(list);
  renderListColorOptions(document.querySelector("#list-color-options"), list.customFields?.accentColor, { listSettings: true });
  els.listDeleteOpen.hidden = false;
  els.listDeleteConfirm.hidden = true;
  showListEditorError();
  els.listEditor.hidden = false;
  renderRecordTimestamps(document.getElementById("list-timestamps"), list, false);
  els.listEditor.classList.remove("is-open");
  els.listEditorOpen.setAttribute("aria-expanded", "true");
  document.body.classList.add("list-editor-open");
  listEditorOpenFrame = requestAnimationFrame(() => {
    listEditorOpenFrame = requestAnimationFrame(() => {
      els.listEditor.classList.add("is-open");
      els.listEditorName.focus({ preventScroll: true });
      els.listEditorName.select();
    });
  });
  if (!mobileNavigationEnabled()) history.pushState({ listEditor: true }, "");
}

function closeListEditor({ fromHistory = false } = {}) {
  if (els.listEditor.hidden) return;
  cancelAnimationFrame(listEditorOpenFrame);
  els.listEditor.classList.remove("is-open");
  els.listEditorOpen.setAttribute("aria-expanded", "false");
  document.body.classList.remove("list-editor-open");
  afterScreenExit(els.listEditor, () => {
    els.listEditor.hidden = true;
    if (!els.listEditorOpen.hidden) els.listEditorOpen.focus({ preventScroll: true });
  });
  if (!mobileNavigationEnabled() && !fromHistory && history.state?.listEditor) history.back();
}

async function persistListEdit(list, updated, diagnosticOp) {
  await diagnostics.bind(diagnosticOp, listDb.editMany)([updated], [list]);
  lists = lists.map(item => item.id === updated.id ? stampMeaningfulEdit(list, updated) : item).sort(compareLists);
  renderListNavigation();
  renderCurrentTasks();
}

function editListHeading() {
  const list = activeList();
  const heading = els.currentListHeading;
  if (!desktopNavMedia.matches || list?.kind !== "regular" || heading.querySelector("input")) return;

  const input = document.createElement("input");
  input.type = "text";
  input.maxLength = 80;
  input.value = displayListTitle(list);
  input.setAttribute("aria-label", "Назва списку");
  heading.replaceChildren(input);
  input.focus();
  input.select();

  function cancel() {
    input.disabled = true;
    if (input.isConnected) heading.textContent = displayListTitle(activeList());
  }

  async function save() {
    if (!input.isConnected || input.disabled) return;
    const title = input.value.trim();
    const error = !title ? "Введіть назву списку" :
      listTitleTaken(lists, title, list.id) ? "Список із такою назвою вже існує" : "";
    if (error) {
      cancel();
      toast(error);
      return;
    }
    if (title === displayListTitle(list)) {
      cancel();
      return;
    }
    input.disabled = true;
    const diagnosticOp = diagnostics.start("list.rename");
    try {
      await persistListEdit(list, { ...list, title, updatedAt: nowIso() }, diagnosticOp);
      toast("Назву списку збережено");
    } catch (error) {
      diagnostics.error(diagnosticOp, error);
      cancel();
      toast("Не вдалося зберегти список. Спробуйте ще раз.");
    }
  }

  input.addEventListener("keydown", event => {
    if (event.isComposing) return;
    if (event.key !== "Enter" && event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Escape") cancel();
    else save();
  });
  input.addEventListener("blur", save);
}
async function saveActiveListName(event, { fromHistory = false } = {}) {
  const diagnosticOp = diagnostics.start("list.rename");
  event?.preventDefault();
  const list = activeList();
  if (list?.kind !== "regular") return;
  const title = els.listEditorName.value.trim();
  if (!title) {
    showListEditorError("Введіть назву списку");
    els.listEditorName.focus();
    return;
  }
  if (listTitleTaken(lists, title, list.id)) {
    showListEditorError("Список із такою назвою вже існує");
    els.listEditorName.focus();
    return;
  }
  const isArchived = els.listEditorArchived.checked;
  const color = document.querySelector("#list-color-options").dataset.pickedColor;
  const customFields = { ...list.customFields };
  if (TODAY_GROUP_COLORS.includes(color) || OPEN_PROPS_LIST_COLORS.has(color)) customFields.accentColor = color;
  else if (color === "") delete customFields.accentColor;
  const updated = { ...list, title, customFields, isListArchived: isArchived, updatedAt: new Date().toISOString() };
  try {
    await persistListEdit(list, updated, diagnosticOp);
    closeListEditor({ fromHistory });
    toast("Налаштування списку збережено");
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    showListEditorError("Не вдалося зберегти список. Спробуйте ще раз.");
  }
}

async function deleteActiveList() {
  const diagnosticOp = diagnostics.start("list.delete");
  const list = activeList();
  if (list?.kind !== "regular") return;
  const now = new Date().toISOString();
  els.listDeleteConfirmButton.disabled = true;
  try {
    await diagnostics.bind(diagnosticOp, listDb.deleteAndMoveTasksToInbox)(list.id, now);
    tasks = tasks.map(task => task.listId === list.id ? { ...task, listId: INBOX_LIST_ID, sectionId: null, updatedAt: now } : task);
    lists = lists.filter(item => item.id !== list.id);
    sections = sections.filter(section => section.listId !== list.id);
    activeListId = INBOX_LIST_ID;
    selectedTaskIds = new Set();
    closeListEditor();
    renderListNavigation();
    renderCurrentTasks();
    window.scrollTo(0, 0);
    toast("Список видалено, завдання перенесено до «Нові»");
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    showListEditorError("Не вдалося видалити список. Спробуйте ще раз.");
  } finally {
    els.listDeleteConfirmButton.disabled = false;
  }
}

function selectList(id) {
  if (!lists.some(list => list.id === id && list.kind === "regular")) return;
  selectedListIds = new Set([id]);
  renderListMenu();
}

function toggleListSelection(id) {
  if (!lists.some(list => list.id === id && list.kind === "regular")) return;
  const next = new Set(selectedListIds);
  if (next.has(id)) next.delete(id); else next.add(id);
  selectedListIds = next;
  renderListMenu();
}

function clearListSelection() {
  delete els.mainMenuLists.dataset.suppressListClick;
  selectedListIds = new Set();
  renderListMenu();
}

function closeSelectedListsDeleteDialog() {
  els.listSelectionDeleteBackdrop.hidden = true;
  document.body.classList.remove("project-delete-dialog-open");
  (matchMedia("(min-width: 760px)").matches && els.mainMenu.hidden
    ? document.querySelector("#desktop-list-delete-selected") : listConversionMore).focus({ preventScroll: true });
}

async function deleteSelectedLists() {
  const diagnosticOp = diagnostics.start("list.bulk_delete", { count: selectedListIds.size });
  const ids = new Set(selectedListIds);
  if (!ids.size) return;
  const previousActiveListId = activeListId;
  const now = new Date().toISOString();
  els.listSelectionDeleteConfirm.disabled = true;
  try {
    const snapshot = await diagnostics.bind(diagnosticOp, listDb.deleteManyAndMoveTasksToInbox)([...ids], now);
    tasks = tasks.map(task => ids.has(task.listId) ? { ...task, listId: INBOX_LIST_ID, sectionId: null, updatedAt: now } : task);
    lists = lists.filter(list => !ids.has(list.id));
    sections = sections.filter(section => !ids.has(section.listId));
    if (ids.has(activeListId)) activeListId = INBOX_LIST_ID;
    selectedListIds = new Set();
    closeSelectedListsDeleteDialog();
    renderListNavigation();
    renderCurrentTasks();
    toast(ids.size === 1 ? "Список видалено, завдання перенесено до «Нові»" : `Видалено списків: ${ids.size}. Завдання перенесено до «Нові»`, {
      duration: 3000,
      action: async () => {
        try {
          await diagnostics.bind(diagnosticOp, listDb.restoreDeleted)(snapshot);
          lists = (await listDb.all()).sort(compareLists);
          sections = await sectionDb.all();
          activeListId = previousActiveListId;
          renderListNavigation();
          await refresh();
          toast(ids.size === 1 ? "Список відновлено" : `Відновлено списків: ${ids.size}`);
        } catch (_error) { diagnostics.error(diagnosticOp, _error);
          toast("Не вдалося відновити списки");
        }
      }
    });
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    toast("Не вдалося видалити списки. Спробуйте ще раз.");
  } finally {
    els.listSelectionDeleteConfirm.disabled = false;
  }
}

async function reorderTaskLists({ selectedIds, beforeId, method, sourceArchived, destinationArchived, archiveState }) {
  const diagnosticOp = diagnostics.start("list.reorder", { count: selectedIds.size, beforeList: beforeId, method });
  try {
    const { ordered, changed, originals } = await diagnostics.bind(diagnosticOp, listDb.reorder)(
      selectedIds, beforeId, { sourceArchived, destinationArchived }
    );
    lists = ordered.sort(compareLists);
    if (changed.length) {
      diagnostics.order(diagnosticOp, "list", originals, changed, selectedIds);
      if (destinationArchived) rememberArchiveExpansion(archiveState, true);
      else if (archiveState !== desktopArchive) rememberActiveMenuLists(true);
    }
    diagnostics.observe(diagnosticOp, renderListMenu);
    return changed.length > 0;
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    renderListMenu();
    toast("Не вдалося зберегти порядок списків");
    return false;
  }
}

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
