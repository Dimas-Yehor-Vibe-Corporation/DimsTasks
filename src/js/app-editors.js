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
let quickTaskTarget = null;
let quickTaskBaseDate = "";
let quickTaskBaseTime = "";
let quickTaskManualDate = false;
const quickTaskDate = document.querySelector("#quick-task-date");
const quickTaskDateError = document.querySelector("#quick-task-date-error");
const quickTaskRecognition = createTitleDateField(els.quickTaskTitle, document.querySelector("#quick-task-title-mirror"), document.querySelector("#quick-task-date-dismiss"), (date, time, destination) => {
  const preview = document.querySelector("#quick-keyword-place");
  preview.hidden = !destination;
  preview.textContent = destination ? keywordLabel(destination) : "";
  const value = date || quickTaskBaseDate;
  quickTaskDate.dataset.date = value;
  quickTaskDate.dataset.time = value ? time || quickTaskBaseTime : "";
  quickTaskDate.textContent = value ? fullDateFormatter.format(dateFromValue(value)) + (quickTaskDate.dataset.time ? ` · ${quickTaskDate.dataset.time}` : "") : "Без дати";
  quickTaskDateError.hidden = true;
}, () => quickTaskBaseDate);
quickTaskDate.addEventListener("click", () => {
  editingProjectDate = editingSelectedTaskDates = false;
  openDatePicker(quickTaskDate.dataset.date, quickTaskDate.dataset.time);
  datePickerReturnFocus = quickTaskDate;
  if (quickTaskDate.dataset.date) showCalendarDate(quickTaskDate.dataset.date);
});
function quickTaskDrafts() {
  const drafts = quickTaskRecognition.prepare();
  if (drafts.some(draft => draft.empty)) {
    quickTaskDateError.hidden = false;
    els.quickTaskTitle.focus();
    return null;
  }
  return drafts.filter(draft => draft.title);
}
function submitQuickTask(closeAfterSave = false) {
  const drafts = quickTaskDrafts();
  if (!drafts) return;
  return createFromTaskTitle(els.quickTaskTitle, titles => saveQuickTasks(titles, { closeAfterSave, drafts }), drafts.map(draft => draft.title));
}
function syncQuickTaskViewport() {
  if (els.quickTaskBackdrop.hidden) return;
  const viewport = window.visualViewport;
  els.quickTaskBackdrop.style.setProperty("--quick-task-viewport-top", `${viewport?.offsetTop || 0}px`);
  els.quickTaskBackdrop.style.setProperty("--quick-task-viewport-height", `${viewport?.height || window.innerHeight}px`);
}
function syncKeyboardDialogs() {
  const viewport = window.visualViewport;
  for (const backdrop of [quickChecklist.backdrop, taskMerge.backdrop]) {
    if (backdrop.hidden) continue;
    backdrop.style.setProperty("--keyboard-dialog-top", `${viewport?.offsetTop || 0}px`);
    backdrop.style.setProperty("--keyboard-dialog-height", `${viewport?.height || window.innerHeight}px`);
  }
}
window.visualViewport?.addEventListener("resize", syncKeyboardDialogs);
window.visualViewport?.addEventListener("scroll", syncKeyboardDialogs);
window.addEventListener("resize", syncKeyboardDialogs);
window.visualViewport?.addEventListener("resize", syncQuickTaskViewport);
window.visualViewport?.addEventListener("scroll", syncQuickTaskViewport);
window.addEventListener("resize", syncQuickTaskViewport);
function openQuickTask(target, title = "") {
  quickTaskTarget = target;
  els.quickTaskDetails.hidden = target.kind !== "inbox";
  els.quickTaskForm.reset();
  els.quickTaskTitle.value = title;
  els.quickTaskTitle.rows = 1;
  const fromDayPlan = target.kind === "today" || target.kind === "group";
  quickTaskBaseDate = fromDayPlan ? (activeListId === TODAY_LIST_ID ? todayTaskDates(activePlanDate(), todayTaskCreationMode).dueDate || "" : activePlanDate()) : target.date || "";
  quickTaskBaseTime = "";
  quickTaskManualDate = false;
  els.quickTaskBackdrop.hidden = false;
  quickTaskRecognition.reset();
  syncQuickTaskViewport();
  els.quickTaskTitle.focus();
}
function closeQuickTask() {
  els.quickTaskBackdrop.hidden = true;
  quickTaskTarget = null;
  els.quickTaskForm.reset();
  quickTaskBaseDate = "";
  quickTaskBaseTime = "";
  quickTaskManualDate = false;
  quickTaskRecognition.reset();
}
els.quickTaskDetails.addEventListener("click", () => {
  if (taskCreationPending || quickTaskTarget?.kind !== "inbox") return;
  const transfer = quickTaskRecognition.snapshot();
  const title = els.quickTaskTitle.value;
  const baseDate = quickTaskBaseDate;
  const time = quickTaskBaseTime;
  const description = els.quickTaskDescription.value;
  closeQuickTask();
  openNewTaskEditor(INBOX_LIST_ID);
  els.input.value = title;
  els.description.value = description;
  els.date.value = baseDate;
  els.time.value = time;
  resetTaskTitleRecognition({ ignored: transfer.ignored });
  if (title.includes("\n")) els.input.dataset.multilinePaste = "true";
  updateDesktopSaveState();
});
function discardQuickTask() {
  diagnostics.capture("operation.cancelled", diagnostics.start("task.quick_create"));
  closeQuickTask();
}
function requestCloseQuickTask() {
  if (taskCreationPending) return;
  if (!els.quickTaskTitle.value.trim() && !els.quickTaskDescription.value.trim()) {
    discardQuickTask();
    return;
  }
  confirmEditorSave("Зберегти нове завдання?", () => {
    if (els.quickTaskForm.reportValidity()) {
      submitQuickTask(true);
    }
  }, discardQuickTask);
}
els.quickTaskCancel.addEventListener("click", requestCloseQuickTask);
els.quickTaskBackdrop.addEventListener("click", event => { if (event.target === els.quickTaskBackdrop) requestCloseQuickTask(); });
els.quickTaskForm.addEventListener("keydown", event => {
  if (event.isComposing) return;
  if (event.key === "Escape") { event.preventDefault(); requestCloseQuickTask(); }
  if (event.key === "Enter" && !event.isComposing && event.target === els.quickTaskTitle) {
    if (event.shiftKey) return;
    event.preventDefault();
    event.stopPropagation();
    const submit = els.quickTaskForm.querySelector('[type="submit"]');
    if (!submit.disabled) els.quickTaskForm.requestSubmit(submit);
  }
});
els.quickTaskForm.addEventListener("submit", event => {
  event.preventDefault();
  submitQuickTask();
});

async function saveQuickTasks(titles, { closeAfterSave = false, drafts = [] } = {}) {
  const diagnosticOp = diagnostics.start("task.quick_create");
  const target = quickTaskTarget;
  if (!target) return false;
  if (target.kind === "today" && (!ensureCurrentDay() || activeListId !== TODAY_LIST_ID)) {
    closeQuickTask();
    return;
  }
  if (target.kind === "group" && (!ensureCurrentDay() || !isDayList() || !todayLayout?.groups.some(group => group.id === target.id))) {
    closeQuickTask();
    toast("Група або дата змінилася. Спробуйте ще раз");
    return;
  }
  if (target.kind === "list-section" && (activeListId !== target.listId || !sections.some(section => section.id === target.sectionId && section.listId === target.listId))) {
    closeQuickTask(); toast("Секція змінилася. Спробуйте ще раз"); return;
  }
  if (target.kind === "project-section" && (activeProjectId !== target.projectId || !projects.some(project => project.id === target.projectId && (target.sectionId === null || project.projectSections?.some(section => section.id === target.sectionId))))) {
    closeQuickTask(); toast("Секція змінилася. Спробуйте ще раз"); return;
  }
  const submit = els.quickTaskForm.querySelector('[type="submit"]');
  submit.disabled = true;
  try {
    if (target.kind === "project-section") {
      await addProjectSteps(titles, { drafts, sectionId: target.sectionId, description: els.quickTaskDescription.value.trim(), dates: drafts.map(draft => draft.date || (quickTaskManualDate ? quickTaskBaseDate : null)), times: drafts.map(draft => draft.time || quickTaskBaseTime) });
    } else {
      const fromDayPlan = target.kind === "today" || target.kind === "group";
      const date = fromDayPlan ? activePlanDate() : target.date || null;
      const fields = { listId: fromDayPlan || target.kind === "upcoming" ? validTodayDefaultListId() : target.listId,
        sectionId: target.kind === "list-section" ? target.sectionId : null,
        description: els.quickTaskDescription.value.trim(),
        ...(fromDayPlan && activeListId === TODAY_LIST_ID ? todayTaskDates(date, todayTaskCreationMode) : { dueDate: date }),
        position: 0 };
      const grouped = target.kind === "group";
      await diagnostics.bind(diagnosticOp, taskDb.insertBlock)((records, previous, data) => {
        const block = createTaskBlock(titles, fields, records);
        for (const [index, task] of block.entries()) {
          applyKeywordDraft(task, drafts[index], data);
          const recognizedDate = drafts[index]?.date;
          if (recognizedDate || quickTaskManualDate) {
            task.dueDate = recognizedDate || quickTaskBaseDate || null;
            task.dueTime = task.dueDate ? drafts[index].time || quickTaskBaseTime || null : null;
          }
        }
        const [task] = block;
        diagnostics.capture("task.prepared", diagnosticOp, { task: task.id, list: task.listId, section: task.sectionId });
        let layout;
        if (grouped) {
          const visible = visibleTodayLayoutTasks(date, records.concat(block));
          const selected = block.filter(task => isTaskInDayPlan(task, date, localDateValue()));
          if (selected.length) layout = assignTodayGroupTasks(previous, visible, date, target.id, selected.map(task => task.id), true);
        } else if (fromDayPlan) {
          layout = updateDayPlanForTaskBlock(previous, date, records, block);
        }
        const shifted = prependTaskBlock(records, block);
        return { tasks: keepUpcomingTaskBlock(records, block, shifted), layout };
      }, fromDayPlan ? date : null);
    }
  } catch (error) {
    diagnostics.error(diagnosticOp, error);
    toast("Не вдалося додати завдання");
    return false;
  } finally { submit.disabled = false; }
  const continueInInbox = !closeAfterSave && target.kind === "inbox" && inboxContinuousAdd;
  if (quickTaskTarget === target && !continueInInbox) closeQuickTask();
  await refresh().catch(error => diagnostics.error(diagnosticOp, error));
  if (quickTaskTarget === target && continueInInbox) {
    if (activeListId === INBOX_LIST_ID && upcoming.screen.hidden) {
      openQuickTask(target);
      if (!motionReduced.matches) {
        els.quickTaskForm.animate({ opacity: [0.3, 1] }, motionOptions("dialog", "op-reveal"));
      }
    } else closeQuickTask();
  }
  if (target.kind === "project-section") renderOpenProject();
  if (target.kind === "upcoming") selectUpcomingDate(target.date, { animate: false });
  toast("Завдання додано");
  return true;
}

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

