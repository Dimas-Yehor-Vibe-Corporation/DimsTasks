function toggleAllVisibleTasks() {
  const visibleIds = visibleTasks().filter(task => !isTaskCompleted(task)).map(task => task.id);
  const allSelected = visibleIds.length > 0 && visibleIds.every(id => selectedTaskIds.has(id));
  selectedTaskIds = allSelected ? new Set() : new Set(visibleIds);
  renderCurrentTasks();
}

function deletedTaskGroupSnapshot(deletedTasks, layout = isDayList() && todayLayout?.date === activePlanDate() ? todayLayout : null) {
  if (!layout) return null;
  const ids = new Set(deletedTasks.map(task => task.id));
  const groups = layout.groups.filter(group => group.taskIds.some(id => ids.has(id)))
    .map(group => ({ ...group, taskIds: [...group.taskIds] }));
  return groups.length ? { date: layout.date, groups, items: layout.items.map(item => ({ ...item })) } : null;
}

async function restoreTrashEntries(ids, options = {}) {
  if (!ids.length) return false;
  try {
    await trashDb.restore(ids, options);
    rememberUpcomingFeedScroll();
    await loadProjects();
    await refresh();
    toast("Відновлено");
    return true;
  } catch (error) {
    toast(error.message || "Не вдалося відновити запис");
    return false;
  }
}

function offerDeletedTaskRestore(ids, snapshot) {
  if (!snapshot) return restoreTrashEntries(ids);
  pendingTaskRestore = { ids };
  els.taskRestoreGroupTitle.textContent = ids.length === 1
    ? "Повернути завдання в групу?" : "Повернути завдання в групи?";
  els.taskRestoreGroupBackdrop.hidden = false;
  document.body.classList.add("project-delete-dialog-open");
  els.taskRestoreGroupDialog.focus();
}

async function resolveDeletedTaskRestore(toGroup) {
  const pending = pendingTaskRestore;
  if (!pending) return;
  pendingTaskRestore = null;
  els.taskRestoreGroupBackdrop.hidden = true;
  document.body.classList.remove("project-delete-dialog-open");
  await restoreTrashEntries(pending.ids, { toGroup, recreateGroups: toGroup });
}

els.taskRestoreWithoutGroup.addEventListener("click", () => resolveDeletedTaskRestore(false));
els.taskRestoreToGroup.addEventListener("click", () => resolveDeletedTaskRestore(true));

async function deleteSelectedTasks() {
  const diagnosticOp = diagnostics.start("task.bulk_delete", { count: selectedTaskIds.size });
  const deletedTasks = tasks.filter(task => selectedTaskIds.has(task.id));
  if (!deletedTasks.length) return;
  const groupSnapshot = deletedTaskGroupSnapshot(deletedTasks);
  const deletedIds = deletedTasks.map(task => task.id);
  try {
    const ids = await diagnostics.bind(diagnosticOp, taskDb.deleteMany)(deletedIds);
    selectedTaskIds = new Set();
    await refresh();
    const message = deletedTasks.length === 1 ? "Завдання видалено" : `Видалено завдань: ${deletedTasks.length}`;
    toast(message, {
      duration: 3000,
      action: () => offerDeletedTaskRestore(ids, groupSnapshot)
    });
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    toast("Не вдалося видалити завдання");
  }
}

function openSelectedTaskDatePicker() {
  const selected = tasks.filter(task => selectedTaskIds.has(task.id));
  if (!selected.length) return;
  const firstDate = selected[0].dueDate || "";
  const sharedDate = selected.every(task => (task.dueDate || "") === firstDate) ? firstDate : "";
  const firstTime = selected[0].dueTime || "";
  const sharedTime = sharedDate && selected.every(task => (task.dueTime || "") === firstTime) ? firstTime : "";
  editingSelectedTaskDates = true;
  editingProjectDate = false;
  openDatePicker(sharedDate, sharedTime);
}

async function updateSelectedTaskDates(dueDate, dueTime) {
  const reminders = dueDate ? new Map() : await resolveReminderDeadlines(tasks.filter(task => selectedTaskIds.has(task.id)));
  if (!reminders) return;
  const diagnosticOp = diagnostics.start("task.bulk_date", { count: selectedTaskIds.size });
  const selectedIds = new Set(selectedTaskIds);
  const previousPositions = captureTaskPositions();
  const updatedAt = new Date().toISOString();
  const updatedTasks = tasks.map(task => selectedIds.has(task.id) ? { ...task, dueDate: dueDate || null, dueTime: dueDate && dueTime ? dueTime : null, updatedAt,
    ...(!dueDate && { recurrence: null }),
    ...(reminders.has(task.id) && { reminder: reminders.get(task.id) }) } : task);
  const changed = updatedTasks.filter(task => selectedIds.has(task.id));
  if (!changed.length) return;
  try {
    await diagnostics.bind(diagnosticOp, taskDb.editMany)(changed, tasks);
    tasks = updatedTasks.sort(compareTasks);
    renderCurrentTasks();
    await animateBulkDateChange(selectedIds, previousPositions);
    clearTaskSelection();
    if (!upcoming.screen.hidden) renderUpcomingFeed();
    toast(changed.length === 1 ? "Дату завдання змінено" : `Змінено дату завдань: ${changed.length}`);
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    await refresh();
    toast("Не вдалося змінити дату");
  }
}

async function animateSelectedTasksToList(selectedIds, previousPositions, diagnosticOp) {
  if (!motionReduced.matches) {
    const animations = [...els.list.children]
      .filter(row => selectedIds.has(row.dataset.id))
      .map(row => {
        row.classList.add("bulk-moving");
        return row.querySelector(".task-card")?.animate([
          { opacity: 1, transform: "translateX(0) scale(1)" },
          { opacity: 0, transform: "translateX(36px) scale(.985)" }
        ], { ...motionOptions("expand"), fill: "forwards" });
      })
      .filter(Boolean);
    await Promise.all(animations.map(animation => waitForMotion(animation)));
  }
  const rendered = diagnostics.observe(diagnosticOp, renderCurrentTasks);
  animateTaskReflow(previousPositions);
  return rendered;
}

function handleSelectedListMove(event, container, close) {
  const option = event.target.closest("[data-list-id], [data-move-list-id]");
  if (!option) return;
  const { listId, moveListId, sectionId } = option.dataset;
  if (listId && showMoveSectionOptions(container, listId, close)) return;
  close();
  moveSelectedTasksToList(listId || moveListId, sectionId || null);
}

async function moveSelectedTasksToList(listId, sectionId = null) {
  const diagnosticOp = diagnostics.start("task.move_bulk", { to: listId, count: selectedTaskIds.size });
  if (!lists.some(list => list.id === listId) || (sectionId && !listSections(listId).some(section => section.id === sectionId))) {
    diagnostics.capture("operation.rejected", diagnosticOp);
    closeSelectedListDropdown({ returnFocus: true });
    return;
  }
  const selectedIds = new Set(selectedTaskIds);
  const surface = !projectEls.screen.hidden ? projectEls.taskList : !upcoming.screen.hidden ? upcoming.feed : els.list;
  const visibleOrder = new Map([...surface.querySelectorAll(".swipe-row[data-id]")]
    .map((row, position) => [row.dataset.id, position]));
  const selected = tasks.filter(task => selectedIds.has(task.id)).sort((a, b) =>
    (visibleOrder.get(a.id) ?? visibleOrder.size) - (visibleOrder.get(b.id) ?? visibleOrder.size) || compareTasks(a, b));
  if (!selected.length) { diagnostics.capture("operation.rejected", diagnosticOp); return; }
  const updatedAt = new Date().toISOString();
  const movedTasks = selected.map((task, position) => ({ ...task, listId, sectionId, position, updatedAt }));
  diagnostics.capture("move.planned", diagnosticOp, { count: selected.length, sample: selected, to: listId });
  const previousPositions = captureTaskPositions();
  closeSelectedListDropdown();
  closeUpcomingListDropdown({ restoreFocus: true });
  try {
    await diagnostics.bind(diagnosticOp, taskDb.moveToFront)(movedTasks, selected);
    await rememberProjectLists(movedTasks, listId, diagnosticOp);
    tasks = (await taskDb.all()).sort(compareTasks);
    selectedTaskIds = new Set();
    if (!upcoming.screen.hidden) {
      rememberUpcomingFeedScroll();
      renderUpcomingFeed();
    }
    const rendered = await animateSelectedTasksToList(selectedIds, previousPositions, diagnosticOp);
    diagnostics.capture("view.observed", diagnosticOp, { list: activeListId, count: rendered.length });
    for (const item of selected.slice(0, 4)) diagnostics.capture("move.visibility", diagnosticOp,
      { task: item.id, list: activeListId, present: rendered.some(task => task.id === item.id) });

    const target = lists.find(list => list.id === listId);
    toast(selected.length === 1 ? `Завдання переміщено до «${displayListTitle(target)}»` : `Переміщено завдань: ${selected.length}`);
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    closeSelectedListDropdown();
    toast(_error instanceof DOMException ? "Не вдалося перемістити завдання" : _error.message);
  }
}

async function persistTaskListMove(task, listId, sectionId = null) {
  const diagnosticOp = diagnostics.context() || diagnostics.start("task.move");
  diagnostics.capture("move.planned", diagnosticOp, { task: task.id, from: task.listId, to: listId, position: task.position });
  const updatedAt = new Date().toISOString();
  const movedTask = { ...task, listId, sectionId, position: 0, updatedAt };
  await diagnostics.bind(diagnosticOp, taskDb.moveToFront)([movedTask], [task]);
  tasks = (await taskDb.all()).sort(compareTasks);
  await rememberProjectLists([movedTask], listId, diagnosticOp);
}

async function moveOpenTaskImmediatelyToList(listId) {
  const diagnosticOp = diagnostics.start("task.move_editor", { to: listId });
  const task = tasks.find(item => item.id === els.editor.dataset.taskId);
  try {
    if (task && (task.listId !== listId || task.sectionId != null || !(await appDb.get("lists", listId)))) await diagnostics.bind(diagnosticOp, persistTaskListMove)(task, listId);
    else diagnostics.capture("operation.rejected", diagnosticOp);
    setTaskEditorListUI(listId);
    overrideEditorPlacement();
    updateDesktopSaveState();
    const rendered = diagnostics.observe(diagnosticOp, renderCurrentTasks);
    if (task) diagnostics.capture("view.observed", diagnosticOp,
      { task: task.id, list: activeListId, present: rendered.some(item => item.id === task.id), count: rendered.length });
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    toast(_error instanceof DOMException ? "Не вдалося перемістити завдання" : _error.message);
  }
}

async function createListFromDropdown(container) {
  const creator = container.querySelector("[data-list-creator]");
  const input = creator?.querySelector(".list-dropdown-create-input");
  if (!creator || !input) return;
  const list = await addList(input.value, { fromMainMenu: false });
  if (!list) { input.focus(); return; }
  if (creator.dataset.listCreator === "selection") {
    await moveSelectedTasksToList(list.id);
    return;
  }
  if (els.editor.dataset.taskId) await moveOpenTaskImmediatelyToList(list.id);
  else {
    setTaskEditorListUI(list.id);
    overrideEditorPlacement();
    updateDesktopSaveState();
  }
  closeTaskListDropdown({ returnFocus: true });
}

function handleDropdownListCreation(event, container) {
  if (event.target.closest("[data-list-create-open]")) {
    showDropdownListCreator(container);
    return true;
  }
  if (event.target.closest("[data-list-create-cancel]")) {
    hideDropdownListCreator(container);
    return true;
  }
  if (event.target.closest("[data-list-create-submit]")) {
    createListFromDropdown(container);
    return true;
  }
  return false;
}

function handleDropdownListCreationKeydown(event, container) {
  if (!event.target.matches(".list-dropdown-create-input")) return false;
  if (event.key === "Enter") {
    event.preventDefault();
    event.stopPropagation();
    createListFromDropdown(container);
    return true;
  }
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    hideDropdownListCreator(container);
    return true;
  }
  return false;
}

const taskBatchDialog = document.querySelector("#task-batch-dialog");
let taskCreationPending = false;

function taskBatchLabel(count) {
  const form = new Intl.PluralRules("uk").select(count);
  return `Додати ${count} ${form === "many" ? "завдань" : "завдання"}`;
}

let taskTitleBaseDate = "";
let taskTitleBaseTime = "";
let editorPlacementBeforeKeyword = null;

function currentEditorPlacement() {
  return { listId: els.taskListSelect.value || INBOX_LIST_ID, sectionId: els.taskSectionSelect.value || null };
}

function overrideEditorPlacement() {
  editorPlacementBeforeKeyword = null;
  taskTitleRecognition.override(true);
}

const taskTitleRecognition = createTitleDateField(els.input, document.querySelector("#task-title-mirror"), document.querySelector("#task-date-dismiss"), (date, time, destination) => {
  if (destination || editorPlacementBeforeKeyword) {
    const current = currentEditorPlacement();
    editorPlacementBeforeKeyword ??= current;
    const next = destination || editorPlacementBeforeKeyword;
    if (current.listId !== next.listId) setTaskEditorListUI(next.listId);
    if (current.listId !== next.listId || current.sectionId !== next.sectionId) setTaskEditorSectionUI(next.listId, next.sectionId);
    if (!destination) editorPlacementBeforeKeyword = null;
  }
  els.date.value = date || taskTitleBaseDate;
  els.time.value = els.date.value ? time || taskTitleBaseTime : "";
  els.dateLabel.textContent = readableDueDate(els.date.value, els.time.value);
  applyDateTone(els.datePickerOpen, els.date.value, els.time.value);
  updateDesktopSaveState();
}, () => taskTitleBaseDate, () => taskTitleBaseTime);

function resetTaskTitleRecognition(options = {}) {
  editorPlacementBeforeKeyword = null;
  taskTitleBaseDate = els.date.value;
  taskTitleBaseTime = els.time.value;
  taskTitleRecognition.reset(options);
}

function preparedTaskEditorTitle() {
  const { text, spans } = taskTitleRecognition.snapshot();
  const title = stripAcceptedTitleSpans(text, spans).trim();
  if (!title) {
    toast("Додайте назву завдання або залиште підсвічений текст у назві");
    els.input.focus();
    return null;
  }
  return title;
}
els.input.addEventListener("paste", event => {
    const field = els.input;
    if (els.editor.dataset.taskId) return;
    const text = event.clipboardData?.getData("text/plain");
    if (!text || !/[\r\n]/.test(text)) return;
    event.preventDefault();
    field.dataset.multilinePaste = "true";
    field.setRangeText(text.replace(/\r\n?/g, "\n"), field.selectionStart, field.selectionEnd, "end");
    field.dispatchEvent(new Event("input", { bubbles: true }));
});

els.quickTaskTitle.addEventListener("input", () => {
  els.quickTaskTitle.rows = Math.min(5, els.quickTaskTitle.value.split("\n").length);
});

async function createFromTaskTitle(field, save, preparedTitles = null) {
  if (taskCreationPending) return false;
  const lines = preparedTitles || field.value.split(/\r\n?|\n/).map(line => line.trim());
  const longLine = lines.findIndex(line => line.length > TASK_TITLE_LIMIT);
  if (longLine !== -1) {
    const label = lines.filter(Boolean).length > 1 ? `Рядок ${longLine + 1}` : "Назва";
    toast(`${label} — максимум ${TASK_TITLE_LIMIT} символів`);
    field.focus();
    return false;
  }
  const titles = lines.filter(Boolean);
  if (!titles.length) { field.focus(); return false; }
  taskCreationPending = true;
  try {
    if (titles.length > 1) {
      const label = taskBatchLabel(titles.length);
      taskBatchDialog.querySelector("h2").textContent = `${label}?`;
      const form = taskBatchDialog.querySelector("form");
      const confirm = form.querySelector("[value=confirm]");
      const cancel = form.querySelector("[value=cancel]");
      confirm.textContent = label;
      const listeners = new AbortController();
      taskBatchDialog.showModal();
      try {
        const accepted = await new Promise(resolve => {
          const options = { signal: listeners.signal };
          form.addEventListener("submit", event => {
            if (event.submitter !== confirm) return;
            event.preventDefault();
            confirm.disabled = cancel.disabled = true;
            resolve(true);
          }, options);
          taskBatchDialog.addEventListener("close", () => resolve(false), options);
          taskBatchDialog.addEventListener("cancel", event => {
            if (confirm.disabled) event.preventDefault();
          }, options);
        });
        if (accepted) return await save(titles);
        field.focus();
        return false;
      } finally {
        listeners.abort();
        taskBatchDialog.close();
        confirm.disabled = cancel.disabled = false;
      }
    }
    return await save(titles);
  } finally {
    taskCreationPending = false;
  }
}

function createTaskBlock(titles, fields, records) {
  // Day lists sort new tasks by creation time, independent of their list positions.
  const now = Date.now();
  const newest = records.reduce((latest, task) => {
    const time = Date.parse(task.createdAt);
    return time > latest ? time : latest;
  }, now - 1);
  return titles.map((title, index) => createTask({
    ...fields, title, position: fields.position + index,
    projectPosition: fields.projectPosition == null ? null : fields.projectPosition + index,
    createdAt: new Date(newest + titles.length - index).toISOString()
  }));
}

function prependTaskBlock(records, block, bumpProjectStep = () => false) {
  const counts = new Map();
  for (const task of block) {
    const scope = taskOrderScope(task);
    task.position = counts.get(scope) || 0;
    counts.set(scope, task.position + 1);
  }
  return records.flatMap(item => {
    const inList = counts.get(taskOrderScope(item));
    const inProject = bumpProjectStep(item);
    if (!inList && !inProject) return [];
    return [{ ...item,
      position: inList ? (item.position ?? 0) + inList : item.position,
      projectPosition: inProject ? (item.projectPosition ?? 0) + block.length : item.projectPosition
    }];
  });
}

function updateDayPlanForTaskBlock(previous, date, records, block) {
  if (!previous || !isValidDayPlanShape(previous)) return undefined;
  const visible = visibleTodayLayoutTasks(date, records.concat(block));
  const added = new Set(block.map(task => task.id));
  if (!visible.some(task => added.has(task.id))) return undefined;
  return normalizeDayPlan(previous, visible, date);
}

function keepUpcomingTaskBlock(records, block, shifted) {
  const date = block[0].dueDate;
  if (block.length < 2 || !date) return [...block, ...shifted];
  const changes = new Map([...block, ...shifted].map(task => [task.id, task]));
  const visible = visibleProjectTasks(records.map(task => changes.get(task.id) || task).concat(block), projects)
    .filter(task => task.status === "active" && !isTaskCompleted(task) && task.dueDate === date);
  const [first, ...rest] = block;
  if (!visible.some(task => task.id === first.id)) return [...changes.values()];
  for (const task of reorderUpcomingTasks(visible, new Set(rest.map(task => task.id)), first.id, true)) {
    changes.set(task.id, task);
  }
  return [...changes.values()];
}

async function addTask({ deferUpcomingRender = false } = {}) {
  if (!await resolveEditorReminderDeadline()) return false;
  const drafts = taskTitleRecognition.prepare();
  if (drafts.some(draft => draft.empty)) {
    toast("Додайте назву завдання або залиште підсвічений текст у назві");
    els.input.focus();
    return false;
  }
  const prepared = drafts.filter(draft => draft.title);
  return createFromTaskTitle(els.input, async titles => {
    const diagnosticOp = diagnostics.start("task.create");
    if (!ensureCurrentDay()) return false;
    const origin = els.editor.dataset.originListId;
    const todayDates = origin === TODAY_LIST_ID ? todayTaskDates(localDateValue(), todayTaskCreationMode) : null;
    const date = els.editor.dataset.dateChosen === "true" || !isDayList(origin)
      ? taskTitleBaseDate
      : todayDates ? todayDates.dueDate : nextLocalDate();
    const projectId = els.editor.dataset.pendingProjectId;
    const selectedProject = projects.find(project => project.id === projectId && project.status === "active");
    const fields = { ...(editorPlacementBeforeKeyword || currentEditorPlacement()),
      projectId: selectedProject?.id || null, projectPosition: selectedProject ? 0 : null,
      description: els.description.value.trim(), dueDate: date || null,
      dueTime: date && els.time.value ? els.time.value : null, addedToTodayDate: todayDates?.addedToTodayDate, position: 0 };
    const planDate = isDayList(origin) ? activePlanDate(origin) : null;
    let task;
    try {
      await diagnostics.bind(diagnosticOp, taskDb.insertBlock)((records, previous, data) => {
        const block = createTaskBlock(titles, fields, records);
        block.forEach((item, index) => {
          item.durationMinutes = editorDuration.base;
          applyKeywordDraft(item, prepared[index], data);
          item.dueDate = prepared[index].date || date || null;
          item.dueTime = item.dueDate ? prepared[index].time || taskTitleBaseTime || null : null;
          applyRecurringDraft(item, readManualRecurrence() || prepared[index].recurrence);
          item.reminder ??= editorReminder.base;
          if (item.reminder?.kind === "before-due" && !item.dueDate) item.reminder = null;
        });
        [task] = block;
        diagnostics.capture("task.prepared", diagnosticOp, { task: task.id, list: task.listId, project: task.projectId });
        const shifted = prependTaskBlock(records, block, item => selectedProject && item.projectId === projectId && item.status === "active");
        const layout = updateDayPlanForTaskBlock(previous, planDate, records, block);
        return { tasks: keepUpcomingTaskBlock(records, block, shifted), layout };
      }, planDate);
    } catch (error) {
      diagnostics.error(diagnosticOp, error);
      toast("Не вдалося додати завдання");
      return false;
    }
    await refresh({ diagnosticOp, diagnosticTask: task.id, deferUpcomingRender }).catch(error => diagnostics.error(diagnosticOp, error));
    if (isDayList(origin)) {
      todayDefaultListId = task.listId;
      try { await diagnostics.bind(diagnosticOp, settingsDb.setTodayListId)(task.listId); }
      catch (error) { diagnostics.error(diagnosticOp, error); }
    }
    return true;
  }, prepared.map(draft => draft.title));
}

async function reorderSelectedTasks({ beforeType = "task", beforeId, groupId = null, sectionId = null, movedIds = null, dayGroupDrop = false, method }) {
  const diagnosticOp = diagnostics.start("task.reorder", { count: movedIds?.length ?? selectedTaskIds.size, [beforeType === "group" ? "beforeGroup" : "beforeTask"]: beforeId, section: sectionId, group: groupId, method });
  if (!ensureCurrentDay()) return false;
  const isToday = isDayList();
  if (isToday && dayGroupDrop) {
    const screen = activeListId;
    const date = activePlanDate();
    try {
      const stored = await settingsDb.todayLayout(date);
      if (activeListId !== screen || !ensureCurrentDay()) return false;
      const next = moveDayPlanTaskBlock(stored, visibleTodayLayoutTasks(date), date, movedIds, groupId, beforeType, beforeId);
      if (JSON.stringify([next.groups, next.items]) === JSON.stringify([stored.groups, stored.items])) return false;
      await diagnostics.bind(diagnosticOp, settingsDb.changeTodayLayoutAndTasks)(stored, next, date);
      if (activeListId === screen && ensureCurrentDay()) {
        todayLayout = next;
        renderCurrentTasks();
      }
      return true;
    } catch (error) {
      diagnostics.error(diagnosticOp, error);
      if (activeListId === screen && ensureCurrentDay()) {
        await syncTodayLayout().catch(() => {});
        if (activeListId === screen) {
          renderCurrentTasks();
          toast(_error instanceof DOMException ? "Не вдалося перемістити завдання" : _error.message);
        }
      }
      return false;
    }
  }
  if (isToday && todayLayout?.groups?.length) {
    if (!groupId) {
      try {
        const date = activePlanDate();
        const next = reorderTodayOuterTaskBlock(todayLayout, visibleTodayLayoutTasks(date), date, selectedTaskIds, beforeType, beforeId);
        if (JSON.stringify(next.items) === JSON.stringify(todayLayout.items)) return false;
        await diagnostics.bind(diagnosticOp, changeTodayLayout)((layout, visible, currentDate) =>
          reorderTodayOuterTaskBlock(layout, visible, currentDate, selectedTaskIds, beforeType, beforeId));
        renderCurrentTasks();
        return true;
      } catch (_error) { diagnostics.error(diagnosticOp, _error);
        renderCurrentTasks();
        toast(_error instanceof DOMException ? "Не вдалося зберегти порядок" : _error.message);
        return false;
      }
    }
    const group = todayLayout.groups.find(item => item.id === groupId);
    if (!group) return false;
    const selectedIds = new Set(selectedTaskIds);
    try {
      const date = activePlanDate();
      const next = reorderTodayGroupTaskBlock(todayLayout, visibleTodayLayoutTasks(date), date, groupId, selectedIds, beforeId);
      if (JSON.stringify(next.groups.find(item => item.id === groupId).taskIds) === JSON.stringify(group.taskIds)) return false;
      await diagnostics.bind(diagnosticOp, changeTodayLayout)((layout, visible, currentDate) =>
        reorderTodayGroupTaskBlock(layout, visible, currentDate, groupId, selectedIds, beforeId));
      renderCurrentTasks();
      return true;
    } catch (_error) { diagnostics.error(diagnosticOp, _error);
      toast("Не вдалося зберегти порядок");
      renderCurrentTasks();
      return false;
    }
  }
  if (isToday) {
    const date = activePlanDate();
    const next = reorderDayPlan(todayLayout, visibleTodayLayoutTasks(date), date, selectedTaskIds, beforeId);
    await diagnostics.bind(diagnosticOp, changeTodayLayout)(() => next);
    renderCurrentTasks();
    return true;
  }
  if (movedIds && activeList()?.kind === "regular" && sections.some(section => section.listId === activeListId)) {
    const previous = tasks;
    const reordered = moveTaskBlockToSection(tasks, movedIds, activeListId, sectionId, beforeId);
    const changed = reordered.filter((task, index) => task !== tasks[index]);
    if (!changed.length) return false;
    diagnostics.order(diagnosticOp, "task", previous, changed, movedIds);
    tasks = reordered.sort(compareTasks);
    diagnostics.observe(diagnosticOp, renderCurrentTasks);
    try {
      await diagnostics.bind(diagnosticOp, taskDb.editMany)(changed, previous, movedIds);
      return true;
    } catch (_error) { diagnostics.error(diagnosticOp, _error);
      tasks = previous;
      renderCurrentTasks();
      toast("Не вдалося зберегти порядок");
      return false;
    }
  }
  const selected = tasks.filter(task => selectedTaskIds.has(task.id)).sort(compareTasks);
  if (!selected.length) return false;
  const previous = tasks;
  const reordered = reorderTaskBlock(tasks, selectedTaskIds, beforeId, taskOrderScope(selected[0]));
  const changed = reordered.filter((task, index) => task !== tasks[index]);
  if (!changed.length) return false;
  diagnostics.order(diagnosticOp, "task", previous, changed, selectedTaskIds);
  tasks = reordered.sort(compareTasks);
  diagnostics.observe(diagnosticOp, renderCurrentTasks);
  try {
    await diagnostics.bind(diagnosticOp, taskDb.editMany)(changed, previous);
    return true;
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    tasks = previous;
    renderCurrentTasks();
    toast("Не вдалося зберегти порядок");
    return false;
  }
}

function openTaskTextEdits(initial = JSON.parse(els.editor.dataset.initialState || "{}")) {
  const title = preparedTaskEditorTitle();
  if (title === null) return null;
  const { description, dueDate, dueTime, durationMinutes, reminder, recurrence } = JSON.parse(editorState());
  const repeatChanged = JSON.stringify(recurrence) !== JSON.stringify(initial.recurrence);
  return {
    ...(editorPlacementBeforeKeyword && currentEditorPlacement()),
    ...(title.trim() && title !== initial.title && { title: title.trim() }),
    ...(repeatChanged && { recurrence }),
    ...(durationMinutes !== initial.durationMinutes && { durationMinutes }),
    ...(description !== initial.description && { description: description.trim() }),
    ...((dueDate !== initial.dueDate || repeatChanged && recurrence && !dueDate) && { dueDate: dueDate || repeatChanged && recurrence?.anchor || null }),
    ...((dueTime !== initial.dueTime || dueDate !== initial.dueDate) && { dueTime: dueDate && dueTime || null }),
    ...(!sameReminderSchedule(reminder, initial.reminder) && { reminder: reminder && createReminder(reminder) })
  };
}

async function saveOpenTask() {
  await favoriteWrite;
  const diagnosticOp = diagnostics.start("task.edit");
  if (!ensureCurrentDay()) return false;
  const id = els.editor.dataset.taskId;
  if (!id || !await resolveEditorReminderDeadline()) return false;
  const task = tasks.find(item => item.id === id);
  const title = els.input.value.trim();
  if (!task || !title) { diagnostics.capture("operation.rejected", diagnosticOp); return false; }
  const project = projects.find(item => item.id === task.projectId);
  const initial = JSON.parse(els.editor.dataset.initialState || "{}");
  const projectSectionId = els.taskProjectSectionSelect.value;
  const changes = openTaskTextEdits(initial);
  if (!changes) return false;
  const updatedTask = { ...task, ...changes, updatedAt: new Date().toISOString() };
  if (projectSectionId !== initial.projectSectionId) {
    updatedTask.projectSectionId = project?.projectSections?.some(section => section.id === projectSectionId)
      ? projectSectionId : null;
  }
  diagnostics.capture("task.prepared", diagnosticOp, { task: id, from: task.listId, to: updatedTask.listId, project: project?.id });
  if (updatedTask.listId !== task.listId || updatedTask.sectionId !== task.sectionId) {
    updatedTask.position = 0;
    const { text, spans } = taskTitleRecognition.snapshot();
    const fallbackTitle = editorPlacementBeforeKeyword && stripAcceptedTitleSpans(text, spans.filter(span => !span.destination)).trim();
    const fallback = await diagnostics.bind(diagnosticOp, taskDb.moveToFront)([updatedTask], [task], fallbackTitle);
    if (fallback) {
      Object.assign(updatedTask, fallback);
      setTaskEditorListUI(fallback.listId);
      setTaskEditorSectionUI(fallback.listId, fallback.sectionId);
    }
    if (updatedTask.listId !== task.listId) await rememberProjectLists([updatedTask], updatedTask.listId, diagnosticOp);
  } else await diagnostics.bind(diagnosticOp, taskDb.edit)(updatedTask, task);
  await refresh({ diagnosticOp, diagnosticTask: id });
  if (els.editor.dataset.taskId === id) {
    els.input.value = updatedTask.title;
    editorDuration.reset(updatedTask);
    loadEditorReminder(updatedTask);
    resetTaskTitleRecognition({ literal: true });
    rememberEditorState();
    resizeTaskTitle();
  }
  return true;
}

async function convertOpenTaskToProject() {
  const diagnosticOp = diagnostics.start("task.convert_to_project");
  const task = tasks.find(item => item.id === els.editor.dataset.taskId);
  if (!task || task.status !== "active" || task.projectId) return;
  const title = els.input.value.trim();
  if (!title) {
    toast("Введіть назву завдання");
    els.input.focus();
    return;
  }
  const editedTask = { ...task, title, description: els.description.value.trim(),
    dueDate: els.date.value || null, dueTime: els.date.value && els.time.value ? els.time.value : null };
  if (!validSavedProjectContent(task)) { toast("Некоректні збережені кроки або секції"); return; }
  const project = projectFromTask(editedTask, projects);
  els.taskConvertProject.disabled = true;
  try {
    await diagnostics.bind(diagnosticOp, projectDb.convertTask)(task.id, project);
    tasks = (await taskDb.all()).sort(compareTasks);
    selectedTaskIds.delete(task.id);
    await loadProjects();
    els.editor.dataset.taskId = "";
    hideTaskEditor();
    openProjects();
    openProject(project.id);
    toast("Проєкт створено");
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    toast("Не вдалося створити проєкт. Завдання залишилося без змін");
  } finally {
    els.taskConvertProject.disabled = false;
  }
}

async function detachOpenTaskFromProject(task, editedTask) {
  const diagnosticOp = diagnostics.start("project.detach_step");
  const updates = detachProjectTask(editedTask, tasks, new Date().toISOString());
  const changedIds = new Set(updates.map(item => item.id));
  const originals = tasks.filter(item => changedIds.has(item.id))
    .map(item => item.id === task.id ? { ...editedTask, updatedAt: new Date().toISOString() } : item);
  els.taskDetachProject.disabled = true;
  try {
    await diagnostics.bind(diagnosticOp, taskDb.editMany)(updates, tasks);
    const replacements = new Map(updates.map(item => [item.id, item]));
    tasks = tasks.map(item => replacements.get(item.id) || item).sort(compareTasks);
    await closeProject();
    openList(updates[0].listId);
    openTaskDetails(updates[0]);
    toast(`Завдання перенесено до «${displayListTitle(lists.find(list => list.id === updates[0].listId))}»`, {
      duration: 3000,
      action: async () => {
        try {
          await diagnostics.bind(diagnosticOp, taskDb.restoreDetached)(originals, updates, task.projectId);
          const restored = new Map(originals.map(item => [item.id, item]));
          tasks = tasks.map(item => restored.get(item.id) || item).sort(compareTasks);
          renderCurrentTasks();
          openProjects();
          openProject(task.projectId);
          openTaskDetails(restored.get(task.id));
          toast("Від’єднання скасовано");
        } catch (_error) { diagnostics.error(diagnosticOp, _error); toast("Не вдалося скасувати від’єднання"); }
      }
    });
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    toast("Не вдалося від’єднати завдання. Зміни не збережено");
  } finally {
    els.taskDetachProject.disabled = false;
  }
}

async function convertOpenStepToProject(task, editedTask) {
  const diagnosticOp = diagnostics.start("project.step_to_project");
  const project = projectFromTask(editedTask, projects);
  els.taskDetachProject.disabled = true;
  let converted = false;
  try {
    const removedStep = await diagnostics.bind(diagnosticOp, projectDb.convertStep)(task.id, task.projectId, project, changedFields(task, editedTask));
    tasks = tasks.filter(item => item.id !== task.id);
    selectedTaskIds.delete(task.id);
    projects.push(project);
    els.editor.dataset.taskId = "";
    hideTaskEditor();
    openProjects();
    openProject(project.id);
    converted = true;
    toast("Новий проєкт створено", {
      duration: 3000,
      action: async () => {
        const restoredTask = { ...removedStep, updatedAt: new Date().toISOString() };
        try {
          await diagnostics.bind(diagnosticOp, projectDb.undoConvertedStep)(project, restoredTask);
          projects = projects.filter(item => item.id !== project.id);
          tasks = [...tasks, restoredTask].sort(compareTasks);
          await closeProject();
          renderCurrentTasks();
          openProjects();
          openProject(task.projectId);
          openTaskDetails(restoredTask);
          toast("Перетворення скасовано");
        } catch (_error) { diagnostics.error(diagnosticOp, _error); toast("Не вдалося скасувати перетворення"); }
      }
    });
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    toast("Не вдалося створити проєкт. Крок залишився на місці");
  } finally {
    mobileNavApplying = false;
    if (converted) recordMobileNavigation(true);
    else replaceMobileNavigation();
    els.taskDetachProject.disabled = false;
  }
}

function closeTaskDetachDialog() {
  els.taskDetachDialogBackdrop.hidden = true;
  document.body.classList.remove("project-delete-dialog-open");
  els.taskDetachProject.focus();
}

function openTaskDetachDialog() {
  const task = tasks.find(item => item.id === els.editor.dataset.taskId);
  if (!task || task.status !== "active" || !projects.some(project => project.id === task.projectId)) return;
  els.taskDetachDialog.querySelector('input[value="task"]').checked = true;
  els.taskDetachDialogBackdrop.hidden = false;
  document.body.classList.add("project-delete-dialog-open");
  requestAnimationFrame(() => els.taskDetachDialog.focus());
}

function confirmTaskDetachChoice() {
  const task = tasks.find(item => item.id === els.editor.dataset.taskId);
  if (!task || task.status !== "active" || !projects.some(project => project.id === task.projectId)) {
    closeTaskDetachDialog();
    return;
  }
  const choice = els.taskDetachDialog.querySelector('input[name="task-detach-choice"]:checked').value;
  const title = choice === "project" ? els.input.value.trim() : preparedTaskEditorTitle();
  if (!title) {
    closeTaskDetachDialog();
    toast("Введіть назву завдання");
    els.input.focus();
    return;
  }
  const editedTask = { ...task, title, description: els.description.value.trim(), reminder: editorReminderRecord(), durationMinutes: editorDuration.value,
    dueDate: els.date.value || null, dueTime: els.date.value && els.time.value ? els.time.value : null };
  if (choice === "project") {
    mobileNavApplying = true;
    clearTimeout(mobileNavTimer);
  }
  closeTaskDetachDialog();
  if (choice === "project") convertOpenStepToProject(task, editedTask);
  else detachOpenTaskFromProject(task, editedTask);
}

async function saveAndLeaveTaskEditor({ allowEmptyNew = false, returnToSearch = false } = {}) {
  const taskId = els.editor.dataset.taskId;
  const editing = Boolean(taskId);
  const searchOrigin = returnToSearch ? searchOriginForTask(taskId) : null;
  const title = els.input.value.trim();
  if (!editing && !title && allowEmptyNew) {
    hideTaskEditor();
    return;
  }
  const returnToUpcoming = !editing && els.editor.dataset.originListId === "upcoming" && !upcoming.screen.hidden;
  const dueDate = returnToUpcoming ? els.date.value : "";
  const saved = editing ? await saveOpenTask() : await addTask({ deferUpcomingRender: returnToUpcoming });
  if (!saved) { els.input.focus(); return; }
  els.editor.dataset.taskId = "";
  hideTaskEditor();
  if (returnToUpcoming) {
    if (dueDate) upcomingDate = dueDate;
    else rememberUpcomingFeedScroll();
    renderUpcomingWeek();
    renderUpcomingFeed();
  }
  toast(editing ? "Зміни збережено" : "Завдання додано");
  if (searchOrigin) reopenSearchAfterTask(searchOrigin);
  else if (!mobileNavApplying) reopenStaleReviewAfterTask(taskId);
}

async function deleteTask(id, { preserveDayGroups = false } = {}) {
  const diagnosticOp = diagnostics.start("task.delete", { task: id });
  const task = tasks.find(item => item.id === id);
  if (!task) return;
  const groupSnapshot = preserveDayGroups
    ? deletedTaskGroupSnapshot([task], await searchDayLayout(localDateValue()))
      || deletedTaskGroupSnapshot([task], await searchDayLayout(nextLocalDate()))
    : deletedTaskGroupSnapshot([task]);
  try {
    const ids = await diagnostics.bind(diagnosticOp, taskDb.delete)(id);
    selectedTaskIds.delete(id);
    await refresh();
    toast("Завдання видалено", {
      duration: 3000,
      action: () => offerDeletedTaskRestore(ids, groupSnapshot)
    });
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    toast("Не вдалося видалити завдання");
  }
  if (!upcoming.screen.hidden) {
    rememberUpcomingFeedScroll();
    renderUpcomingWeek();
    renderUpcomingFeed();
  }
}

async function setTaskToday(id, added, { undoOnRemove = false } = {}) {
  const diagnosticOp = diagnostics.start("task.today", { task: id, active: added });
  if (!ensureCurrentDay()) return;
  const task = tasks.find(item => item.id === id);
  if (!task || task.status !== "active") return;
  const date = localDateValue();
  const updated = setTaskAddedToToday(task, date, added);
  if (updated === task) return;
  try {
    await diagnostics.bind(diagnosticOp, taskDb.edit)(updated, task);
    await refresh();
    if (els.editor.dataset.taskId === id) openTaskDetails(updated);
    if (!projectEls.screen.hidden) renderOpenProject();
    if (!added && undoOnRemove) toast(task.dueDate === date ? "Знято ручне додавання" : "Прибрано зі «Сьогодні»", { duration: 3000, action: async () => {
      if (!ensureCurrentDay()) return;
      const current = tasks.find(item => item.id === id);
      if (!current || current.status !== "active" || current.addedToTodayDate) return;
      try {
        await diagnostics.bind(diagnosticOp, taskDb.edit)(setTaskAddedToToday(current, date, true), current);
        await refresh();
        if (!projectEls.screen.hidden) renderOpenProject();
        toast(task.dueDate === date ? "Ручне додавання відновлено" : "Повернуто до «Сьогодні»");
      } catch (_error) { diagnostics.error(diagnosticOp, _error); toast("Не вдалося скасувати дію"); }
    } });
    else toast(added ? "Додано до «Сьогодні»" : "Ручне додавання знято");
  } catch (_error) { diagnostics.error(diagnosticOp, _error); toast("Не вдалося змінити «Сьогодні»"); }
}
async function toggleSelectedTasksToday(button, records) {
  if (!ensureCurrentDay()) return;
  const date = localDateValue();
  const selected = selectedTasksForToday(records, selectedTaskIds);
  const added = selected.some(task => task.addedToTodayDate !== date);
  const updated = selected.map(task => setTaskAddedToToday(task, date, added))
    .filter((task, index) => task !== selected[index]);
  if (!updated.length) return;
  const diagnosticOp = diagnostics.start("task.today", { active: added, count: updated.length });
  button.disabled = true;
  try {
    await diagnostics.bind(diagnosticOp, taskDb.editMany)(updated, tasks);
    await refresh();
    if (!projectEls.screen.hidden) renderOpenProject();
    toast(added ? "Додано до «Сьогодні»" : "Ручне додавання знято");
  } catch (error) {
    diagnostics.error(diagnosticOp, error);
    button.disabled = false;
    toast("Не вдалося змінити «Сьогодні»");
  }
}

function swipeTaskToday(id) {
  const task = tasks.find(item => item.id === id);
  if (!task) return;
  return setTaskToday(id, task.addedToTodayDate !== localDateValue(), { undoOnRemove: true });
}

const completingTasks = new Set();
async function completeTask(task, changes = {}, toggle, options = {}) {
  if (!task || completingTasks.has(task.id)) return;
  completingTasks.add(task.id);
  try {
    if (toggle) toggle.disabled = true;
    const fade = await startCompletionFeedback(toggle);
    try {
      await commitTaskCompletion(task, changes, toggle, options);
    } finally {
      fade?.cancel();
    }
  } finally {
    completingTasks.delete(task.id);
  }
}

async function commitTaskCompletion(task, changes, toggle, { skip = false }) {
  const diagnosticOp = diagnostics.start("task.complete", { task: task?.id, list: task?.listId });
  if (!task) return;
  const now = new Date();
  const completedAt = now.toISOString();
  const completionDay = formatLocalDate(now);
  const planDates = [completionDay, nextLocalDate(now)];
  const storesForCompletion = [...TASK_PLACEMENT_STORES, "settings", "projects"];
  let completedTask, successor;
  const planChanges = [];
  try {
    await diagnostics.bind(diagnosticOp, readwriteSnapshot)(storesForCompletion, (data, stores) => {
      if (completionDay !== localDateValue()) throw new Error("Настала нова доба");
      const latest = data.tasks.find(item => item.id === task.id);
      if (latest?.status !== "active") throw new Error("Завдання вже змінилося");
      completedTask = { ...latest, ...changes, status: "completed", completedAt, updatedAt: completedAt };
      if (completedTask.recurrence && latest.updatedAt !== task.updatedAt) {
        throw new Error("Завдання вже змінилося");
      }
      if (completedTask.recurrence) {
        successor = recurringSuccessor(completedTask, completionDay, completedAt, data.tasks, skip);
      }
      const after = data.tasks.map(record => record.id === task.id ? completedTask : record);
      if (successor) after.push(successor);
      const remainingTasks = new Map(after.map(record => [record.id, record]));
      for (const date of planDates) {
        const before = data.settings.find(record => record.id === dayPlanId(date));
        if (!before || !isValidDayPlanShape(before)) continue;
        const source = before.groups.find(group => group.taskIds.includes(task.id));
        if (!source && !before.items.some(item => item.type === "task" && item.id === task.id)) continue;
        const today = date === completionDay;
        const visible = visibleTodayLayoutTasks(date, after, data.projects);
        const carried = today && carryTodayProjectGroup(before, data.tasks, completedTask, date, data.projects);
        const next = normalizeDayPlan(carried || before, visible, date);
        if (today && !skip && source?.finishMinutes) {
          const remaining = next?.groups.find(group => group.id === source.id);
          if (remaining) {
            const finish = groupFinishMinutes(now, groupDuration(remaining.taskIds, remainingTasks));
            if (finish === null) delete remaining.finishMinutes;
            else remaining.finishMinutes = finish;
          }
        }
        const saved = writeDayPlan(stores.settings, before, next, date);
        planChanges.push({ before, saved });
      }
      if (completedTask.recurrence) {
        if (successor) stores.tasks.add(successor);
        if (skip) stores.tasks.delete(task.id);
        else stores.tasks.put({ ...completedTask, recurrence: null });
      } else {
        writeTaskEdits(data, stores.tasks, [completedTask], [latest]);
      }
    });
  } catch (error) {
    diagnostics.error(diagnosticOp, error);
    if (toggle) toggle.disabled = false;
    await refresh();
    toast("Не вдалося виконати завдання. Спробуйте ще раз.");
    return;
  }
  await refresh({ animateTaskReflow: Boolean(toggle?.closest(".swipe-row")), diagnosticOp, diagnosticTask: task.id });
  toast(skip ? "Цей раз пропущено" : "Виконано", {
    duration: 3000,
    action: async () => {
      const restored = { ...completedTask, status: "active", completedAt: null, updatedAt: new Date().toISOString() };
      try {
        await diagnostics.bind(diagnosticOp, readwriteSnapshot)([...TASK_PLACEMENT_STORES, "settings"], (data, stores) => {
          const latest = data.tasks.find(item => item.id === task.id);
          const currentSuccessor = successor && data.tasks.find(item => item.id === successor.id);
          const canUndo = skip ? !latest : latest?.status === "completed" && latest.completedAt === completedAt;
          if (!canUndo) {
            throw new Error("Завдання вже змінилося");
          }
          if (completedTask.recurrence) {
            if ((!skip && latest.updatedAt !== completedAt) ||
                (successor && currentSuccessor?.updatedAt !== successor.updatedAt)) {
              throw new Error("Завдання вже змінилося");
            }
            if (successor) stores.tasks.delete(successor.id);
            stores.tasks.put(restored);
          } else {
            writeTaskEdits(data, stores.tasks, [restored], [completedTask]);
          }
          if (completionDay !== localDateValue()) return;
          for (const { before, saved } of planChanges) {
            const current = data.settings.find(record => record.id === before.id);
            if (sameDayPlan(current, saved) && current?.updatedAt === saved?.updatedAt) {
              writeDayPlan(stores.settings, current, before, before.date);
            }
          }
        });
      } catch (error) {
        diagnostics.error(diagnosticOp, error);
        toast("Не вдалося скасувати: завдання вже змінилося");
        return;
      }
      await refresh();
      toast("Виконання скасовано");
    }
  });
}

