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

function renderAppearanceSettings() {
  const theme = useSystemTheme ? (systemThemeQuery.matches ? "dark" : "light") : manualTheme;
  applyTheme(theme, { manualTheme, useSystemTheme });
}

async function loadAppearanceSettings() {
  const appearance = await settingsDb.appearance();
  manualTheme = appearance.theme;
  useSystemTheme = appearance.useSystemTheme;
  renderOpenProps(appearance.accentPalette);
  renderInterfaceAccent(appearance.interfaceAccent);
  renderAppearanceSettings();
}
function clearPreparedBackupDownload() {
  if (!els.backupDownloadLink?.href) return;
  const url = els.backupDownloadLink.href;
  els.backupDownloadLink.removeAttribute("href");
  els.backupDownloadLink.removeAttribute("download");
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
const todayList = { id: TODAY_LIST_ID, title: "Сьогодні", kind: "today" };
const tomorrowList = { id: TOMORROW_LIST_ID, title: "Завтра", kind: "today" };
function isDayList(id = activeListId) { return id === TODAY_LIST_ID || id === TOMORROW_LIST_ID; }
function activePlanDate(listId = activeListId) { return listId === TOMORROW_LIST_ID ? nextLocalDate() : localDateValue(); }
function ensureCurrentDay() {
  if (localDateValue() === currentLocalDate && !dayChangePending) return true;
  showDayChangePrompt();
  return false;
}
function showDayChangePrompt() {
  dayChangePending = true;
  closeReminderDialogs();
  els.dayChangeBackdrop.hidden = false;
  els.dayChangeConfirm.focus({ preventScroll: true });
}

function activeList() {
  if (activeListId === TODAY_LIST_ID) return todayList;
  if (activeListId === TOMORROW_LIST_ID) return tomorrowList;
  return lists.find(list => list.id === activeListId) || lists.find(list => list.kind === "inbox");
}

function visibleTasks() {
  if (isDayList()) {
    const date = activePlanDate();
    return visibleProjectTasks(tasks, projects).filter(task => isTaskInDayPlan(task, date, localDateValue())).sort(compareDayTasks);
  }
  return visibleListTasks(tasks, activeListId, projects).sort(compareTasks);
}

function renderCurrentTasks() {
  if (!isDayList() || todayLayout?.date !== activePlanDate()) selectedTodayGroupIds = new Set();
  else selectedTodayGroupIds = new Set([...selectedTodayGroupIds].filter(id =>
    todayLayout.groups.some(group => group.id === id && group.collapsed)));
  const rendered = visibleTasks();
  renderTasks(rendered, selectedTaskIds, lists, projects, activeList(),
    isDayList() && todayLayout?.date === activePlanDate() ? todayLayout : null, selectedTodayGroupIds,
    sections);
  syncListSectionSelection();
  updateMainMenuTaskCounts(tasks, lists);
  renderProjects();
  els.daySwitch.hidden = !isDayList();
  els.daySwitch.textContent = activeListId === TOMORROW_LIST_ID ? "← Сьогодні" : "Завтра →";
  renderReminderViews();
  renderAttentionViews();
  queueAttentionCheck();
  return rendered;
}

function renderListNavigation() {
  const current = activeList();
  if (!current) return;
  setActiveListUI(current);
  renderListMenu();
}

function clearArchivedListSelection() {
  const size = selectedListIds.size;
  for (const list of lists) {
    if (isListArchived(list)) selectedListIds.delete(list.id);
  }
  return selectedListIds.size !== size;
}

function updateDesktopListSelection(container) {
  document.querySelector("#desktop-list-selection").hidden = selectedListIds.size === 0;
  document.querySelector("#desktop-list-selection-count").textContent = `Вибрано: ${selectedListIds.size}`;
  container.classList.toggle("selection-mode", selectedListIds.size > 0);
}

function updateArchiveListSelection(expanded) {
  if (expanded || !clearArchivedListSelection()) return;
  const desktopLists = document.querySelector("#desktop-nav-lists");
  syncConversionMenu("list", selectedListIds.size > 0);
  updateMainMenuListSelection(selectedListIds.size);
  updateDesktopListSelection(desktopLists);
  for (const container of [els.mainMenuLists, desktopLists]) {
    for (const row of container.querySelectorAll('[data-list-archived="true"].selected')) {
      row.classList.remove("selected");
      row.setAttribute("aria-selected", "false");
    }
  }
}

function renderListMenu() {
  syncConversionMenu("list", selectedListIds.size > 0);
  const inboxIndex = lists.findIndex(list => list.kind === "inbox");
  const menuLists = lists.slice();
  menuLists.splice(inboxIndex < 0 ? 0 : inboxIndex + 1, 0, todayList);
  renderMainMenuLists(menuLists, activeListId, selectedListIds, tasks);
  const desktopLists = document.querySelector("#desktop-nav-lists");
  updateDesktopListSelection(desktopLists);
  const counts = taskCountsByList(tasks);
  desktopLists.replaceChildren(...groupedListRows(lists.filter(list => list.kind === "regular"), list => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "nav-item desktop-list-item";
    button.dataset.listId = list.id;
    button.dataset.listKind = list.kind;
    button.dataset.listArchived = String(isListArchived(list));
    button.classList.toggle("active", list.id === activeListId && !els.shell.classList.contains("projects-mode"));
    button.classList.toggle("selected", selectedListIds.has(list.id));
    button.setAttribute("aria-selected", String(selectedListIds.has(list.id)));
    if (button.classList.contains("active")) button.setAttribute("aria-current", "page");
    const icon = document.createElement("span");
    icon.className = "nav-icon-field";
    icon.setAttribute("aria-hidden", "true");
    const glyph = document.createElement("span");
    setListGlyph(glyph, list);
    icon.append(glyph);
    const label = document.createElement("span");
    label.className = "desktop-list-label";
    label.textContent = displayListTitle(list);
    const count = document.createElement("span");
    count.className = "desktop-list-count";
    count.textContent = String(counts.get(list.id) || 0);
    count.setAttribute("aria-label", `Завдань: ${count.textContent}`);
    button.append(icon, label, count);
    return button;
  }, desktopLists, desktopArchive));
  renderTaskListOptions(lists);
}

function playCompletionSound() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;
  try {
    completionAudioContext ||= new AudioContextClass();
    const context = completionAudioContext;
    if (context.state === "suspended") context.resume().catch(() => {});
    const now = context.currentTime;
    [[659.25, 0], [880, 0.09]].forEach(([frequency, offset]) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const start = now + offset;
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.055, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.13);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.14);
    });
  } catch (_error) {
    // Sound is optional: a browser may block audio until it is enabled by the user.
  }
}

async function startCompletionFeedback(toggle) {
  toggle?.classList.add("completing");
  const container = toggle?.closest(".task-card, .task-title-row");
  container?.classList.add("completing");
  container?.closest(".swipe-row")?.classList.add("completing");
  playCompletionSound();
  if (!container?.animate || !container.getClientRects().length || motionReduced.matches) return;
  const effects = [];
  try {
    effects.push(toggle.animate([
      { transform: "scale(.72)" },
      { transform: "scale(1.14)", offset: .52 },
      { transform: "scale(1)" }
    ], motionOptions("toggle", "ease-complete")));
    effects.push(toggle.querySelector("span")?.animate([
      { opacity: 0, transform: "scale(.45) rotate(-18deg)" },
      { opacity: 1, transform: "scale(1) rotate(0)" }
    ], { ...motionOptions("check", "ease-complete"), fill: "backwards",
      delay: motionTime(getComputedStyle(document.documentElement), "check-delay") }));
    const fade = container.animate([
      { opacity: 1, transform: "scale(1)" },
      { opacity: .72, transform: "scale(.994)", offset: .72 },
      { opacity: 0, transform: "scale(.98)" }
    ], { ...motionOptions("complete", "ease-complete"), fill: "forwards" });
    await waitForMotion(fade);
    return fade;
  } finally {
    for (const effect of effects) effect?.cancel();
  }
}

function captureTaskPositions() {
  return new Map([...els.list.querySelectorAll(".today-group, .swipe-row")].map(row => {
    const group = row.classList.contains("today-group") ? null : row.closest(".today-group");
    const top = row.getBoundingClientRect().top - (group?.getBoundingClientRect().top || 0);
    return [row.classList.contains("today-group") ? `group:${row.dataset.groupId}` : `task:${row.dataset.id}`, top];
  }));
}

function animateTaskReflow(previousPositions) {
  if (motionReduced.matches) return;
  for (const row of els.list.querySelectorAll(".today-group, .swipe-row")) {
    const group = row.classList.contains("today-group") ? null : row.closest(".today-group");
    const key = group ? `task:${row.dataset.id}` : row.classList.contains("today-group")
      ? `group:${row.dataset.groupId}` : `task:${row.dataset.id}`;
    const previousTop = previousPositions.get(key);
    if (previousTop === undefined || !row.animate) continue;
    const top = row.getBoundingClientRect().top - (group?.getBoundingClientRect().top || 0);
    const distance = previousTop - top;
    if (Math.abs(distance) < 1) continue;
    row.animate([
      { transform: `translateY(${distance}px)` },
      { transform: "translateY(0)" }
    ], motionOptions("reflow"));
  }
}

async function animateBulkDateChange(selectedIds, previousPositions) {
  animateTaskReflow(previousPositions);
  if (motionReduced.matches) return;
  const animations = [...els.list.children]
    .filter(row => selectedIds.has(row.dataset.id))
    .map(row => row.querySelector(".task-card")?.animate([
      { opacity: .72, transform: "scale(.985)" },
      { opacity: 1, transform: "scale(1)" }
    ], motionOptions("navigation", "ease-swipe")))
    .filter(Boolean);
  await Promise.all(animations.map(animation => waitForMotion(animation)));
}

async function refresh({ animateTaskReflow: shouldAnimateTaskReflow = false, diagnosticOp = null, diagnosticTask = null, deferUpcomingRender = false } = {}) {
  const previousPositions = shouldAnimateTaskReflow ? captureTaskPositions() : null;
  tasks = (await taskDb.all()).sort(compareTasks);
  await syncTodayLayout();
  selectedTaskIds = new Set([...selectedTaskIds].filter(id => tasks.some(task => task.id === id)));
  const rendered = diagnostics.observe(diagnosticOp, renderCurrentTasks);
  if (diagnosticOp) diagnostics.capture("view.observed", diagnosticOp, { list: activeListId,
    count: rendered.length, ...(diagnosticTask && { task: diagnosticTask, present: rendered.some(task => task.id === diagnosticTask) }) });
  renderProjects();
  renderCompletedTasks();
  refreshSearchDialog();
  if (!deferUpcomingRender && !upcoming.screen.hidden) { renderUpcomingWeek(); renderUpcomingFeed(); }
  if (previousPositions) animateTaskReflow(previousPositions);
}

async function loadAndNormalizeTaskOrder() {
  const loaded = await taskDb.all();
  const normalized = normalizeTaskOrder(loaded);
  const changed = normalized.filter((task, index) => task !== loaded[index]);
  if (changed.length) await taskDb.editMany(changed, loaded);
  tasks = normalized.sort(compareTasks);
  await syncTodayLayout();
  renderCurrentTasks();
}

function visibleTodayLayoutTasks(date, records = tasks) {
  return visibleProjectTasks(records, projects).filter(task => isTaskInDayPlan(task, date, localDateValue()))
    .map(task => ({ ...task, todayPosition: null }));
}

async function syncTodayLayout() {
  if (!isDayList()) { todayLayout = null; return null; }
  const date = activePlanDate();
  const screen = activeListId;
  const stored = await settingsDb.todayLayout(date);
  if (!ensureCurrentDay() || screen !== activeListId) return null;
  if (!stored || !isValidDayPlanShape(stored)) {
    todayLayout = null;
    return null;
  }
  const normalized = normalizeDayPlan(stored, visibleTodayLayoutTasks(date), date);
  if (!normalized) {
    todayLayout = null;
    await settingsDb.saveTodayLayout(null, date);
    return null;
  }
  if (JSON.stringify({ date: stored.date, groups: stored.groups, items: stored.items }) !== JSON.stringify(normalized)) {
    await settingsDb.saveTodayLayout(normalized, date);
    if (!ensureCurrentDay() || screen !== activeListId) return null;
  }
  todayLayout = normalized;
  return normalized;
}

async function changeTodayLayout(change) {
  const diagnosticOp = diagnostics.context() || diagnostics.start("day_plan.change");
  if (!ensureCurrentDay()) throw new Error("Настала нова доба");
  const date = activePlanDate();
  await syncTodayLayout();
  if (!ensureCurrentDay() || date !== activePlanDate()) throw new Error("Дата змінилася під час дії");
  const next = change(todayLayout, visibleTodayLayoutTasks(date), date);
  const plan = next || flattenDayPlan(todayLayout, date);
  if (!ensureCurrentDay()) throw new Error("Дата змінилася під час дії");
  await diagnostics.bind(diagnosticOp, settingsDb.saveTodayLayout)(plan, date);
  if (date === activePlanDate() && isDayList()) todayLayout = plan;
  return plan;
}
function flattenDayPlan(layout, date, omitted = new Set()) {
  if (!layout) return null;
  return { date, groups: [], items: layout.items.flatMap(item =>
    item.type === "task" ? [item] : (layout.groups.find(group => group.id === item.id)?.taskIds || []).map(id => ({ type: "task", id })))
    .filter(item => !omitted.has(item.id)) };
}

async function loadLists() {
  lists = (await listDb.all()).sort(compareLists);
  selectedListIds = new Set([...selectedListIds].filter(id => lists.some(list => list.id === id && list.kind === "regular")));
  if (!isDayList() && !lists.some(list => list.id === activeListId)) {
    activeListId = lists.find(list => list.kind === "inbox")?.id || INBOX_LIST_ID;
  }
  renderListNavigation();
}

async function initializeApp({ openStartScreen = false } = {}) {
  await inspectTrash();
  await loadLists();
  sections = await sectionDb.all();
  await settingsDb.migrateTodayLayout();
  await settingsDb.migrateTodayOrder();
  await loadAppearanceSettings();
  listKeywordSettings = await appDb.get("settings", "list-keywords");
  todayDefaultListId = await settingsDb.todayListId() || INBOX_LIST_ID;
  returnOverdueToInbox = await settingsDb.returnOverdueToInbox();
  projectPreview = await settingsDb.projectPreview();
  showCompletedProjects = await settingsDb.showCompletedProjects();
  inboxContinuousAdd = await settingsDb.inboxContinuousAdd();
  taskDescriptionExpanded = await settingsDb.taskDescriptionExpanded();
  searchActiveListsFirst = await settingsDb.searchActiveListsFirst();
  showEarliestGroupTime = await settingsDb.showEarliestGroupTime();
  todayTaskCreationMode = await settingsDb.todayTaskCreationMode();
  reminderDefaultTime = await settingsDb.reminderTime();
  startScreen = await settingsDb.startScreen();
  calendarRangeMode = await settingsDb.calendarRange();
  const archiveExpansion = await settingsDb.listArchiveExpansion();
  mainMenuArchive.expanded = archiveExpansion.mainMenu;
  allListsArchive.expanded = archiveExpansion.allLists;
  applyAllListsColumns(await settingsDb.allListsColumns());
  allListsView.value = await settingsDb.allListsView();
  layoutAllListsColumns();
  listPickerArchive.expanded = archiveExpansion.listPicker;
  const backupNaming = await settingsDb.backupNaming();
  els.backupPrefix.value = backupNaming.prefix;
  backupNextVersion = backupNaming.nextVersion;
  await loadBackupDirectory();
  els.returnOverdueToggle.checked = returnOverdueToInbox;
  els.projectPreviewToggle.checked = projectPreview;
  els.showCompletedProjectsToggle.checked = showCompletedProjects;
  els.inboxContinuousAddToggle.checked = inboxContinuousAdd;
  els.taskDescriptionExpandedToggle.checked = taskDescriptionExpanded;
  els.searchActiveListsFirstToggle.checked = searchActiveListsFirst;
  els.showEarliestGroupTimeToggle.checked = showEarliestGroupTime;
  els.todayTaskCreationSelect.value = todayTaskCreationMode;
  els.startScreenSelect.value = startScreen;
  els.calendarRangeSelect.value = calendarRangeMode;
  await loadAndNormalizeTaskOrder();
  await loadProjects();
  await initializeAttention();
  renderCurrentTasks();
  if (await processOverdueTasks()) renderCurrentTasks();
  if (openStartScreen) applyStartScreen();
}

function applyStartScreen() {
  if (startScreen === "today") openList(TODAY_LIST_ID);
  else if (startScreen === "projects") openProjects();
  else if (startScreen === "overview") openMainMenu();
  else if (startScreen === "upcoming") openUpcoming();
  else openList(INBOX_LIST_ID);
}

function validTodayDefaultListId() {
  return lists.some(list => list.id === todayDefaultListId) ? todayDefaultListId : INBOX_LIST_ID;
}

