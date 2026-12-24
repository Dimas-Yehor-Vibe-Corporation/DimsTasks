const taskSelectionMoreTrigger = document.querySelector("#task-selection-more-trigger");
const taskSelectionMoreMenu = document.querySelector("#task-selection-more-menu");
const removeSelectedListSection = document.querySelector("#remove-selected-list-section");
const removeSelectedListSectionDialog = document.querySelector("#remove-selected-list-section-dialog");
const removeListSectionCancel = removeSelectedListSectionDialog.querySelector(".editor-modal-close");
const removeListSectionConfirm = removeSelectedListSectionDialog.querySelector(".primary-action");
const removeListSectionError = removeSelectedListSectionDialog.querySelector(".form-error");
const toggleSelectedTodayMode = document.querySelector("#toggle-selected-today-mode");
const duplicateTaskDialog = document.querySelector("#duplicate-task-dialog");
const duplicateTaskList = document.querySelector("#duplicate-task-list");
const duplicateTaskSave = document.querySelector("#duplicate-task-save");
const duplicateTaskCancel = document.querySelector("#duplicate-task-cancel");
const duplicateTaskError = document.querySelector("#duplicate-task-error");
let duplicateTaskRequest = null;

function closeTaskSelectionMore({ returnFocus = false } = {}) {
  taskSelectionMoreMenu.hidden = true;
  taskSelectionMoreTrigger.setAttribute("aria-expanded", "false");
  if (returnFocus) taskSelectionMoreTrigger.focus({ preventScroll: true });
}

taskSelectionMoreTrigger.addEventListener("click", () => {
  if (!taskSelectionMoreMenu.hidden) { closeTaskSelectionMore(); return; }
  const regular = activeList()?.kind === "regular";
  els.selectAllTasks.hidden = regular;
  removeSelectedListSection.hidden = !regular || !tasks.some(task =>
    task.listId === activeListId && task.sectionId && selectedTaskIds.has(task.id));
  toggleSelectedTodayMode.hidden = activeListId !== TODAY_LIST_ID;
  syncFavoriteAction("selected-task", favoriteSelection("tasks", selectedTaskIds));
  openPositionedMenu(taskSelectionMoreMenu, taskSelectionMoreTrigger);
  taskSelectionMoreTrigger.setAttribute("aria-expanded", "true");
  taskSelectionMoreMenu.querySelector("button:not([hidden])").focus({ preventScroll: true });
});
toggleSelectedTodayMode.addEventListener("click", async () => {
  if (activeListId !== TODAY_LIST_ID || !ensureCurrentDay()) return;
  const selected = selectedTasksForToday(visibleTasks(), selectedTaskIds);
  if (!selected.length) return;
  const date = localDateValue();
  closeTaskSelectionMore({ returnFocus: true });
  const toggled = toggleTodayTaskDates(selected, date, new Date().toISOString());
  const reminders = await resolveReminderDeadlines(selected.filter((task, index) => task.dueDate && !toggled[index].dueDate));
  if (!reminders) return;
  const updated = toggled.map(task => reminders.has(task.id) ? { ...task, reminder: reminders.get(task.id) } : task);
  const diagnosticOp = diagnostics.start("task.bulk_today_mode", { count: updated.length });
  toggleSelectedTodayMode.disabled = true;
  try {
    await diagnostics.bind(diagnosticOp, taskDb.editMany)(updated, selected);
    await refresh({ animateTaskReflow: true });
    toast(updated[0].addedToTodayDate ? "Додано сонечко" : "Встановлено термін на сьогодні");
  } catch (error) {
    diagnostics.error(diagnosticOp, error);
    toast("Не вдалося перемкнути сонечко й термін");
  } finally {
    toggleSelectedTodayMode.disabled = false;
  }
});
removeSelectedListSection.addEventListener("click", () => {
  closeTaskSelectionMore({ returnFocus: true });
  removeListSectionError.hidden = true;
  removeSelectedListSectionDialog.dataset.listId = activeListId;
  removeSelectedListSectionDialog.showModal();
});
removeListSectionCancel.addEventListener("click", () => removeSelectedListSectionDialog.close());
removeSelectedListSectionDialog.addEventListener("cancel", event => {
  if (removeListSectionConfirm.disabled) event.preventDefault();
});
removeListSectionConfirm.addEventListener("click", async () => {
  const selected = new Set(selectedTaskIds);
  removeListSectionCancel.disabled = true;
  removeListSectionConfirm.disabled = true;
  removeListSectionError.hidden = true;
  const saved = await changeListSections(list => {
    const movedIds = orderedListSectionTasks(tasks, sections, list.id)
      .filter(task => task.sectionId && selected.has(task.id)).map(task => task.id);
    const moved = moveTaskBlockToSection(tasks, movedIds, list.id, null);
    return { tasks: moved.filter((task, index) => task !== tasks[index]) };
  }, removeSelectedListSectionDialog.dataset.listId);
  removeListSectionCancel.disabled = false;
  removeListSectionConfirm.disabled = false;
  if (!saved) {
    removeListSectionError.hidden = false;
    removeListSectionConfirm.focus();
    return;
  }
  selectedTaskIds.clear();
  removeSelectedListSectionDialog.close();
  renderCurrentTasks();
  els.listEditorOpen.focus({ preventScroll: true });
});
taskSelectionMoreMenu.parentElement.addEventListener("keydown", event => {
  if (event.key === "Escape" && !taskSelectionMoreMenu.hidden) {
    event.preventDefault();
    event.stopPropagation();
    closeTaskSelectionMore({ returnFocus: true });
  }
});
document.addEventListener("pointerdown", event => {
  if (!taskSelectionMoreMenu.hidden && !taskSelectionMoreMenu.parentElement.contains(event.target)) closeTaskSelectionMore();
});

function selectedTasksInDisplayOrder(container) {
  const tasksById = new Map(tasks.filter(task => selectedTaskIds.has(task.id)).map(task => [task.id, task]));
  return Array.from(container.querySelectorAll(".swipe-row[data-id]"), row => tasksById.get(row.dataset.id))
    .filter(Boolean);
}

async function copyTasksAsText(selectedTasks) {
  const blocks = selectedTasks.map(task => {
    const description = task.description?.trim() ? task.description : "";
    if (!hasSavedProjectContent(task)) return [task.title, description].filter(Boolean).join("\n");

    const layout = restoredProjectLayout(task);
    const sections = new Map(layout.projectSections.map(section => [section.id, section.title]));
    const stepsBySection = new Map(orderedProjectSectionIds(layout).map(id => [id, []]));
    for (const step of task.savedSteps ?? []) {
      const sectionId = step.projectSectionId ?? PROJECT_ROOT_SECTION_ID;
      const marker = isTaskCompleted(step) ? "x" : " ";
      const detail = step.description?.trim() ? "\n" + step.description.replace(/^/gm, "      ") : "";
      stepsBySection.get(sectionId).push(`- [${marker}] ${step.title}${detail}`);
    }
    const parts = [`# ${task.title}`, description];
    for (const [id, steps] of stepsBySection) {
      if (sections.has(id)) parts.push(`## ${sections.get(id)}`);
      else if (steps.length && sections.size) parts.push("## Без секції");
      if (steps.length) parts.push(steps.join("\n"));
    }
    return parts.filter(Boolean).join("\n\n");
  });
  if (!blocks.length) return;

  try {
    await navigator.clipboard.writeText(blocks.join("\n\n"));
    toast(`Скопійовано завдань: ${blocks.length}`);
  } catch {
    toast("Не вдалося скопіювати завдання");
  }
}

document.querySelector("#copy-selected-tasks").addEventListener("click", () => {
  closeTaskSelectionMore({ returnFocus: true });
  copyTasksAsText(selectedTasksInDisplayOrder(els.list));
});

function openDuplicateTask(task, trigger, draft = {}) {
  if (!task) return;
  const source = { ...task, ...draft };
  renderListSelectOptions(duplicateTaskList, lists);
  duplicateTaskList.value = lists.some(list => list.id === task.listId) ? task.listId : INBOX_LIST_ID;
  duplicateTaskError.hidden = true;
  duplicateTaskRequest = { source, trigger,
    op: diagnostics.start("task.duplicate", { task: task.id, from: task.listId }) };
  trigger.focus({ preventScroll: true });
  duplicateTaskDialog.showModal();
}

document.querySelector("#duplicate-selected-task").addEventListener("click", () => {
  if (selectedTaskIds.size !== 1) return;
  const [id] = selectedTaskIds;
  closeTaskSelectionMore();
  openDuplicateTask(tasks.find(task => task.id === id), taskSelectionMoreTrigger);
});
document.querySelector("#duplicate-open-task").addEventListener("click", () => {
  closeTaskActionsMenu();
  const title = preparedTaskEditorTitle();
  if (title === null) return;
  openDuplicateTask(tasks.find(task => task.id === els.editor.dataset.taskId), els.taskActionsTrigger, {
    title, description: els.description.value,
    dueDate: els.date.value, dueTime: els.time.value
  });
});

function cancelDuplicateTask() {
  if (!duplicateTaskRequest || duplicateTaskSave.disabled) return;
  diagnostics.capture("operation.cancelled", duplicateTaskRequest.op);
  duplicateTaskDialog.close();
}
duplicateTaskCancel.addEventListener("click", cancelDuplicateTask);
duplicateTaskDialog.addEventListener("cancel", event => {
  event.preventDefault();
  cancelDuplicateTask();
});
duplicateTaskDialog.addEventListener("close", () => {
  duplicateTaskRequest?.trigger.focus({ preventScroll: true });
  duplicateTaskRequest = null;
});
document.querySelector("#duplicate-task-form").addEventListener("submit", async event => {
  event.preventDefault();
  if (!duplicateTaskRequest || duplicateTaskSave.disabled || !ensureCurrentDay()) return;
  const { source, op } = duplicateTaskRequest;
  const listId = duplicateTaskList.value;
  if (!source.title.trim() || !lists.some(list => list.id === listId)) {
    diagnostics.capture("operation.rejected", op);
    duplicateTaskError.textContent = !source.title.trim() ? "Введіть назву завдання." : "Виберіть наявний список.";
    duplicateTaskError.hidden = false;
    return;
  }
  const sectionId = listId === source.listId && sections.some(section =>
    section.id === source.sectionId && section.listId === listId) ? source.sectionId : null;
  const scope = taskOrderScope({ listId, sectionId });
  const position = tasks.reduce((next, task) => taskOrderScope(task) === scope
    ? Math.max(next, (Number.isFinite(task.position) ? task.position : 0) + 1) : next, 0);
  const copy = duplicateTask(source, { listId, sectionId, position });
  diagnostics.capture("task.prepared", op, { task: copy.id, from: source.listId, to: listId, section: sectionId });
  duplicateTaskError.hidden = true;
  duplicateTaskSave.disabled = duplicateTaskCancel.disabled = duplicateTaskList.disabled = true;
  try {
    await diagnostics.bind(op, taskDb.addDuplicate)(copy, source.id);
    duplicateTaskDialog.close();
    toast("Копію створено");
    await refresh({ diagnosticOp: op, diagnosticTask: copy.id });
  } catch (error) {
    diagnostics.error(op, error);
    if (duplicateTaskDialog.open) {
      duplicateTaskError.textContent = error instanceof DOMException ? "Не вдалося створити копію. Спробуйте ще раз." : error.message;
      duplicateTaskError.hidden = false;
    }
  } finally {
    duplicateTaskSave.disabled = duplicateTaskCancel.disabled = duplicateTaskList.disabled = false;
  }
});

function closeTaskActionsMenu({ returnFocus = false } = {}) {
  els.taskActionsMenu.hidden = true;
  els.taskActionsTrigger.setAttribute("aria-expanded", "false");
  if (returnFocus) els.taskActionsTrigger.focus();
}
els.taskActionsTrigger.addEventListener("click", event => {
  document.querySelector("#task-merge-checklist").hidden = !els.editor.dataset.taskId || !/^\s*[-*+] \[[ xX]\](?: |$)/m.test(els.description.value || "");
  const opening = els.taskActionsMenu.hidden;
  if (!opening) { closeTaskActionsMenu(); return; }
  openPositionedMenu(els.taskActionsMenu, els.taskActionsTrigger);
  els.taskActionsTrigger.setAttribute("aria-expanded", "true");
  if (event.detail === 0) focusMenuItem(els.taskActionsMenu);
});
els.taskActionsMenu.addEventListener("click", event => {
  if (event.target.closest("button")) closeTaskActionsMenu({ returnFocus: Boolean(event.target.closest("[data-rich-copy]")) });
});
const taskClearDescriptionDialog = document.querySelector("#task-clear-description-dialog");
taskClearDescription.addEventListener("click", () => {
  closeTaskActionsMenu({ returnFocus: true });
  taskClearDescriptionDialog.showModal();
});
const taskClearDescriptionButtons = [...taskClearDescriptionDialog.querySelectorAll("button")];
taskClearDescriptionDialog.addEventListener("cancel", event => {
  if (taskClearDescriptionButtons[0].disabled) event.preventDefault();
});
taskClearDescriptionDialog.addEventListener("submit", async event => {
  if (event.submitter?.value !== "clear") return;
  event.preventDefault();
  if (taskClearDescriptionButtons[0].disabled) return;
  if (!ensureCurrentDay()) { taskClearDescriptionDialog.close(); return; }

  for (const button of taskClearDescriptionButtons) button.disabled = true;
  try {
    await favoriteWrite;
    const task = tasks.find(item => item.id === els.editor.dataset.taskId);
    if (!task) { taskClearDescriptionDialog.close(); return; }
    const session = taskEditorSession;
    await taskDb.edit({ ...task, description: "", updatedAt: new Date().toISOString() }, task);
    if (session === taskEditorSession && task.id === els.editor.dataset.taskId) {
      els.description.value = "";
      taskDescriptionToggle.setAttribute("aria-expanded", "false");
      const initialState = JSON.parse(els.editor.dataset.initialState);
      initialState.description = "";
      els.editor.dataset.initialState = JSON.stringify(initialState);
      resizeDescription();
      updateDesktopSaveState();
    }
    taskClearDescriptionDialog.close();
    await refresh();
    toast("Опис стерто");
  } catch (_error) {
    toast("Не вдалося оновити завдання");
  } finally {
    for (const button of taskClearDescriptionButtons) button.disabled = false;
  }
});
document.querySelector("#task-add-checklist").addEventListener("click", () => {
  openDescriptionEdit();
  els.description.closest(".rich-description-shell").querySelector('[data-rich-command="checklist"]').click();
  resizeDescription();
});
els.taskAddToday.addEventListener("click", async () => {
  const task = tasks.find(item => item.id === els.editor.dataset.taskId);
  if (task) await setTaskToday(task.id, task.addedToTodayDate !== localDateValue());
});
const taskMerge = {
  backdrop: document.querySelector("#task-merge-backdrop"),
  search: document.querySelector("#task-merge-search"),
  results: document.querySelector("#task-merge-results"),
  empty: document.querySelector("#task-merge-empty")
};
function closeTaskMerge() { taskMerge.backdrop.hidden = true; taskMerge.search.value = ""; }
function renderTaskMergeResults() {
  const query = taskMerge.search.value.trim().toLocaleLowerCase("uk-UA");
  const candidates = tasks.filter(task => task.status === "active" && task.id !== els.editor.dataset.taskId
    && task.title.toLocaleLowerCase("uk-UA").includes(query));
  taskMerge.results.replaceChildren();
  for (const task of candidates) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "task-merge-option";
    button.dataset.taskId = task.id;
    button.textContent = task.title;
    taskMerge.results.append(button);
  }
  taskMerge.empty.hidden = candidates.length > 0;
}
document.querySelector("#task-merge-checklist").addEventListener("click", () => {
  renderTaskMergeResults();
  taskMerge.backdrop.hidden = false;
  syncKeyboardDialogs();
  taskMerge.search.focus();
});
taskMerge.search.addEventListener("input", renderTaskMergeResults);
document.querySelector("#task-merge-cancel").addEventListener("click", closeTaskMerge);
taskMerge.backdrop.addEventListener("click", event => { if (event.target === taskMerge.backdrop) closeTaskMerge(); });
taskMerge.backdrop.addEventListener("keydown", event => { if (event.key === "Escape") closeTaskMerge(); });
taskMerge.results.addEventListener("click", async event => {
  const button = event.target.closest("[data-task-id]");
  if (!button) return;
  const source = tasks.find(task => task.id === els.editor.dataset.taskId && task.status === "active");
  const target = tasks.find(task => task.id === button.dataset.taskId && task.status === "active");
  const sourceDescription = els.description.value.trim();
  const checklistLines = sourceDescription.split("\n").filter(line => /^\s*[-*+] \[[ xX]\](?: |$)/.test(line));
  if (!source || !target || !checklistLines.length) return;
  button.disabled = true;
  try {
    const description = [target.description.trimEnd(), checklistLines.join("\n")].filter(Boolean).join("\n");
    await taskDb.edit({ ...target, description, updatedAt: new Date().toISOString() }, target);
    closeTaskMerge();
    await refresh();
    toast("Чекліст додано до завдання");
  } finally { button.disabled = false; }
});
document.querySelector("#task-discard-edits").addEventListener("click", () => {
  if (taskCreationPending) return;
  const origin = searchOriginForTask(els.editor.dataset.taskId);
  closeTaskActionsMenu();
  els.editor.dataset.taskId = "";
  hideTaskEditor();
  if (origin) reopenSearchAfterTask(origin);
});
els.taskDelete.addEventListener("click", async () => {
  if (taskCreationPending) return;
  const id = els.editor.dataset.taskId;
  els.editor.dataset.taskId = "";
  hideTaskEditor();
  if (id) await deleteTask(id);
});
els.taskActionsMenu.parentElement.addEventListener("keydown", event => {
  if (event.key === "Escape" && !els.taskActionsMenu.hidden) {
    event.preventDefault();
    event.stopPropagation();
    closeTaskActionsMenu({ returnFocus: true });
  }
});
document.addEventListener("pointerdown", event => {
  if (!els.taskActionsMenu.hidden && !event.target.closest("#task-actions-menu,#task-actions-trigger")) closeTaskActionsMenu();
});
