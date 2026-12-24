function selectTask(id) {
  if (selectedListSectionIds.size) clearListSectionSelection();
  if (selectedProjectSectionIds.size) clearProjectSectionSelection();
  if (selectedTodayGroupIds.size) { toast("Завдання виділяються окремо від груп"); return; }
  selectedTaskIds = new Set([id]);
  renderCurrentTasks();
}

function toggleTaskSelection(id) {
  if (selectedListSectionIds.size) clearListSectionSelection();
  if (selectedProjectSectionIds.size) clearProjectSectionSelection();
  if (selectedTodayGroupIds.size) { toast("Завдання виділяються окремо від груп"); return; }
  const next = new Set(selectedTaskIds);
  if (next.has(id)) next.delete(id); else next.add(id);
  selectedTaskIds = next;
  renderCurrentTasks();
}

function clearTaskSelection() {
  selectedListSectionIds.clear();
  selectedTaskIds = new Set();
  selectedTodayGroupIds = new Set();
  closeSelectedListDropdown();
  closeTodayGroupDialog();
  closeTodayGroupRenameDialog();
  renderCurrentTasks();
}

function closeTodayGroupRenameDialog() {
  if (els.todayGroupRenameBackdrop.hidden) return;
  els.todayGroupRenameBackdrop.hidden = true;
  els.todayGroupRenameError.hidden = true;
  if (selectedTodayGroupIds.size === 1) els.renameSelectedGroup.focus({ preventScroll: true });
}

function openTodayGroupRenameDialog() {
  const group = todayLayout?.groups.find(item => selectedTodayGroupIds.has(item.id));
  if (!group) return;
  els.todayGroupRenameInput.value = group.title || TODAY_GROUP_NAMES.get(group.color);
  els.todayGroupRenameError.hidden = true;
  els.todayGroupRenameBackdrop.hidden = false;
  els.todayGroupRenameInput.focus();
  els.todayGroupRenameInput.select();
}

async function saveTodayGroupName(event) {
  const diagnosticOp = diagnostics.start("group.rename");
  event.preventDefault();
  const title = els.todayGroupRenameInput.value.trim();
  if (!title) {
    els.todayGroupRenameError.textContent = "Введіть назву групи";
    els.todayGroupRenameError.hidden = false;
    els.todayGroupRenameInput.focus();
    return;
  }
  const groupId = [...selectedTodayGroupIds][0];
  try {
    await diagnostics.bind(diagnosticOp, changeTodayLayout)((layout, visible, date) => setTodayGroupTitle(layout, visible, date, groupId, title));
    closeTodayGroupRenameDialog();
    renderCurrentTasks();
    toast("Групу перейменовано");
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    els.todayGroupRenameError.textContent = "Не вдалося зберегти назву групи";
    els.todayGroupRenameError.hidden = false;
  }
}

function closeTodayGroupDeleteDialog() {
  if (els.todayGroupDeleteBackdrop.hidden) return;
  els.todayGroupDeleteBackdrop.hidden = true;
  els.deleteSelectedGroup.focus({ preventScroll: true });
}

function openTodayGroupDeleteDialog() {
  if (!isDayList() || !selectedTodayGroupIds.size) return;
  const count = selectedTodayGroupIds.size;
  els.todayGroupDeleteTitle.textContent = count === 1 ? "Видалити групу?" : `Видалити групи (${count})?`;
  els.todayGroupDeleteKeepTasks.checked = true;
  els.todayGroupDeleteBackdrop.hidden = false;
  requestAnimationFrame(() => els.todayGroupDeleteDialog.focus());
}

async function deleteSelectedTodayGroups() {
  const diagnosticOp = diagnostics.start("group.delete");
  const keepTasks = els.todayGroupDeleteKeepTasks.checked;
  const ids = new Set(selectedTodayGroupIds);
  closeTodayGroupDeleteDialog();
  if (!ids.size) return;
  try {
    await syncTodayLayout();
    const date = activePlanDate();
    const before = todayLayout;
    const groups = before?.groups.filter(group => ids.has(group.id)) || [];
    if (groups.length !== ids.size) throw new Error("Групу не знайдено");
    const deletedIds = new Set(groups.flatMap(group => group.taskIds));
    const deletedTasks = keepTasks ? [] : tasks.filter(task => deletedIds.has(task.id));
    let next = before;
    const visible = visibleTodayLayoutTasks(date);
    for (const group of groups) next = ungroupTodayGroup(next, visible, date, group.id);
    if (!keepTasks && next) next = normalizeTodayGroups(next, visible.filter(task => !deletedIds.has(task.id)), date);
    if (!next) next = flattenDayPlan(before, date, keepTasks ? new Set() : deletedIds);
    const trashIds = await diagnostics.bind(diagnosticOp, settingsDb.changeTodayLayoutAndTasks)(before, next, date, deletedTasks.map(task => ({ id: task.id, remove: true })));
    todayLayout = next;
    if (!keepTasks) await refresh();
    selectedTodayGroupIds = new Set();
    renderCurrentTasks();
    toast(keepTasks ? "Групи видалено, завдання збережено" : "Групи та їхні завдання видалено", {
      duration: 3000,
      action: async () => {
        try {
          if (trashIds?.length) { await restoreTrashEntries(trashIds, { recreateGroups: true }); return; }
          await diagnostics.bind(diagnosticOp, settingsDb.changeTodayLayoutAndTasks)(next, before, date);
          todayLayout = before;
          renderCurrentTasks();
          toast("Видалення груп скасовано");
        } catch (_error) { diagnostics.error(diagnosticOp, _error); toast("Не вдалося скасувати видалення груп"); }
      }
    });
  } catch (_error) { diagnostics.error(diagnosticOp, _error); toast("Не вдалося видалити групи"); }
}

let pendingTodayGroupMerge = null;

function closeTodayGroupRecolorDialog() {
  if (els.todayGroupRecolorBackdrop.hidden) return;
  els.todayGroupRecolorBackdrop.hidden = true;
  els.recolorSelectedGroup.focus({ preventScroll: true });
}

function closeTodayGroupMergeDialog() {
  if (els.todayGroupMergeBackdrop.hidden) return;
  els.todayGroupMergeBackdrop.hidden = true;
  pendingTodayGroupMerge = null;
  els.recolorSelectedGroup.focus({ preventScroll: true });
}

function findTodayGroupByColor(color) {
  const groups = todayLayout?.groups || [];
  return groups.find(group => group.color === color)
    || groups.find(group => resolveAccentColorId(group.color, "tailwind") === color);
}

function todayGroupColorOption(color, name) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.color = color;
  const swatch = document.createElement("span");
  swatch.className = "today-group-swatch";
  swatch.style.backgroundColor = todayGroupColor(color);
  const existing = findTodayGroupByColor(color);
  const label = document.createElement("span");
  label.textContent = existing?.title || name;
  if (existing) {
    label.className = "today-group-existing-name";
    label.style.setProperty("--group-color", todayGroupColor(color, true));
  }
  button.append(swatch, label);
  return button;
}

function openTodayGroupRecolorDialog() {
  if (!isDayList() || selectedTodayGroupIds.size !== 1) return;
  const source = todayLayout?.groups.find(group => selectedTodayGroupIds.has(group.id));
  if (!source) return;
  els.todayGroupRecolorOptions.replaceChildren(...todayGroupPickerColors().map(([color, name]) => {
    const button = todayGroupColorOption(color, name);
    if (color === resolveAccentColorId(source.color, "tailwind")) button.disabled = true;
    return button;
  }));
  els.todayGroupRecolorBackdrop.hidden = false;
  els.todayGroupRecolorOptions.querySelector("button:not(:disabled)")?.focus();
}

function chooseTodayGroupColor(color) {
  const source = todayLayout?.groups.find(group => selectedTodayGroupIds.has(group.id));
  if (!source || source.color === color || !TODAY_GROUP_NAMES.has(color)) return;
  const target = findTodayGroupByColor(color);
  closeTodayGroupRecolorDialog();
  if (!target) { applyTodayGroupColor(source.id, color, source.id); return; }
  pendingTodayGroupMerge = { sourceId: source.id, targetId: target.id, color: target.color };
  els.todayGroupMergeOptions.replaceChildren(...[source, target].map(group => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.keepId = group.id;
    const swatch = document.createElement("span");
    swatch.className = "today-group-swatch today-group-merge-swatch";
    swatch.style.backgroundColor = todayGroupColor(group.color);
    button.append(swatch, group.title || TODAY_GROUP_NAMES.get(group.color));
    return button;
  }));
  els.todayGroupMergeBackdrop.hidden = false;
  els.todayGroupMergeOptions.querySelector("button")?.focus();
}

async function applyTodayGroupColor(sourceId, color, keepId) {
  const diagnosticOp = diagnostics.start("group.recolor_or_merge");
  try {
    await syncTodayLayout();
    const date = activePlanDate();
    const before = todayLayout;
    const merging = before.groups.some(group => group.color === color && group.id !== sourceId);
    const next = recolorTodayGroup(before, visibleTodayLayoutTasks(date), date, sourceId, color, keepId);
    await diagnostics.bind(diagnosticOp, settingsDb.changeTodayLayoutAndTasks)(before, next, date);
    todayLayout = next;
    selectedTodayGroupIds = new Set();
    renderCurrentTasks();
    toast(merging ? "Групи злито" : "Колір групи змінено", {
      duration: 3000,
      action: async () => {
        try {
          await diagnostics.bind(diagnosticOp, settingsDb.changeTodayLayoutAndTasks)(next, before, date);
          todayLayout = before;
          renderCurrentTasks();
          toast(merging ? "Злиття груп скасовано" : "Зміну кольору скасовано");
        } catch (_error) { diagnostics.error(diagnosticOp, _error); toast("Не вдалося скасувати зміну групи"); }
      }
    });
  } catch (_error) { diagnostics.error(diagnosticOp, _error); toast("Не вдалося змінити групу"); }
}

async function animateGroup(wrapper, collapsed) {
  const members = wrapper?.querySelector(".today-group-tasks");
  if (!members || members.hidden === collapsed) return;
  const heading = members.previousElementSibling;
  if (motionReduced.matches || !members.animate) {
    members.hidden = collapsed;
    return;
  }
  // Measure both states using the active theme, including its collapsed gap.
  const margin = () => getComputedStyle(heading).marginBottom;
  const from = margin();
  members.hidden = collapsed;
  const to = margin();
  members.hidden = false;
  const height = members.getBoundingClientRect().height;
  const options = motionOptions("expand");
  const open = { height: height + "px", opacity: 1 };
  const closed = { height: "0px", opacity: 0 };
  members.style.overflow = "hidden";
  const gap = heading.animate([{ marginBottom: from }, { marginBottom: to }], options);
  const resize = members.animate(collapsed ? [open, closed] : [closed, open], options);
  try {
    await waitForMotion(resize);
  } finally {
    members.hidden = collapsed;
    members.style.removeProperty("overflow");
    gap.cancel();
    resize.cancel();
  }
}

async function selectTodayGroup(id) {
  const diagnosticOp = diagnostics.start("group.toggle", { group: id });
  const group = todayLayout?.groups.find(item => item.id === id);
  if (!group || !isDayList()) return false;
  if (selectedTaskIds.size) { toast("Групи виділяються окремо від завдань"); return false; }
  if (!group.collapsed) {
    const wrapper = [...els.list.children].find(item => item.dataset.groupId === id);
    const date = activePlanDate();
    const toggle = wrapper?.querySelector(".today-group-toggle");
    if (!toggle || toggle.disabled) return false;
    toggle.disabled = true;
    await animateGroup(wrapper, true);
    if (!wrapper.isConnected || !isDayList() || date !== activePlanDate()) {
      if (wrapper.isConnected) renderCurrentTasks();
      return false;
    }
    try { await diagnostics.bind(diagnosticOp, changeTodayLayout)((layout, visible, date) => setTodayGroupCollapsed(layout, visible, date, id, true)); }
    catch (_error) { diagnostics.error(diagnosticOp, _error); renderCurrentTasks(); toast("Не вдалося згорнути групу"); return false; }
    if (!wrapper.isConnected || !isDayList() || date !== activePlanDate()) {
      if (wrapper.isConnected) renderCurrentTasks();
      return false;
    }
  }
  selectedTaskIds = new Set();
  const next = new Set(selectedTodayGroupIds);
  if (next.has(id)) next.delete(id); else next.add(id);
  selectedTodayGroupIds = next;
  renderCurrentTasks();
  return true;
}

async function reorderSelectedTodayGroup(beforeType, beforeId, groupId, method) {
  const diagnosticOp = diagnostics.start("group.reorder", { group: groupId, [beforeType === "group" ? "beforeGroup" : "beforeTask"]: beforeId, method });
  if (!groupId) return false;
  try {
    await diagnostics.bind(diagnosticOp, changeTodayLayout)((layout, visible, date) => moveTodayOuterItem(layout, visible, date, "group", groupId, beforeType, beforeId));
    renderCurrentTasks();
    return true;
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    renderCurrentTasks();
    toast("Не вдалося зберегти порядок групи");
    return false;
  }
}

function closeTodayGroupDialog() {
  if (els.todayGroupBackdrop.hidden) return;
  els.todayGroupBackdrop.hidden = true;
  els.groupSelected.focus({ preventScroll: true });
}

function openTodayGroupDialog() {
  if (!isDayList() || !selectedTaskIds.size) return;
  closeSelectedListDropdown();
  els.todayGroupOptions.replaceChildren(...todayGroupPickerColors().map(([color, name]) => todayGroupColorOption(color, name)));
  const clear = document.createElement("button");
  clear.type = "button";
  clear.dataset.color = "none";
  clear.textContent = "Без групи";
  els.todayGroupOptions.append(clear);
  els.todayGroupBackdrop.hidden = false;
  els.todayGroupOptions.querySelector("button")?.focus();
}

async function applyTodayGroupSelection(color) {
  const diagnosticOp = diagnostics.start("group.assign");
  if (!isDayList() || !selectedTaskIds.size) return;
  const selected = new Set(visibleTasks().filter(task => !isTaskCompleted(task) && selectedTaskIds.has(task.id)).map(task => task.id));
  closeTodayGroupDialog();
  if (!selected.size) return;
  try {
    await syncTodayLayout();
    const membership = new Map(todayLayout?.groups.flatMap(group => group.taskIds.map(id => [id, group.id])) || []);
    const target = findTodayGroupByColor(color);
    if (color === "none" && ![...selected].some(id => membership.has(id))) return;
    if (target && [...selected].every(id => membership.get(id) === target.id)) return;
    await diagnostics.bind(diagnosticOp, changeTodayLayout)((layout, visible, date) => {
      let next = layout;
      if (color === "none" || !target) {
        for (const group of layout?.groups || []) {
          const ids = group.taskIds.filter(id => selected.has(id));
          if (ids.length) next = removeTodayGroupTasks(next, visible, date, group.id, ids);
        }
      }
      if (color === "none") return next;
      if (target) return assignTodayGroupTasks(next, visible, date, target.id, selected);
      return createTodayGroup(next, visible, date, color, selected, crypto.randomUUID());
    });
    selectedTaskIds = new Set();
    renderCurrentTasks();
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    toast("Не вдалося змінити групу");
    renderCurrentTasks();
  }
}

els.selectionClose.addEventListener("click", clearTaskSelection);
els.addSelectedToday.addEventListener("click", () => toggleSelectedTasksToday(els.addSelectedToday, visibleTasks()));
els.selectAllTasks.addEventListener("click", () => {
  closeTaskSelectionMore({ returnFocus: true });
  toggleAllVisibleTasks();
});
els.groupSelected.addEventListener("click", openTodayGroupDialog);
els.renameSelectedGroup.addEventListener("click", openTodayGroupRenameDialog);
els.deleteSelectedGroup.addEventListener("click", openTodayGroupDeleteDialog);
els.recolorSelectedGroup.addEventListener("click", openTodayGroupRecolorDialog);
els.todayGroupRecolorCancel.addEventListener("click", closeTodayGroupRecolorDialog);
els.todayGroupRecolorBackdrop.addEventListener("click", event => { if (event.target === els.todayGroupRecolorBackdrop) closeTodayGroupRecolorDialog(); });
els.todayGroupRecolorDialog.addEventListener("keydown", event => { if (event.key === "Escape") { event.preventDefault(); closeTodayGroupRecolorDialog(); } });
els.todayGroupRecolorOptions.addEventListener("click", event => {
  const option = event.target.closest("button[data-color]");
  if (option && !option.disabled) chooseTodayGroupColor(option.dataset.color);
});
els.todayGroupMergeCancel.addEventListener("click", closeTodayGroupMergeDialog);
els.todayGroupMergeBackdrop.addEventListener("click", event => { if (event.target === els.todayGroupMergeBackdrop) closeTodayGroupMergeDialog(); });
els.todayGroupMergeDialog.addEventListener("keydown", event => { if (event.key === "Escape") { event.preventDefault(); closeTodayGroupMergeDialog(); } });
els.todayGroupMergeOptions.addEventListener("click", event => {
  const option = event.target.closest("button[data-keep-id]");
  if (!option || !pendingTodayGroupMerge) return;
  const { sourceId, color } = pendingTodayGroupMerge;
  const keepId = option.dataset.keepId;
  closeTodayGroupMergeDialog();
  applyTodayGroupColor(sourceId, color, keepId);
});
els.todayGroupDeleteNo.addEventListener("click", closeTodayGroupDeleteDialog);
els.todayGroupDeleteYes.addEventListener("click", deleteSelectedTodayGroups);
els.todayGroupDeleteBackdrop.addEventListener("click", event => { if (event.target === els.todayGroupDeleteBackdrop) closeTodayGroupDeleteDialog(); });
els.todayGroupDeleteDialog.addEventListener("keydown", event => { if (event.key === "Escape") { event.preventDefault(); closeTodayGroupDeleteDialog(); } });
els.todayGroupRenameForm.addEventListener("submit", saveTodayGroupName);
els.todayGroupRenameCancel.addEventListener("click", closeTodayGroupRenameDialog);
els.todayGroupRenameBackdrop.addEventListener("click", event => { if (event.target === els.todayGroupRenameBackdrop) closeTodayGroupRenameDialog(); });
els.todayGroupRenameDialog.addEventListener("keydown", event => { if (event.key === "Escape") { event.preventDefault(); closeTodayGroupRenameDialog(); } });
els.todayGroupCancel.addEventListener("click", closeTodayGroupDialog);
els.todayGroupBackdrop.addEventListener("click", event => { if (event.target === els.todayGroupBackdrop) closeTodayGroupDialog(); });
els.todayGroupDialog.addEventListener("keydown", event => { if (event.key === "Escape") { event.preventDefault(); closeTodayGroupDialog(); } });
els.todayGroupOptions.addEventListener("click", event => {
  const option = event.target.closest("button[data-color]");
  if (option) applyTodayGroupSelection(option.dataset.color);
});
els.dateSelected.addEventListener("click", openSelectedTaskDatePicker);
els.listSelected.addEventListener("click", () => els.selectedListOptions.hidden ? openSelectedListDropdown() : closeSelectedListDropdown());
els.selectedListOptions.addEventListener("click", event => {
  if (handleDropdownListCreation(event, els.selectedListOptions)) return;
  handleSelectedListMove(event, els.selectedListOptions, () => closeSelectedListDropdown({ returnFocus: true }));
});
els.selectedListOptions.addEventListener("keydown", event => {
  if (handleDropdownListCreationKeydown(event, els.selectedListOptions)) return;
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    closeSelectedListDropdown({ returnFocus: true });
  }
});
els.deleteSelected.addEventListener("click", deleteSelectedTasks);
