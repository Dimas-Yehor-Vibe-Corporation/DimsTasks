function completedWeekBounds(offset = completedWeekOffset) {
  const end = new Date();
  end.setHours(0, 0, 0, 0);
  end.setDate(end.getDate() + 1 - offset * 7);
  const start = new Date(end);
  start.setDate(start.getDate() - 7);
  return { start, end };
}

function completedTaskMeta(task) {
  const list = lists.find(item => item.id === task.listId);
  const project = projects.find(item => item.id === task.projectId);
  const when = new Intl.DateTimeFormat("uk-UA", { dateStyle: "long", timeStyle: "short" }).format(new Date(task.completedAt));
  return `Список: ${list?.title || "Нові"}${project ? ` · Проєкт: ${project.title}` : ""} · Завершено: ${when}`;
}

function renderCompletedTasks() {
  if (els.completedTasksScreen.hidden) return;
  const { start, end } = completedWeekBounds();
  const entries = completedTasksInRange(tasks, start, end);
  const today = localDateValue();
  const format = new Intl.DateTimeFormat("uk-UA", { day: "numeric", month: "short" });
  const last = new Date(end);
  last.setDate(last.getDate() - 1);
  els.completedTasksRange.textContent = `${format.format(start)} – ${format.format(last)}`;
  els.completedTasksRange.dataset.dateTone = localDateValue(last) < today ? "overdue" : "";
  els.completedTasksNewer.hidden = completedWeekOffset === 0;
  els.completedTasksOlder.hidden = !tasks.some(task => task.status === "completed" && task.completedAt && new Date(task.completedAt) < start);
  els.completedTasksEmpty.hidden = entries.length > 0;
  els.completedTasksList.replaceChildren();
  let previousDay = "";
  for (const task of entries) {
    const day = localDateValue(new Date(task.completedAt));
    if (day !== previousDay) {
      const heading = document.createElement("h3");
      heading.className = "completed-tasks-day";
      if (day < today) heading.dataset.dateTone = "overdue";
      heading.textContent = new Intl.DateTimeFormat("uk-UA", { weekday: "long", day: "numeric", month: "long" }).format(new Date(task.completedAt));
      els.completedTasksList.append(heading);
      previousDay = day;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = "completed-task-row";
    button.dataset.taskId = task.id;
    const title = document.createElement("strong");
    title.textContent = task.title;
    const meta = document.createElement("small");
    meta.textContent = completedTaskMeta(task);
    button.append(title, meta);
    els.completedTasksList.append(button);
  }
  if (completedDetailId) {
    const task = tasks.find(item => item.id === completedDetailId && item.status === "completed");
    if (task) {
      els.completedTaskDetailTitle.textContent = task.title;
      els.completedTaskDetailMeta.textContent = completedTaskMeta(task);
      els.completedTaskDetailDescription.replaceChildren(richMarkdownFragment(task.description || ""));
      els.completedTaskDetailDescription.hidden = !task.description;
    } else completedDetailId = null;
  }
  els.completedTasksOverview.hidden = Boolean(completedDetailId);
  els.completedTaskDetail.hidden = !completedDetailId;
}

function openCompletedTasks() {
  diagnostics.start("navigation.completed");
  completedWeekOffset = 0;
  completedDetailId = null;
  els.completedTasksScreen.hidden = false;
  document.body.classList.add("completed-tasks-open");
  renderCompletedTasks();
  if (!mobileNavigationEnabled()) history.pushState({ completedTasks: true }, "");
  els.completedTasksClose.focus({ preventScroll: true });
}

function closeCompletedTasks({ fromHistory = false } = {}) {
  if (els.completedTasksScreen.hidden) return;
  els.completedTasksScreen.hidden = true;
  document.body.classList.remove("completed-tasks-open");
  completedDetailId = null;
  els.completedTasksOpen.focus({ preventScroll: true });
  if (!mobileNavigationEnabled() && !fromHistory && history.state?.completedTasks) {
    skipCompletedPopstate = true;
    history.back();
  }
}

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
