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
}, () => quickTaskBaseDate, () => quickTaskBaseTime);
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

