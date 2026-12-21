function closeTaskProjectDropdown({ returnFocus = false } = {}) {
  els.taskProjectOptions.hidden = true;
  els.taskProjectTrigger.setAttribute("aria-expanded", "false");
  if (returnFocus) els.taskProjectTrigger.focus({ preventScroll: true });
}

function createTaskProjectOption(project) {
  const option = document.createElement("button");
  option.type = "button";
  option.className = "list-dropdown-option";
  option.dataset.projectId = project.id;
  const icon = document.createElement("span");
  icon.className = "projects-icon";
  icon.setAttribute("aria-hidden", "true");
  const title = document.createElement("span");
  title.textContent = project.title;
  option.append(icon, title);
  return option;
}

async function persistTaskProjectMove(task, projectId) {
  const diagnosticOp = diagnostics.start("task.move_project", { task: task.id, project: projectId });
  const updatedAt = new Date().toISOString();
  const bumped = tasks.filter(item => item.projectId === projectId && item.status === "active")
    .map(item => ({ ...item, projectPosition: (item.projectPosition ?? 0) + 1, updatedAt }));
  await diagnostics.bind(diagnosticOp, taskDb.editMany)([{ ...task, projectId, projectSectionId: null, projectPosition: 0, updatedAt }, ...bumped], tasks);
  await refresh();
  if (!projectEls.screen.hidden) renderOpenProject();
}

els.taskProjectTrigger.addEventListener("click", () => {
  if (!els.taskProjectOptions.hidden) { closeTaskProjectDropdown(); return; }
  const currentId = els.taskProjectLink.dataset.projectId;
  const available = projects.filter(project => project.status === "active").sort(compareProjects);
  els.taskProjectOptions.replaceChildren(...available.map(project => {
    const option = createTaskProjectOption(project);
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", String(project.id === currentId));
    option.classList.toggle("is-selected", project.id === currentId);
    return option;
  }));
  if (!available.length) return;
  openPositionedMenu(els.taskProjectOptions, els.taskProjectTrigger);
  els.taskProjectTrigger.setAttribute("aria-expanded", "true");
  focusMenuItem(els.taskProjectOptions);
});
els.taskProjectOptions.addEventListener("keydown", event => {
  if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeTaskProjectDropdown({ returnFocus: true }); }
});
els.taskProjectOptions.addEventListener("click", async event => {
  const option = event.target.closest("[data-project-id]");
  if (!option) return;
  const projectId = option.dataset.projectId;
  closeTaskProjectDropdown({ returnFocus: true });
  const task = tasks.find(item => item.id === els.editor.dataset.taskId);
  if (!task || task.status !== "active" || task.projectId === projectId || !projects.some(project => project.id === projectId && project.status === "active")) return;
  if (!els.input.value.trim()) { toast("Введіть назву завдання"); els.input.focus(); return; }
  els.taskProjectTrigger.disabled = true;
  try {
    if (!await saveOpenTask()) return;
    const current = tasks.find(item => item.id === task.id);
    await persistTaskProjectMove(current, projectId);
    openTaskDetails(tasks.find(item => item.id === task.id));
    toast("Проєкт завдання змінено");
  } catch (_error) {
    toast("Не вдалося змінити проєкт завдання");
  } finally {
    els.taskProjectTrigger.disabled = false;
  }
});

function closeTaskAttachDialog() {
  els.taskAttachProjectOptions.hidden = true;
  els.taskAttachProjectTrigger.setAttribute("aria-expanded", "false");
  els.taskAttachDialogBackdrop.hidden = true;
  els.taskAttachProject.focus();
}

els.taskAttachProject.addEventListener("click", () => {
  const groups = groupOverviewProjects(projects.filter(project => project.status === "active"), projectOverviewSections);
  const available = [...groups.values()].flat();
  els.taskAttachProjectOptions.replaceChildren(...available.map(project => {
    const option = document.createElement("button");
    option.type = "button";
    option.dataset.projectId = project.id;
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", String(project.id === available[0].id));
    const icon = document.createElement("span");
    icon.className = "projects-icon";
    icon.setAttribute("aria-hidden", "true");
    const title = document.createElement("span");
    title.textContent = project.title;
    option.append(icon, title);
    return option;
  }));
  if (!available.length) return;
  els.taskAttachProjectTrigger.dataset.projectId = available[0].id;
  els.taskAttachProjectValue.textContent = available[0].title;
  els.taskAttachProjectOptions.hidden = true;
  els.taskAttachProjectTrigger.setAttribute("aria-expanded", "false");
  els.taskAttachDialogBackdrop.hidden = false;
  requestAnimationFrame(() => els.taskAttachProjectTrigger.focus());
});
els.taskAttachProjectTrigger.addEventListener("click", () => {
  const open = els.taskAttachProjectOptions.hidden;
  if (open) openPositionedMenu(els.taskAttachProjectOptions, els.taskAttachProjectTrigger);
  else els.taskAttachProjectOptions.hidden = true;
  els.taskAttachProjectTrigger.setAttribute("aria-expanded", String(open));
  if (open) els.taskAttachProjectOptions.querySelector(`[data-project-id="${CSS.escape(els.taskAttachProjectTrigger.dataset.projectId)}"]`)?.focus();
});
els.taskAttachProjectOptions.addEventListener("click", event => {
  const option = event.target.closest("[data-project-id]");
  if (!option) return;
  els.taskAttachProjectTrigger.dataset.projectId = option.dataset.projectId;
  els.taskAttachProjectValue.textContent = option.textContent;
  els.taskAttachProjectOptions.querySelectorAll("[data-project-id]").forEach(item => item.setAttribute("aria-selected", String(item === option)));
  els.taskAttachProjectOptions.hidden = true;
  els.taskAttachProjectTrigger.setAttribute("aria-expanded", "false");
  els.taskAttachProjectTrigger.focus();
});
els.taskAttachProjectOptions.addEventListener("keydown", event => {
  const options = [...els.taskAttachProjectOptions.querySelectorAll("[data-project-id]")];
  const index = options.indexOf(document.activeElement);
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    els.taskAttachProjectOptions.hidden = true;
    els.taskAttachProjectTrigger.setAttribute("aria-expanded", "false");
    els.taskAttachProjectTrigger.focus();
  } else if (["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) {
    event.preventDefault();
    const next = event.key === "Home" ? 0 : event.key === "End" ? options.length - 1
      : (index + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
    options[next]?.focus();
  }
});
els.taskAttachCancel.addEventListener("click", closeTaskAttachDialog);
els.taskAttachDialogBackdrop.addEventListener("click", event => {
  if (event.target === els.taskAttachDialogBackdrop) closeTaskAttachDialog();
});
els.taskAttachDialog.addEventListener("keydown", event => {
  if (event.key === "Escape") { event.preventDefault(); closeTaskAttachDialog(); }
});
els.taskAttachConfirm.addEventListener("click", async () => {
  const task = tasks.find(item => item.id === els.editor.dataset.taskId);
  const projectId = els.taskAttachProjectTrigger.dataset.projectId;
  if (!task) {
    const project = projects.find(item => item.id === projectId && item.status === "active");
    if (!project) return;
    els.editor.dataset.pendingProjectId = project.id;
    els.taskAttachProject.querySelector("span:last-child").textContent = `Проєкт: ${project.title}`;
    closeTaskAttachDialog();
    return;
  }
  if (!task || task.status !== "active" || task.projectId || hasSavedProjectContent(task) || !projects.some(project => project.id === projectId && project.status === "active")) return;
  if (!els.input.value.trim()) { closeTaskAttachDialog(); els.input.focus(); return; }
  els.taskAttachConfirm.disabled = true;
  try {
    if (!await saveOpenTask()) return;
    const current = tasks.find(item => item.id === task.id);
    await persistTaskProjectMove(current, projectId);
    closeTaskAttachDialog();
    openTaskDetails(tasks.find(item => item.id === task.id));
    toast("Завдання додано до проєкту");
  } catch (_error) {
    toast("Не вдалося додати завдання до проєкту");
  } finally {
    els.taskAttachConfirm.disabled = false;
  }
});

els.taskConvertProject.addEventListener("click", convertOpenTaskToProject);
els.taskDetachProject.addEventListener("click", openTaskDetachDialog);
els.taskDetachCancel.addEventListener("click", closeTaskDetachDialog);
els.taskDetachConfirm.addEventListener("click", confirmTaskDetachChoice);
els.taskDetachDialogBackdrop.addEventListener("click", event => {
  if (event.target === els.taskDetachDialogBackdrop) closeTaskDetachDialog();
});
els.taskDetachDialog.addEventListener("keydown", event => {
  if (event.key === "Escape") { event.preventDefault(); closeTaskDetachDialog(); }
});

const requestDateTaskRedraw = enableTaskGestures({
  canRedraw: () => !isTodayGroupBusy(),
  onDelete: deleteTask,
  onAddToday: swipeTaskToday,
  canAddToday: id => tasks.some(task => task.id === id && task.status === "active"),
  isSelectionMode: () => selectedTaskIds.size > 0,
  isSelected: id => selectedTaskIds.has(id),
  onLongPress: selectTask,
  onSelectOnly: selectTask,
  getSelectedIds: () => new Set(selectedTaskIds),
  onReorder: reorderSelectedTasks,
  canDragRow: row => activeList()?.kind === "regular" && sections.some(section => section.listId === activeListId)
    ? row.parentElement === els.list || Boolean(row.parentElement?.classList.contains("list-section-tasks"))
    : isDayList() && todayLayout?.groups?.length
    ? row.parentElement === els.list || Boolean(row.parentElement?.classList.contains("today-group-tasks"))
    : row.parentElement === els.list,
  sectionDragEnabled: () => activeList()?.kind === "regular" && sections.some(section => section.listId === activeListId),
  dayGroupDragEnabled: () => isDayList() && Boolean(todayLayout?.groups?.length)
});
enableTaskGestures({
  container: upcoming.feed,
  swipeOnly: true,
  onDelete: id => deleteTask(id, { preserveDayGroups: true }),
  canAddToday: () => false,
  isSelectionMode: () => selectedTaskIds.size > 0
});
const isTodayGroupBusy = enableGroupReordering({ container: els.list, isSelected: id => selectedTodayGroupIds.has(id), onSelect: selectTodayGroup, onReorder: reorderSelectedTodayGroup,
  onRelease: () => requestDateTaskRedraw() });
let appServiceWorkerRegistration = null;
let lastAppUpdateCheck = 0;

function checkForAppUpdate() {
  if (!appServiceWorkerRegistration || typeof appServiceWorkerRegistration.update !== "function") return;
  if (Date.now() - lastAppUpdateCheck < 30000) return;
  lastAppUpdateCheck = Date.now();
  appServiceWorkerRegistration.update().catch(() => {});
}

async function manuallyCheckForAppUpdate() {
  if (els.checkAppUpdate.disabled) return;
  if (!("serviceWorker" in navigator)) { toast("Перевірка оновлень недоступна в цьому браузері"); return; }
  if (!document.getElementById("app-update").hidden) { toast("Оновлення готове — натисніть «Оновити»"); return; }
  els.checkAppUpdate.disabled = true;
  els.checkAppUpdate.textContent = "Перевіряю…";
  try {
    const registration = appServiceWorkerRegistration || await navigator.serviceWorker.register("./service-worker.js", { updateViaCache: "none" });
    appServiceWorkerRegistration = registration;
    let updateFound = false;
    registration.addEventListener?.("updatefound", () => { updateFound = true; }, { once: true });
    const previousController = navigator.serviceWorker.controller;
    await registration.update();
    lastAppUpdateCheck = Date.now();
    const ready = !document.getElementById("app-update").hidden || navigator.serviceWorker.controller !== previousController;
    toast(ready ? "Оновлення готове — натисніть «Оновити»" : updateFound || registration.installing || registration.waiting
      ? "Оновлення знайдено — дочекайтеся кнопки «Оновити»" : "У вас найновіша версія");
  } catch (_error) { toast("Не вдалося перевірити оновлення. Перевірте з’єднання"); }
  finally {
    els.checkAppUpdate.disabled = false;
    els.checkAppUpdate.textContent = "Перевірити оновлення";
  }
}

let versionTapAnimation;
els.checkAppUpdate.parentElement.addEventListener("click", ({ target }) => {
  const item = target.closest("button, span");
  if (!item || motionReduced.matches) return;
  versionTapAnimation?.cancel();
  versionTapAnimation = item.animate(
    [{ scale: 1 }, { scale: 0.94, offset: 0.28 }, { scale: 1.04, offset: 0.66 }, { scale: 1 }],
    { duration: 320, easing: "ease-out" }
  );
}, { capture: true });

els.checkAppUpdate.addEventListener("click", manuallyCheckForAppUpdate);

if ("serviceWorker" in navigator) {
  let hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadController) document.getElementById("app-update").hidden = false;
    hadController = true;
  });
  document.getElementById("app-update-reload").addEventListener("click", () => window.location.reload());
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js", { updateViaCache: "none" })
      .then(registration => { appServiceWorkerRegistration = registration; })
      .catch(() => {});
  });
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) { checkForDateChange(); checkForAppUpdate(); void inspectTrash(); }
});
window.addEventListener("focus", () => { checkForDateChange(); checkForAppUpdate(); void inspectTrash(); });
systemThemeQuery.addEventListener("change", () => { if (useSystemTheme) renderAppearanceSettings(); });
// Android Back traverses real views. Keep browser history limited to this session's UI states.
let mobileNavSession = null;
let mobileNavEntries = [];
let mobileNavIndex = 0;
let mobileNavApplying = false;
let mobileNavTimer = null;

