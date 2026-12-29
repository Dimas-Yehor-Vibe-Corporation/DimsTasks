const descriptionEditOverlay = document.querySelector("#description-edit-overlay");
const descriptionSaveConfirm = document.querySelector("#description-save-confirm");
let descriptionEditSnapshot = null;
let descriptionEditSession = 0;
function syncDescriptionViewport() {
  if (!els.editor.classList.contains("description-edit-mode")) return;
  const viewport = window.visualViewport;
  els.editor.style.setProperty("--description-viewport-top", `${viewport?.offsetTop || 0}px`);
  els.editor.style.setProperty("--description-viewport-height", `${viewport?.height || window.innerHeight}px`);
}
window.visualViewport?.addEventListener("resize", () => {
  syncDescriptionViewport();
  recordTaskTitleState("viewport_resize");
});
window.visualViewport?.addEventListener("scroll", syncDescriptionViewport);
window.addEventListener("resize", syncDescriptionViewport);
function closeDescriptionEdit({ discard = false } = {}) {
  const restoreTitleSize = discard && descriptionEditSnapshot !== null;
  const editorSession = taskEditorSession;
  const descriptionSession = descriptionEditSession;
  if (restoreTitleSize) {
    els.input.value = descriptionEditSnapshot.title;
    els.description.value = descriptionEditSnapshot.description;
    taskTitleBaseDate = descriptionEditSnapshot.baseDate;
    taskTitleBaseTime = descriptionEditSnapshot.baseTime;
    taskTitleRecognition.reset({ ignored: descriptionEditSnapshot.recognition.ignored });
    updateDesktopSaveState();
  }
  descriptionEditSnapshot = null;
  descriptionSaveConfirm.hidden = true;
  descriptionEditOverlay.hidden = true;
  els.editor.classList.remove("description-edit-mode");
  els.editor.style.removeProperty("--description-viewport-top");
  els.editor.style.removeProperty("--description-viewport-height");
  els.editor.querySelector(".description-edit-snapshot")?.remove();
  resizeDescription();
  els.form.removeAttribute("role");
  els.form.removeAttribute("aria-modal");
  els.form.removeAttribute("aria-label");
  els.description.removeAttribute("contenteditable");
  els.description.setAttribute("role", "region");
  els.description.removeAttribute("aria-multiline");
  taskDescriptionEdit.focus({ preventScroll: true });
  requestAnimationFrame(() => {
    if (restoreTitleSize && editorSession === taskEditorSession && descriptionSession === descriptionEditSession &&
        !els.editor.hidden && !els.editor.classList.contains("is-closing")) {
      resizeTaskTitle();
    }
    recordTaskTitleState("description_close");
  });
}
async function saveDescriptionEdit() {
  const diagnosticOp = diagnostics.start("task.edit_description");
  if (!els.input.value.trim()) { els.input.focus(); toast("Введіть назву завдання"); return; }
  if (!els.editor.dataset.taskId) {
    closeDescriptionEdit();
    await saveAndLeaveTaskEditor();
    return;
  }
  try {
    if (!await saveOpenTask()) return;
    closeDescriptionEdit();
    toast("Зміни збережено");
  } catch (_error) { diagnostics.error(diagnosticOp, _error); toast("Не вдалося зберегти завдання"); }
}
function openDescriptionEdit() {
  if (els.editor.hidden || els.editor.classList.contains("description-edit-mode")) return;
  descriptionEditSession++;
  descriptionEditSnapshot = { title: els.input.value, description: els.description.value, recognition: taskTitleRecognition.snapshot(),
    baseDate: taskTitleBaseDate, baseTime: taskTitleBaseTime };
  const background = els.form.cloneNode(true);
  background.classList.add("description-edit-snapshot");
  background.removeAttribute("id");
  background.querySelector("#task-title").value = els.input.value;
  background.querySelectorAll("[id]").forEach(element => element.removeAttribute("id"));
  background.inert = true;
  background.setAttribute("aria-hidden", "true");
  descriptionEditOverlay.before(background);
  els.editor.classList.add("description-edit-mode");
  syncDescriptionViewport();
  els.form.setAttribute("role", "dialog");
  els.form.setAttribute("aria-modal", "true");
  els.form.setAttribute("aria-label", "Редагувати опис завдання");
  descriptionEditOverlay.hidden = false;
  taskDescriptionPanel.inert = false;
  els.description.hidden = false;
  els.description.contentEditable = "true";
  els.description.setAttribute("role", "textbox");
  els.description.setAttribute("aria-multiline", "true");
  els.description.focus({ preventScroll: true });
  requestAnimationFrame(() => {
    resizeTaskTitle();
    recordTaskTitleState("description_open");
  });
}
taskDescriptionEdit.addEventListener("click", openDescriptionEdit);
taskDescriptionField.addEventListener("click", event => {
  if (taskDescriptionToggle.disabled || els.editor.classList.contains("description-edit-mode")) return;
  const control = event.target.closest("a, button, input, label, [role=checkbox]");
  if (control && control !== taskDescriptionToggle) return;
  const expanded = taskDescriptionToggle.getAttribute("aria-expanded") === "true";
  taskDescriptionToggle.setAttribute("aria-expanded", String(!expanded));
  resizeDescription();
});
function requestCloseDescriptionEdit() {
  if (!descriptionEditSnapshot) return;
  if (els.input.value === descriptionEditSnapshot.title && els.description.value === descriptionEditSnapshot.description) {
    closeDescriptionEdit({ discard: true });
    return;
  }
  descriptionSaveConfirm.hidden = false;
  document.querySelector("#description-save-no").focus();
}
document.querySelector("#description-edit-back").addEventListener("click", requestCloseDescriptionEdit);
document.querySelector("#description-edit-save").addEventListener("click", saveDescriptionEdit);
descriptionEditOverlay.addEventListener("click", requestCloseDescriptionEdit);
document.querySelector("#description-save-no").addEventListener("click", () => closeDescriptionEdit({ discard: true }));
document.querySelector("#description-save-yes").addEventListener("click", saveDescriptionEdit);
descriptionSaveConfirm.addEventListener("click", event => { if (event.target === descriptionSaveConfirm) descriptionSaveConfirm.hidden = true; });
els.editor.addEventListener("keydown", event => {
  if (event.key !== "Escape" || !els.editor.classList.contains("description-edit-mode")) return;
  event.preventDefault();
  if (descriptionSaveConfirm.hidden) requestCloseDescriptionEdit();
  else descriptionSaveConfirm.hidden = true;
});
els.desktopSaveTask.addEventListener("click", () => saveAndLeaveTaskEditor({ allowEmptyNew: true, returnToSearch: true }));
els.taskProjectSectionSelect.addEventListener("change", updateDesktopSaveState);
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && !els.listSelectionDeleteBackdrop.hidden) {
    event.preventDefault();
    closeSelectedListsDeleteDialog();
    return;
  }
  if (event.key === "Escape" && !els.listEditor.hidden) {
    event.preventDefault();
    if (!els.listDeleteConfirm.hidden) {
      els.listDeleteConfirm.hidden = true;
      els.listDeleteOpen.hidden = false;
      els.listDeleteOpen.focus();
      return;
    }
    closeListEditor();
    return;
  }
  if (event.key === "Escape" && !trashScreen.hidden) {
    if (!trashConfirmDialog.open && !trashRetentionDialog.open) { event.preventDefault(); trashBack(); }
    return;
  }
  if (event.key === "Escape" && !els.settingsScreen.hidden) {
    if (!els.completedTasksScreen.hidden) {
      event.preventDefault();
      if (completedDetailId) { completedDetailId = null; renderCompletedTasks(); }
      else closeCompletedTasks();
      return;
    }
    event.preventDefault();
    closeSettings();
    return;
  }
  if (event.key === "Escape" && !els.mainMenu.hidden) {
    event.preventDefault();
    if (selectedListIds.size) {
      clearListSelection();
      return;
    }
    closeMainMenu();
    return;
  }
  if (event.key !== "Escape" || !selectedTaskIds.size || !matchMedia("(min-width: 760px)").matches) return;
  if (!els.editor.hidden || !els.datePickerBackdrop.hidden) return;
  event.preventDefault();
  clearTaskSelection();
});
els.datePickerOpen.addEventListener("click", () => { editingSelectedTaskDates = false; editingProjectDate = false; openDatePicker(); });
els.datePickerClose.addEventListener("click", () => {
  if (matchMedia("(max-width: 759px)").matches) {
    savePendingDateSelection();
    return;
  }
  editingSelectedTaskDates = false;
  editingProjectDate = false;
  closeDatePicker();
});
els.datePickerBackdrop.addEventListener("click", event => { if (event.target === els.datePickerBackdrop) { editingSelectedTaskDates = false; editingProjectDate = false; closeDatePicker(); } });
els.datePicker.addEventListener("keydown", async event => {
  if (event.key === "Escape") { event.preventDefault(); editingSelectedTaskDates = false; editingProjectDate = false; closeDatePicker(); }
  if (event.key === "Enter" && matchMedia("(min-width: 760px)").matches) {
    event.preventDefault();
    const taskEditorWasOpen = !els.editor.hidden;
    const dateSaved = await savePendingDateSelection();
    if (dateSaved && taskEditorWasOpen) await saveAndLeaveTaskEditor();
  }
});
document.addEventListener("keydown", async event => {
  if (event.key !== "Enter" || els.datePickerBackdrop.hidden || !matchMedia("(min-width: 760px)").matches) return;
  if (!els.timeDialogBackdrop.hidden || event.target.closest("#time-dialog")) return;
  event.preventDefault();
  event.stopPropagation();
  await savePendingDateSelection();
}, true);
document.querySelectorAll("[data-date-shortcut]").forEach(button => button.addEventListener("click", () => {
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  const value = button.dataset.dateShortcut === "today" ? localDateValue()
    : button.dataset.dateShortcut === "tomorrow" ? localDateValue(tomorrow) : "";
  if (value) showCalendarDate(value);
  setPendingDate(value);
}));
els.calendarGrid.addEventListener("click", event => {
  const button = event.target.closest("[data-date]");
  if (button) setPendingDate(button.dataset.date);
});
els.calendarPrevious.addEventListener("click", () => shiftCalendarRange(-1));
els.calendarNext.addEventListener("click", () => shiftCalendarRange(1));
enableCalendarSwipe();
enableDatePickerLongPress(els.calendarGrid, "button[data-date]", button => {
  setPendingDate(button.dataset.date);
  openTimeDialog();
});
async function savePendingDateSelection() {
  if (datePickerReturnFocus === quickTaskDate && quickTaskTarget) {
    quickTaskBaseDate = pendingDateValue || "";
    quickTaskBaseTime = pendingDateValue ? pendingTimeValue : "";
    quickTaskManualDate = true;
    quickTaskRecognition.override();
    closeDatePicker();
    return true;
  }
  if (editingProjectDate) {
    editingProjectDate = false;
    document.querySelector("#project-date-countdown").dataset.committed = "true";
    projectEls.dueDate.value = pendingDateValue || "";
    projectEls.dueTime.value = pendingDateValue ? pendingTimeValue : "";
    projectEls.dateLabel.textContent = readableDueDate(pendingDateValue, pendingTimeValue);
    applyDateTone(projectEls.datePickerOpen, pendingDateValue, pendingTimeValue);
    renderProjectCountdown();
    markProjectDirty();
    closeDatePicker();
    return true;
  }
  if (editingSelectedTaskDates) {
    editingSelectedTaskDates = false;
    closeDatePicker();
    await updateSelectedTaskDates(pendingDateValue, pendingTimeValue);
    return true;
  }
  taskTitleBaseDate = pendingDateValue || "";
  taskTitleBaseTime = pendingDateValue ? pendingTimeValue : "";
  els.editor.dataset.dateChosen = "true";
  taskTitleRecognition.override();
  if (!pendingDateValue) stopEditorRecurrence();
  els.dateLabel.textContent = readableDueDate(pendingDateValue, pendingTimeValue);
  applyDateTone(els.datePickerOpen, pendingDateValue, pendingTimeValue);
  updateDesktopSaveState();
  closeDatePicker();
  return true;
}
els.datePickerSave.addEventListener("click", savePendingDateSelection);
els.timePickerOpen.addEventListener("click", openTimeDialog);
els.timePickerOpen.addEventListener("contextmenu", event => event.preventDefault());
els.timeDialog.addEventListener("contextmenu", event => {
  if (!event.target.closest("input")) event.preventDefault();
});
els.timePickerClear.addEventListener("click", () => {
  pendingTimeValue = "";
  setPendingDate(pendingDateValue);
  els.timePickerOpen.focus();
});
els.timeDialogClose.addEventListener("click", closeTimeDialog);
els.timeDialogCancel.addEventListener("click", closeTimeDialog);
els.timeDialogSave.addEventListener("click", saveTimeDialog);
els.timeDialogBackdrop.addEventListener("click", event => { if (event.target === els.timeDialogBackdrop) closeTimeDialog(); });
els.timeDialog.addEventListener("keydown", event => {
  if (event.key === "Escape") { event.preventDefault(); closeTimeDialog(); }
  if (event.key === "Enter") { event.preventDefault(); saveTimeDialog(); }
});
function activateTimeInput(input, phase) {
  timePickerPhase = phase;
  renderTimeDial({ preserveDisplay: true });
  input.select();
}
els.timeDisplayHour.addEventListener("click", () => activateTimeInput(els.timeDisplayHour, "hour"));
els.timeDisplayMinute.addEventListener("click", () => activateTimeInput(els.timeDisplayMinute, "minute"));
els.timeDisplayHour.addEventListener("input", () => updateDraftTimeInput(els.timeDisplayHour, "hour"));
els.timeDisplayMinute.addEventListener("input", () => updateDraftTimeInput(els.timeDisplayMinute, "minute"));
els.timeDisplayHour.addEventListener("blur", normalizeDraftTimeInputs);
els.timeDisplayMinute.addEventListener("blur", normalizeDraftTimeInputs);
els.timeDialOptions.addEventListener("mousedown", event => {
  if (event.target.closest("[data-time-value]")) event.preventDefault();
});
els.timeDialOptions.addEventListener("click", event => {
  const option = event.target.closest("[data-time-value]");
  if (!option) return;
  const value = Number(option.dataset.timeValue);
  if (timePickerPhase === "hour") {
    draftTimeHour = value;
    timePickerPhase = "minute";
  } else {
    draftTimeMinute = value;
  }
  renderTimeDial();
});
els.input.addEventListener("focus", () => requestAnimationFrame(() => recordTaskTitleState("focus")));
els.input.addEventListener("input", () => {
  resizeTaskTitle();
  updateDesktopSaveState();
  recordTaskTitleState("input");
});
els.description.addEventListener("input", () => { resizeDescription(); updateDesktopSaveState(); });
els.taskListTrigger.addEventListener("click", () => {
  if (els.taskListOptions.hidden) { renderTaskListOptions(lists); openTaskListDropdown(); }
  else closeTaskListDropdown();
});
els.taskListLink.addEventListener("click", async () => {
  const listId = els.taskListSelect.value;
  if (!lists.some(list => list.id === listId)) return;
  if (!els.input.value.trim()) { toast("Введіть назву завдання"); els.input.focus(); return; }
  try {
    const saved = els.editor.dataset.taskId ? await saveOpenTask() : await addTask();
    if (!saved) return;
  } catch (_error) { toast("Не вдалося зберегти завдання"); return; }
  els.editor.dataset.taskId = "";
  hideTaskEditor();
  openList(listId);
});
els.taskListOptions.addEventListener("click", async event => {
  if (handleDropdownListCreation(event, els.taskListOptions)) return;
  const option = event.target.closest("[data-list-id]");
  if (!option) return;
  closeTaskListDropdown({ returnFocus: true });
  if (els.editor.dataset.taskId) await moveOpenTaskImmediatelyToList(option.dataset.listId);
  else {
    setTaskEditorListUI(option.dataset.listId);
    overrideEditorPlacement();
    updateDesktopSaveState();
  }
  if (!els.taskSectionRow.hidden) openTaskSectionDropdown();
});
els.taskSectionTrigger.addEventListener("click", () => els.taskSectionOptions.hidden ? openTaskSectionDropdown() : closeTaskSectionDropdown());
els.taskSectionOptions.addEventListener("click", async event => {
  const option = event.target.closest("[data-section-id]");
  if (!option) return;
  const sectionId = option.dataset.sectionId || null;
  const listId = els.taskListSelect.value;
  if (sectionId && !sections.some(section => section.id === sectionId && section.listId === listId)) return;
  if (els.editor.dataset.taskId) {
    const task = tasks.find(item => item.id === els.editor.dataset.taskId);
    if (!task) return;
    if (task.listId !== listId || task.sectionId !== sectionId) {
      const diagnosticOp = diagnostics.start("task.move_section", { task: task.id, list: listId, section: sectionId });
      const updatedAt = new Date().toISOString();
      const moved = { ...task, listId, sectionId, position: 0, updatedAt };
      try {
        await diagnostics.bind(diagnosticOp, taskDb.moveToFront)([moved], [task]);
        if (task.listId !== listId) await rememberProjectLists([moved], listId, diagnosticOp);
        tasks = (await taskDb.all()).sort(compareTasks);
        renderCurrentTasks();
      } catch (_error) { diagnostics.error(diagnosticOp, _error); toast(_error instanceof DOMException ? "Не вдалося змінити секцію" : _error.message); return; }
    }
  }
  setTaskEditorSectionUI(listId, sectionId);
  overrideEditorPlacement();
  closeTaskSectionDropdown({ returnFocus: true });
  updateDesktopSaveState();
});
els.taskSectionOptions.addEventListener("keydown", event => {
  if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeTaskSectionDropdown({ returnFocus: true }); }
});
els.taskListOptions.addEventListener("keydown", event => {
  if (handleDropdownListCreationKeydown(event, els.taskListOptions)) return;
  if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeTaskListDropdown({ returnFocus: true }); }
});
document.addEventListener("pointerdown", event => {
  if (!els.taskListOptions.hidden && !event.target.closest(".list-dropdown")) closeTaskListDropdown();
  if (!els.taskSectionOptions.hidden && !event.target.closest("#task-section-row")) closeTaskSectionDropdown();
  if (!els.taskProjectOptions.hidden && !event.target.closest("#task-project-row")) closeTaskProjectDropdown();
  if (!els.selectedListOptions.hidden && !event.target.closest(".bulk-list-dropdown")) closeSelectedListDropdown();
});
els.form.addEventListener("keydown", event => {
  if (event.isComposing) return;
  const editingDescription = els.editor.classList.contains("description-edit-mode");
  if (event.key === "Escape" && !editingDescription) { event.preventDefault(); saveAndLeaveTaskEditor({ allowEmptyNew: true, returnToSearch: true }); return; }
  if (event.key === "Enter" && !event.shiftKey && event.target.matches("#task-title")) {
    event.preventDefault();
    if (editingDescription) saveDescriptionEdit();
    else saveAndLeaveTaskEditor();
  }
});
els.form.addEventListener("submit", event => { event.preventDefault(); saveAndLeaveTaskEditor(); });
els.list.addEventListener("click", async event => {
  const addToSection = event.target.closest(".list-section-add");
  if (addToSection && els.list.contains(addToSection)) {
    const sectionId = addToSection.closest(".list-section")?.dataset.sectionId;
    if (sectionId) openQuickTask({ kind: "list-section", listId: activeListId, sectionId });
    return;
  }
  const button = event.target.closest(".list-section-toggle");
  if (!button) return;
  const section = sections.find(item => item.id === button.closest(".list-section")?.dataset.sectionId);
  if (!section || section.listId !== activeListId) return;
  const row = button.closest(".list-section");
  if (row.dataset.longPressed || row.dataset.dragged) { delete row.dataset.longPressed; delete row.dataset.dragged; return; }
  if (selectedListSectionIds.size) {
    if (selectedListSectionIds.has(section.id)) selectedListSectionIds.delete(section.id); else selectedListSectionIds.add(section.id);
    syncListSectionSelection();
    return;
  }
  button.disabled = true;
  const updated = { ...section, collapsed: section.collapsed !== true, updatedAt: new Date().toISOString() };
  try {
    await sectionDb.editMany([updated], [section]);
    sections = sections.map(item => item.id === section.id ? updated : item);
    renderCurrentTasks();
  } catch (_error) { button.disabled = false; toast("Не вдалося змінити стан секції"); }
});
els.list.addEventListener("click", async event => {
  const addToGroup = event.target.closest(".today-group-add");
  if (addToGroup && els.list.contains(addToGroup)) {
    const id = addToGroup.closest(".today-group")?.dataset.groupId;
    if (!todayLayout?.groups.some(group => group.id === id)) return;
    openQuickTask({ kind: "group", id });
    return;
  }
  const groupToggle = event.target.closest(".today-group-toggle");
  if (groupToggle && els.list.contains(groupToggle)) {
    const wrapper = groupToggle.closest(".today-group");
    const groupId = wrapper?.dataset.groupId;
    if (els.list.dataset.suppressGroupClick === groupId) { delete els.list.dataset.suppressGroupClick; return; }
    if (selectedTaskIds.size) { toast("Групи виділяються окремо від завдань"); return; }
    if (selectedTodayGroupIds.size) { await selectTodayGroup(groupId); return; }
    const group = todayLayout?.groups.find(item => item.id === groupId);
    if (!group || groupToggle.disabled) return;
    groupToggle.disabled = true;
    try {
      const collapsed = !group.collapsed;
      const dateBeforeToggle = activePlanDate();
      await changeTodayLayout((layout, visible, date) =>
        setTodayGroupCollapsed(layout, visible, date, groupId, collapsed));
      if (!wrapper.isConnected || dateBeforeToggle !== activePlanDate()) return;
      syncListCollapseAll();
      await animateGroup(wrapper, collapsed);
      groupToggle.setAttribute("aria-expanded", String(!collapsed));
      groupToggle.setAttribute("aria-label", `${collapsed ? "Розгорнути" : "Згорнути"} групу «${group.title || TODAY_GROUP_NAMES.get(group.color)}»`);
    } catch (_error) {
      toast("Не вдалося зберегти стан групи");
    } finally {
      groupToggle.disabled = false;
    }
    return;
  }
  const row = event.target.closest(".swipe-row");
  if (!row || !els.list.contains(row)) return;
  if (row?.dataset.swiped) { delete row.dataset.swiped; return; }
  if (row?.dataset.longPressed) { delete row.dataset.longPressed; return; }
  if (selectedTodayGroupIds.size) { toast("Завдання виділяються окремо від груп"); return; }
  if (selectedTaskIds.size && row) {
    toggleTaskSelection(row.dataset.id);
    return;
  }
  const toggle = event.target.closest(".toggle");
  if (toggle && row) {
    const task = tasks.find(item => item.id === row.dataset.id);
    await completeTask(task, {}, toggle);
    return;
  }
  const card = event.target.closest(".task-card");
  if (card && row) {
    const task = tasks.find(item => item.id === row.dataset.id);
    if (task) openTaskDetails(task);
  }
});

els.detailToggle.addEventListener("click", async () => {
  if (els.editor.classList.contains("description-edit-mode")) closeDescriptionEdit();
  const task = tasks.find(item => item.id === els.editor.dataset.taskId);
  if (!task) return;
  const changes = openTaskTextEdits();
  if (!changes) return;
  const session = taskEditorSession;
  await completeTask(task, changes, els.detailToggle);
  if (session !== taskEditorSession) return;
  els.editor.dataset.taskId = "";
  hideTaskEditor();
});

els.taskProjectLink.addEventListener("click", async () => {
  const projectId = els.taskProjectLink.dataset.projectId;
  if (!projectId) return;
  if (!els.input.value.trim()) {
    toast("Введіть назву завдання");
    els.input.focus();
    return;
  }
  try {
    if (!await saveOpenTask()) {
      toast("Не вдалося зберегти завдання");
      return;
    }
  } catch (_error) {
    toast("Не вдалося зберегти завдання");
    return;
  }
  els.editor.dataset.taskId = "";
  hideTaskEditor();
  openProject(projectId);
});

