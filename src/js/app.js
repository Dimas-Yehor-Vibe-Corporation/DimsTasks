let tasks = [];
let lists = [];
let sections = [];
const selectedListSectionIds = new Set();
let activeListId = INBOX_LIST_ID;
let todayDefaultListId = INBOX_LIST_ID;
let returnOverdueToInbox = false;
let projectPreview = false;
let showCompletedProjects = false;
let inboxContinuousAdd = false;
let taskDescriptionExpanded = true;
let searchActiveListsFirst = true;
let showEarliestGroupTime = true;
let todayTaskCreationMode = "sun";
let startScreen = "inbox";
let manualTheme = "light";
let useSystemTheme = true;
const systemThemeQuery = matchMedia("(prefers-color-scheme: dark)");
let selectedTaskIds = new Set();
let selectedTodayGroupIds = new Set();
let selectedListIds = new Set();
const allListsSearch = document.querySelector("#all-lists-search");
const listSectionVisibility = { mainMenu: false, allLists: false };
for (const key of Object.keys(listSectionVisibility)) {
  try { listSectionVisibility[key] = localStorage.getItem(`dimsTasks.listSections.${key}`) === "true"; } catch {}
}
function menuSectionsExpanded() {
  return listSectionVisibility[isAllLists() ? "allLists" : "mainMenu"];
}
function toggleMenuSections() {
  const key = isAllLists() ? "allLists" : "mainMenu";
  listSectionVisibility[key] = !listSectionVisibility[key];
  try { localStorage.setItem(`dimsTasks.listSections.${key}`, String(listSectionVisibility[key])); } catch {}
  renderListMenu();
}
const activeListVisibility = { mainMenu: true, allLists: true };
for (const key of Object.keys(activeListVisibility)) {
  try { activeListVisibility[key] = localStorage.getItem(`dimsTasks.activeLists.${key}`) !== "false"; } catch {}
}
function activeMenuListsExpanded() {
  return allListsFiltered() || activeListVisibility[isAllLists() ? "allLists" : "mainMenu"];
}
function rememberActiveMenuLists(expanded) {
  const key = isAllLists() ? "allLists" : "mainMenu";
  activeListVisibility[key] = expanded;
  try { localStorage.setItem(`dimsTasks.activeLists.${key}`, String(expanded)); } catch {}
}
const allListsArchive = { expanded: false, preference: "allListsArchiveExpanded", onToggle: updateArchiveListSelection };
const allListsSearchArchive = { expanded: true, onToggle: updateArchiveListSelection };
let allListsScroll = 0;
function isAllLists() { return els.mainMenu.classList.contains("all-lists"); }
function allListsFiltered() { return isAllLists() && Boolean(allListsSearch.value.trim()); }
const mainMenuArchive = { expanded: false, preference: "mainMenuArchiveExpanded", onToggle: updateArchiveListSelection };
const desktopArchive = { expanded: false, onToggle: updateArchiveListSelection };
const listPickerArchive = { expanded: false, preference: "listPickerArchiveExpanded" };
let completionAudioContext;
let editingSelectedTaskDates = false;
let editingProjectDate = false;
let currentLocalDate = localDateValue();
let todayLayout = null;
let dayChangePending = false;
let currentLocalMinute = localTimeValue();
let overdueProcessing;
let dateChangeTimer;
let listEditorOpenFrame;
let pendingBackup = null;
let backupBusy = false;
let backupImportPending = false;
let backupNextVersion = 1;
let backupDirectoryHandle = null;
let completedWeekOffset = 0;
let completedDetailId = null;
let skipCompletedPopstate = false;
let pendingTaskRestore = null;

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
  todayDefaultListId = await settingsDb.todayListId() || INBOX_LIST_ID;
  returnOverdueToInbox = await settingsDb.returnOverdueToInbox();
  projectPreview = await settingsDb.projectPreview();
  showCompletedProjects = await settingsDb.showCompletedProjects();
  inboxContinuousAdd = await settingsDb.inboxContinuousAdd();
  taskDescriptionExpanded = await settingsDb.taskDescriptionExpanded();
  searchActiveListsFirst = await settingsDb.searchActiveListsFirst();
  showEarliestGroupTime = await settingsDb.showEarliestGroupTime();
  todayTaskCreationMode = await settingsDb.todayTaskCreationMode();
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

function clearBackupSelection() {
  pendingBackup = null;
  els.backupFile.value = "";
  els.backupPreview.hidden = true;
  els.backupFileList.hidden = true;
  els.backupFileList.replaceChildren();
}

function openBackupDirectoryDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("dims-tasks-local-files", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("handles");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function storedBackupDirectory(value) {
  const db = await openBackupDirectoryDb();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction("handles", value === undefined ? "readonly" : "readwrite");
      const request = value === undefined
        ? transaction.objectStore("handles").get("backup-directory")
        : transaction.objectStore("handles").put(value, "backup-directory");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      transaction.onerror = () => reject(transaction.error);
    });
  } finally { db.close(); }
}

function showBackupDirectory() {
  const supported = typeof window.showDirectoryPicker === "function";
  els.backupFolderChoose.hidden = !supported;
  els.backupLatest.closest("label").hidden = !supported;
  els.backupFolderName.hidden = !supported || !backupDirectoryHandle;
  if (backupDirectoryHandle) els.backupFolderName.textContent = `Папка: ${backupDirectoryHandle.name}`;
}

async function loadBackupDirectory() {
  if (typeof window.showDirectoryPicker !== "function") {
    showBackupDirectory();
    return;
  }
  try { backupDirectoryHandle = await storedBackupDirectory(); }
  catch (_error) { backupDirectoryHandle = null; }
  showBackupDirectory();
}

async function pickBackupDirectory(mode = "readwrite") {
  const options = { mode, id: "dimstasks-backups" };
  if (backupDirectoryHandle) options.startIn = backupDirectoryHandle;
  const handle = await window.showDirectoryPicker(options);
  backupDirectoryHandle = handle;
  showBackupDirectory();
  try { await storedBackupDirectory(handle); }
  catch (_error) { els.backupStatus.textContent = "Папку відкрито, але її не вдалося запам’ятати для наступного запуску."; }
  return handle;
}

async function writeBackupToDirectory(handle, fileName, blob) {
  const baseName = fileName.slice(0, -5);
  let selectedName = fileName;
  let suffix = 2;
  while (true) {
    try { await handle.getFileHandle(selectedName); }
    catch (error) {
      if (error.name === "NotFoundError") break;
      throw error;
    }
    selectedName = `${baseName} (${suffix++}).json`;
  }
  const file = await handle.getFileHandle(selectedName, { create: true });
  const writable = await file.createWritable();
  try {
    await writable.write(blob);
    await writable.close();
  } catch (error) {
    try { await writable.abort(); } catch (_ignored) { /* Keep the original write error. */ }
    throw error;
  }
  return selectedName;
}

async function importFromBackupDirectory() {
  const diagnosticOp = diagnostics.start("backup.pick");
  if (backupBusy || backupImportPending) return;
  if (typeof window.showDirectoryPicker !== "function") {
    els.backupFile.click();
    return;
  }
  backupImportPending = true;
  let ownsBackupBusy = false;
  clearBackupSelection();
  els.backupStatus.textContent = "Відкриваємо папку бекапів… Перевірте діалог вибору папки браузера.";
  try {
    const handle = await pickBackupDirectory("read");
    if (backupBusy) {
      els.backupStatus.textContent = "Зачекайте завершення експорту та повторіть імпорт.";
      return;
    }
    backupBusy = true;
    ownsBackupBusy = true;
    els.backupStatus.textContent = "Пошук бекапів у папці…";
    const files = [];
    for await (const entry of handle.values()) {
      if (entry.kind !== "file" || !entry.name.toLowerCase().endsWith(".json")) continue;
      try { files.push({ file: await entry.getFile(), entry }); }
      catch (_error) { diagnostics.error(diagnosticOp, _error); /* A file may disappear while Syncthing updates the folder. */ }
    }
    if (!files.length) {
      els.backupStatus.textContent = "У вибраній папці немає JSON-файлів.";
      return;
    }
    if (els.backupLatest.checked) {
      let newest = null;
      for (const item of files) {
        try {
          const parsed = await readBackup(item.file);
          const time = parsed.exportedAt ? Date.parse(parsed.exportedAt) : item.file.lastModified;
          if (!newest || time > newest.time) newest = { ...item, time };
        } catch (_error) { diagnostics.error(diagnosticOp, _error); /* Ignore unrelated or damaged JSON files. */ }
      }
      if (!newest) {
        els.backupStatus.textContent = "У папці немає придатних бекапів DimsTasks.";
        return;
      }
      await chooseBackup(newest.file);
    } else {
      files.sort((a, b) => b.file.lastModified - a.file.lastModified || a.file.name.localeCompare(b.file.name));
      for (const item of files) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = item.file.name;
        button.addEventListener("click", () => chooseBackup(item.file));
        els.backupFileList.append(button);
      }
      els.backupFileList.hidden = false;
      els.backupStatus.textContent = "Оберіть файл із папки бекапів.";
    }
  } catch (error) { diagnostics.error(diagnosticOp, error);
    els.backupStatus.textContent = error.name === "AbortError" ? "Вибір папки скасовано." : error.message || "Не вдалося відкрити папку бекапів.";
  } finally { if (ownsBackupBusy) backupBusy = false; backupImportPending = false; }
}

function backupSummary(data) {
  const counts = backupCounts(data);
  return `${counts.tasks} завдань, ${counts.projects} проєктів, ${counts.lists} списків, ${counts.sections} секцій, ${counts.settings} налаштувань, записів у кошику — ${counts.trash}`;
}

async function chooseBackup(file) {
  const diagnosticOp = diagnostics.start("backup.validate");
  clearBackupSelection();
  if (!file) return;
  els.backupStatus.textContent = "Перевірка файлу…";
  try {
    const parsed = await readBackup(file);
    pendingBackup = parsed;
    diagnostics.capture("backup.validated", diagnosticOp, { count: parsed.data.tasks.length });
    const date = parsed.exportedAt ? new Date(parsed.exportedAt).toLocaleString("uk-UA") : "дата невідома";
    els.backupSummary.textContent = `${file.name}. Копія від ${date}. ${backupSummary(parsed.data)}. Формат ${parsed.formatVersion}.`;
    els.backupPreview.hidden = false;
    els.backupStatus.textContent = "Файл перевірено. Оберіть спосіб відновлення.";
  } catch (error) {
    diagnostics.capture("operation.rejected", diagnosticOp);
    diagnostics.error(diagnosticOp, error, "validation");
    els.backupStatus.textContent = error.message || "Не вдалося перевірити файл";
  }
}

async function applyBackup(mode) {
  const diagnosticOp = diagnostics.start("backup.import", { method: mode });
  if (!pendingBackup || backupBusy) return;
  backupBusy = true;
  els.backupStatus.textContent = "Відновлення даних…";
  try {
    let previous;
    let result = normalizeBackupTodayLayout(pendingBackup.data);
    let report = "Дані замінено";
    if (mode === "merge") {
      const merged = await diagnostics.bind(diagnosticOp, appDb.mergeAll)(result, (local, incoming) => mergeBackupData(completeBackupFields(local), incoming));
      previous = merged.previous;
      result = merged.data;
      report = `Дані злито: додано ${merged.changes.added}, оновлено ${merged.changes.updated}, збережено локальних ${merged.changes.kept}`;
    } else {
      result = preserveBackupNaming(result, await appDb.get("settings", BACKUP_NAMING_SETTINGS_ID));
      previous = await diagnostics.bind(diagnosticOp, appDb.replaceAll)(result);
    }
    clearPreparedBackupDownload();
    clearBackupSelection();
    selectedTaskIds = new Set();
    selectedListIds = new Set();
    selectedProjectIds = new Set();
    activeProjectId = null;
    await initializeApp();
    els.backupStatus.textContent = `${report}. ${backupSummary(result)}.`;
    toast(report, { duration: 3000, action: async () => {
      const undoOp = diagnostics.start("action.undo", { parent: diagnosticOp?.id });
      backupBusy = true;
      try {
        await diagnostics.bind(undoOp, appDb.replaceAll)(previous, placementInventory(result));
        clearPreparedBackupDownload();
        await initializeApp();
        els.backupStatus.textContent = "Імпорт відмінено. Попередні дані відновлено.";
        toast("Імпорт відмінено");
      } catch (error) { diagnostics.error(undoOp, error);
        els.backupStatus.textContent = error.message || "Не вдалося відмінити імпорт";
        toast("Не вдалося відмінити імпорт");
      } finally {
        backupBusy = false;
      }
    } });
  } catch (error) { diagnostics.error(diagnosticOp, error);
    els.backupStatus.textContent = error.message || "Не вдалося відновити дані";
  } finally {
    backupBusy = false;
  }
}

function localTimeValue(date = new Date()) {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

async function processOverdueTasks() {
  if (overdueProcessing) return overdueProcessing;
  overdueProcessing = (async () => {
    const returnedAt = new Date().toISOString();
    const updated = returnOverdueTasksToInbox(tasks, { enabled: returnOverdueToInbox, localDate: localDateValue(), localTime: localTimeValue(), returnedAt });
    const changed = updated.filter((task, index) => task !== tasks[index]);
    if (!changed.length) return false;
    await taskDb.editMany(changed, tasks);
    tasks = updated.sort(compareTasks);
    return true;
  })().finally(() => { overdueProcessing = null; });
  return overdueProcessing;
}

async function refreshDateDependentUI() {
  const today = localDateValue();
  const minute = localTimeValue();
  if (today === currentLocalDate && minute === currentLocalMinute) return;
  const dayChanged = today !== currentLocalDate;
  if (dayChanged) { showDayChangePrompt(); return; }
  currentLocalDate = today;
  currentLocalMinute = minute;
  await processOverdueTasks();
  requestDateTaskRedraw(renderCurrentTasks);
  if (!els.editor.hidden) {
    els.dateLabel.textContent = readableDueDate(els.date.value, els.time.value);
    applyDateTone(els.datePickerOpen, els.date.value, els.time.value);
  }
  if (!els.datePickerBackdrop.hidden) {
    const now = new Date();
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    els.todayWeekday.textContent = weekdayFormatter.format(now);
    els.tomorrowWeekday.textContent = weekdayFormatter.format(tomorrow);
    setPendingDate(pendingDateValue);
  }
}

function scheduleDateChangeCheck() {
  clearTimeout(dateChangeTimer);
  const now = new Date();
  const nextMinute = new Date(now);
  nextMinute.setSeconds(60, 0);
  dateChangeTimer = setTimeout(() => {
    refreshDateDependentUI();
    scheduleDateChangeCheck();
  }, nextMinute.getTime() - now.getTime() + 50);
}

function checkForDateChange() {
  refreshDateDependentUI().catch(() => { todayLayout = null; });
  scheduleDateChangeCheck();
}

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
  const diagnosticOp = diagnostics.start("task.bulk_date", { count: selectedTaskIds.size });
  const selectedIds = new Set(selectedTaskIds);
  const previousPositions = captureTaskPositions();
  const updatedAt = new Date().toISOString();
  const updatedTasks = tasks.map(task => selectedIds.has(task.id) ? { ...task, dueDate: dueDate || null, dueTime: dueDate && dueTime ? dueTime : null, updatedAt } : task);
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
    if (task && (task.listId !== listId || !(await appDb.get("lists", listId)))) await diagnostics.bind(diagnosticOp, persistTaskListMove)(task, listId);
    else diagnostics.capture("operation.rejected", diagnosticOp);
    setTaskEditorListUI(listId);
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
const taskTitleRecognition = createTitleDateField(els.input, document.querySelector("#task-title-mirror"), document.querySelector("#task-date-dismiss"), (date, time) => {
  els.date.value = date || taskTitleBaseDate;
  els.time.value = els.date.value ? time || taskTitleBaseTime : "";
  els.dateLabel.textContent = readableDueDate(els.date.value, els.time.value);
  applyDateTone(els.datePickerOpen, els.date.value, els.time.value);
  updateDesktopSaveState();
}, () => taskTitleBaseDate);

function resetTaskTitleRecognition(options = {}) {
  taskTitleBaseDate = els.date.value;
  taskTitleBaseTime = els.time.value;
  taskTitleRecognition.reset(options);
}

function preparedTaskEditorTitle() {
  const { text, spans } = taskTitleRecognition.snapshot();
  const title = stripAcceptedTitleSpans(text, spans).trim();
  if (!title) {
    toast("Додайте назву завдання або залиште дату й час у назві");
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
  const scope = taskOrderScope(block[0]);
  return records.flatMap(item => {
    const inList = taskOrderScope(item) === scope;
    const inProject = bumpProjectStep(item);
    if (!inList && !inProject) return [];
    return [{ ...item,
      position: inList ? (item.position ?? 0) + block.length : item.position,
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
  const drafts = taskTitleRecognition.prepare();
  if (drafts.some(draft => draft.empty)) {
    toast("Додайте назву завдання або змініть дату в календарі");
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
    const fields = { listId: els.taskListSelect.value || INBOX_LIST_ID, sectionId: els.taskSectionSelect.value || null,
      projectId: selectedProject?.id || null, projectPosition: selectedProject ? 0 : null,
      description: els.description.value.trim(), dueDate: date || null,
      dueTime: date && els.time.value ? els.time.value : null, addedToTodayDate: todayDates?.addedToTodayDate, position: 0 };
    const planDate = isDayList(origin) ? activePlanDate(origin) : null;
    let task;
    try {
      await diagnostics.bind(diagnosticOp, taskDb.insertBlock)((records, previous) => {
        const block = createTaskBlock(titles, fields, records);
        block.forEach((item, index) => {
          item.dueDate = prepared[index].date || date || null;
          item.dueTime = item.dueDate ? prepared[index].time || taskTitleBaseTime || null : null;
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
  const { description, dueDate, dueTime } = JSON.parse(editorState());
  return {
    ...(title.trim() && title !== initial.title && { title: title.trim() }),
    ...(description !== initial.description && { description: description.trim() }),
    ...(dueDate !== initial.dueDate && { dueDate: dueDate || null }),
    ...((dueTime !== initial.dueTime || dueDate !== initial.dueDate) && { dueTime: dueDate && dueTime || null })
  };
}

async function saveOpenTask() {
  await favoriteWrite;
  const diagnosticOp = diagnostics.start("task.edit");
  if (!ensureCurrentDay()) return false;
  const id = els.editor.dataset.taskId;
  if (!id) return false;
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
  diagnostics.capture("task.prepared", diagnosticOp, { task: id, from: task.listId, to: task.listId, project: project?.id });
  await diagnostics.bind(diagnosticOp, taskDb.edit)(updatedTask, task);
  await refresh({ diagnosticOp, diagnosticTask: id });
  if (els.editor.dataset.taskId === id) {
    els.input.value = updatedTask.title;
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
  const editedTask = { ...task, title, description: els.description.value.trim(),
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

async function commitTaskCompletion(task, changes, toggle, { fromSearch = false }) {
  const diagnosticOp = diagnostics.start("task.complete", { task: task?.id, list: task?.listId });
  if (!task) return;
  const completedAt = new Date().toISOString();
  const completedTask = { ...task, ...changes, status: "completed", completedAt, updatedAt: completedAt };
  const groupDate = fromSearch || activeListId === TODAY_LIST_ID ? localDateValue() : null;
  const storedGroupLayout = groupDate ? await settingsDb.todayLayout(groupDate) : null;
  const previousGroupLayout = storedGroupLayout && isValidDayPlanShape(storedGroupLayout) ? storedGroupLayout : null;
  const groupSuccessor = previousGroupLayout
    ? carryTodayProjectGroup(previousGroupLayout, tasks, completedTask, groupDate, projects) : null;
  try {
    if (groupSuccessor) {
      await diagnostics.bind(diagnosticOp, settingsDb.changeTodayLayoutAndTasks)(previousGroupLayout, groupSuccessor, groupDate, [completedTask], [task]);
    } else await diagnostics.bind(diagnosticOp, taskDb.edit)(completedTask, task);
  } catch (error) {
    diagnostics.error(diagnosticOp, error);
    if (toggle) toggle.disabled = false;
    await refresh();
    toast("Не вдалося виконати завдання. Спробуйте ще раз.");
    return;
  }
  await refresh({ animateTaskReflow: Boolean(toggle?.closest(".swipe-row")), diagnosticOp, diagnosticTask: task.id });
  toast("Виконано", {
    duration: 3000,
    action: async () => {
      const restored = { ...completedTask, status: "active", completedAt: null, updatedAt: new Date().toISOString() };
      if (groupSuccessor && groupDate === localDateValue()) {
        try {
          await diagnostics.bind(diagnosticOp, settingsDb.changeTodayLayoutAndTasks)(groupSuccessor, previousGroupLayout, groupDate, [restored], [completedTask]);
        } catch (error) {
          diagnostics.error(diagnosticOp, error);
          await diagnostics.bind(diagnosticOp, taskDb.edit)(restored, completedTask);
        }
      } else await diagnostics.bind(diagnosticOp, taskDb.edit)(restored, completedTask);
      await refresh();
      toast("Виконання скасовано");
    }
  });
}

async function searchDayLayout(date) {
  const layout = await settingsDb.todayLayout(date);
  return layout && isValidDayPlanShape(layout) ? normalizeDayPlan(layout, visibleTodayLayoutTasks(date), date) : null;
}

const quickChecklist = {
  backdrop: document.querySelector("#quick-checklist-backdrop"),
  form: document.querySelector("#quick-checklist-form"),
  title: document.querySelector("#quick-checklist-title"),
  search: document.querySelector("#quick-checklist-search"),
  results: document.querySelector("#quick-checklist-tasks"),
  empty: document.querySelector("#quick-checklist-empty"),
  save: document.querySelector("#quick-checklist-save")
};
let quickChecklistSaving = false;
function closeQuickChecklist() {
  quickChecklist.backdrop.hidden = true;
  quickChecklist.form.reset();
}
function checklistTasks() {
  return tasks.filter(task => task.status === "active" && /^\s*[-*+] \[[ xX]\](?: |$)/m.test(task.description || ""));
}
function renderQuickChecklistTasks() {
  const query = quickChecklist.search.value.trim().toLocaleLowerCase("uk-UA");
  const candidates = checklistTasks().filter(task => task.title.toLocaleLowerCase("uk-UA").includes(query));
  quickChecklist.results.replaceChildren();
  for (const task of candidates) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "task-merge-option";
    button.dataset.taskId = task.id;
    button.textContent = task.title;
    button.setAttribute("aria-selected", String(task.id === quickChecklist.results.dataset.selectedId));
    quickChecklist.results.append(button);
  }
  if (!candidates.some(task => task.id === quickChecklist.results.dataset.selectedId)) quickChecklist.results.dataset.selectedId = "";
  quickChecklist.empty.hidden = candidates.length > 0;
  quickChecklist.save.disabled = !quickChecklist.results.dataset.selectedId;
}
function openQuickChecklist() {
  quickChecklist.results.dataset.selectedId = "";
  renderQuickChecklistTasks();
  quickChecklist.backdrop.hidden = false;
  syncKeyboardDialogs();
  quickChecklist.title.focus();
}
quickChecklist.search.addEventListener("input", renderQuickChecklistTasks);
quickChecklist.results.addEventListener("click", event => {
  const button = event.target.closest("[data-task-id]");
  if (!button) return;
  quickChecklist.results.dataset.selectedId = button.dataset.taskId;
  renderQuickChecklistTasks();
});
let addPress = null;
let suppressAddClickUntil = 0;
const fabCreateMenu = document.querySelector("#fab-create-menu");
const fabAddFromSearch = document.querySelector("#fab-add-from-search");
function closeFabCreateMenu({ restoreFocus = false } = {}) {
  if (fabCreateMenu.hidden) return;
  fabCreateMenu.hidden = true;
  els.add.setAttribute("aria-expanded", "false");
  if (restoreFocus) els.add.focus();
}
function openFabCreateMenu() {
  fabAddFromSearch.hidden = activeListId !== TODAY_LIST_ID && upcoming.screen.hidden;
  openPositionedMenu(fabCreateMenu, els.add);
  els.add.setAttribute("aria-expanded", "true");
  document.querySelector("#fab-create-checklist").focus();
}
els.add.addEventListener("pointerdown", event => {
  if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
  addPress = { id: event.pointerId, x: event.clientX, y: event.clientY };
  addPress.timer = setTimeout(() => {
    if (!addPress || addPress.id !== event.pointerId) return;
    addPress = null;
    suppressAddClickUntil = Date.now() + 800;
    openFabCreateMenu();
  }, 500);
});
window.addEventListener("pointermove", event => {
  if (addPress?.id === event.pointerId && Math.hypot(event.clientX - addPress.x, event.clientY - addPress.y) > 12) {
    clearTimeout(addPress.timer);
    addPress = null;
  }
});
for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, event => {
  if (addPress?.id === event.pointerId) { clearTimeout(addPress.timer); addPress = null; }
});
els.add.addEventListener("contextmenu", event => event.preventDefault());
els.add.addEventListener("click", () => {
  if (Date.now() < suppressAddClickUntil) { suppressAddClickUntil = 0; return; }
  if (!fabCreateMenu.hidden) { closeFabCreateMenu(); return; }
  if (activeListId === INBOX_LIST_ID && upcoming.screen.hidden) {
    openQuickTask({ kind: "inbox", listId: INBOX_LIST_ID });
    return;
  }
  openNewTaskEditor(
    isDayList() ? validTodayDefaultListId() : activeListId,
    upcoming.screen.hidden ? activeListId : "upcoming"
  );
});
document.querySelector("#fab-create-checklist").addEventListener("click", () => { closeFabCreateMenu(); openQuickChecklist(); });
fabAddFromSearch.addEventListener("click", () => {
  closeFabCreateMenu({ restoreFocus: true });
  showGlobalSearch({ reset: true, mode: upcoming.screen.hidden ? "today" : "upcoming" });
  recordMobileNavigation();
});
document.querySelector("#fab-create-project").addEventListener("click", () => {
  closeFabCreateMenu();
  openProjects();
  projectEls.add.click();
});
document.addEventListener("pointerdown", event => {
  if (!fabCreateMenu.hidden && !fabCreateMenu.contains(event.target) && event.target !== els.add && !els.add.contains(event.target)) closeFabCreateMenu();
});
fabCreateMenu.addEventListener("keydown", event => {
  if (event.key === "Escape") { event.preventDefault(); closeFabCreateMenu({ restoreFocus: true }); }
});
function requestCloseQuickChecklist() {
  if (quickChecklistSaving) return;
  if (!quickChecklist.title.value.trim()) {
    closeQuickChecklist();
    return;
  }
  confirmEditorSave("Додати введений пункт чекліста?", () => {
    if (!quickChecklist.results.dataset.selectedId) {
      quickChecklist.search.focus();
      toast("Виберіть завдання з чеклістом");
      return;
    }
    quickChecklist.form.requestSubmit(quickChecklist.save);
  }, closeQuickChecklist);
}
document.querySelector("#quick-checklist-cancel").addEventListener("click", requestCloseQuickChecklist);
quickChecklist.backdrop.addEventListener("click", event => { if (event.target === quickChecklist.backdrop) requestCloseQuickChecklist(); });
quickChecklist.backdrop.addEventListener("keydown", event => {
  if (event.key === "Escape") { event.preventDefault(); requestCloseQuickChecklist(); }
});
quickChecklist.form.addEventListener("submit", async event => {
  event.preventDefault();
  if (quickChecklistSaving) return;
  const diagnosticOp = diagnostics.start("task.quick_checklist", { task: quickChecklist.results.dataset.selectedId });
  const title = quickChecklist.title.value.trim();
  const task = checklistTasks().find(item => item.id === quickChecklist.results.dataset.selectedId);
  if (!title || !task) { diagnostics.capture("operation.rejected", diagnosticOp); return; }
  const description = `${task.description.trimEnd()}\n- [ ] ${title.replaceAll("\n", " ")}`;
  quickChecklistSaving = true;
  quickChecklist.save.disabled = true;
  try {
    await diagnostics.bind(diagnosticOp, taskDb.edit)({ ...task, description, updatedAt: new Date().toISOString() }, task);
    closeQuickChecklist();
    await refresh();
    toast("Пункт додано");
  } finally {
    quickChecklistSaving = false;
    quickChecklist.save.disabled = !quickChecklist.results.dataset.selectedId;
  }
});
els.navToday.addEventListener("click", () => openList(TODAY_LIST_ID));
els.navInbox.addEventListener("click", () => openList(INBOX_LIST_ID));
els.navProjects.addEventListener("click", openProjects);
document.querySelector("#desktop-nav-lists").addEventListener("click", event => {
  const button = event.target.closest("[data-list-id]");
  const container = document.querySelector("#desktop-nav-lists");
  if (container.dataset.suppressListClick === button?.dataset.listId) {
    return;
  }
  delete container.dataset.suppressListClick;
  if (!button) return;
  if (selectedListIds.size) toggleListSelection(button.dataset.listId);
  else openList(button.dataset.listId);
});
document.querySelector("#desktop-nav-lists").addEventListener("contextmenu", event => {
  const button = event.target.closest("[data-list-id]");
  if (!button) return;
  event.preventDefault();
  if (!selectedListIds.has(button.dataset.listId)) selectList(button.dataset.listId);
});
document.querySelector("#desktop-list-selection-close").addEventListener("click", clearListSelection);
document.querySelector("#desktop-settings-open").addEventListener("click", openSettings);
const desktopNewListOpen = document.querySelector("#desktop-new-list-open");
const desktopNewListForm = document.querySelector("#desktop-new-list-form");
const desktopNewListTitle = document.querySelector("#desktop-new-list-title");
function closeDesktopNewList() {
  desktopNewListForm.hidden = true;
  desktopNewListOpen.hidden = false;
  desktopNewListOpen.setAttribute("aria-expanded", "false");
  desktopNewListTitle.value = "";
  desktopNewListOpen.focus({ preventScroll: true });
}
desktopNewListOpen.addEventListener("click", () => {
  desktopNewListOpen.hidden = true;
  desktopNewListForm.hidden = false;
  desktopNewListOpen.setAttribute("aria-expanded", "true");
  desktopNewListTitle.focus();
});
document.querySelector("#desktop-new-list-cancel").addEventListener("click", closeDesktopNewList);
desktopNewListForm.addEventListener("keydown", event => {
  if (event.key === "Escape") { event.preventDefault(); closeDesktopNewList(); }
});
desktopNewListForm.addEventListener("submit", async event => {
  event.preventDefault();
  const created = await addList(desktopNewListTitle.value, { fromMainMenu: false });
  if (created) { closeDesktopNewList(); openList(created.id); }
  else desktopNewListTitle.focus();
});
const desktopNavToggle = document.querySelector("#desktop-nav-toggle");
const desktopNav = document.querySelector("#primary-nav");
const desktopNavMedia = matchMedia("(min-width: 760px)");
const desktopNavResize = document.querySelector("#desktop-nav-resize");
const desktopNavWidthKey = "dimstasks-desktop-nav-width";
const desktopNavStyle = document.documentElement.style;
let desktopNavDrag = null;
try {
  const width = Number(localStorage.getItem(desktopNavWidthKey));
  if (Number.isFinite(width) && width > 0) desktopNavStyle.setProperty("--desktop-nav-preferred-width", `${width}px`);
} catch {}
function finishDesktopNavResize(save) {
  if (!desktopNavDrag) return;
  const { pointerId, previousWidth } = desktopNavDrag;
  desktopNavDrag = null;
  if (save) {
    try { localStorage.setItem(desktopNavWidthKey, String(desktopNav.offsetWidth)); } catch {}
  } else {
    desktopNavStyle.setProperty("--desktop-nav-preferred-width", previousWidth);
  }
  document.body.classList.remove("desktop-nav-resizing");
  if (desktopNavResize.hasPointerCapture(pointerId)) desktopNavResize.releasePointerCapture(pointerId);
}
desktopNavResize.addEventListener("pointerdown", event => {
  if (!desktopNavMedia.matches || desktopNav.inert || event.button !== 0 || desktopNavDrag) return;
  event.preventDefault();
  event.stopPropagation();
  desktopNavDrag = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startWidth: desktopNav.offsetWidth,
    previousWidth: desktopNavStyle.getPropertyValue("--desktop-nav-preferred-width")
  };
  desktopNavResize.setPointerCapture(event.pointerId);
  document.body.classList.add("desktop-nav-resizing");
});
desktopNavResize.addEventListener("pointermove", event => {
  if (desktopNavDrag?.pointerId !== event.pointerId) return;
  const width = Math.max(280, Math.min(520, innerWidth * 0.45, desktopNavDrag.startWidth + event.clientX - desktopNavDrag.startX));
  desktopNavStyle.setProperty("--desktop-nav-preferred-width", `${width}px`);
});
desktopNavResize.addEventListener("pointerup", event => {
  if (desktopNavDrag?.pointerId === event.pointerId) finishDesktopNavResize(true);
});
for (const type of ["pointercancel", "lostpointercapture"]) {
  desktopNavResize.addEventListener(type, event => {
    if (desktopNavDrag?.pointerId === event.pointerId) finishDesktopNavResize(false);
  });
}
function syncDesktopNav() {
  const collapsed = document.body.classList.contains("desktop-nav-collapsed");
  desktopNavToggle.setAttribute("aria-expanded", String(!collapsed));
  desktopNavToggle.setAttribute("aria-label", collapsed ? "Розгорнути бічну навігацію" : "Згорнути бічну навігацію");
  desktopNav.inert = desktopNavMedia.matches && collapsed;
  if (collapsed || !desktopNavMedia.matches) finishDesktopNavResize(false);
}
desktopNavToggle.addEventListener("click", () => {
  document.body.classList.toggle("desktop-nav-collapsed");
  syncDesktopNav();
});
desktopNavMedia.addEventListener("change", syncDesktopNav);
const keyboardShortcutsDialog = document.querySelector("#keyboard-shortcuts-dialog");
let keyboardShortcutsReturnFocus;
function closeKeyboardShortcuts() {
  keyboardShortcutsDialog.close();
  keyboardShortcutsReturnFocus?.focus({ preventScroll: true });
}
document.querySelector("#keyboard-shortcuts-close").addEventListener("click", closeKeyboardShortcuts);
keyboardShortcutsDialog.addEventListener("cancel", event => { event.preventDefault(); closeKeyboardShortcuts(); });
let navigationShortcutPending = false;
let navigationShortcutTimer;
async function navigateWithShortcut(destination) {
  const diagnosticOp = diagnostics.start("navigation.shortcut");
  if (!els.editor.hidden) {
    await saveAndLeaveTaskEditor({ allowEmptyNew: true });
    if (!els.editor.classList.contains("is-closing")) return;
    closingScreens.delete(els.editor);
    els.editor.hidden = true;
    els.editor.classList.remove("is-closing");
  }
  if (!projectEls.editor.hidden && !await saveProjectFields({ closeAfter: true })) return;
  if (!els.listEditor.hidden) {
    await saveActiveListName(null, { fromHistory: true });
    if (els.listEditorOpen.getAttribute("aria-expanded") === "true") return;
  }
  if (!trashScreen.hidden) closeTrash({ fromHistory: true });
  if (!els.completedTasksScreen.hidden) closeCompletedTasks({ fromHistory: true });
  if (!els.settingsScreen.hidden) closeSettings({ fromHistory: true });
  if (!els.mainMenu.hidden) closeMainMenu({ fromHistory: true });
  if (!projectEls.screen.hidden) await closeProject();
  if (destination === "projects") openProjects();
  else if (destination === "upcoming") openUpcoming();
  else openList(destination);
}
document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    navigationShortcutPending = false;
    clearTimeout(navigationShortcutTimer);
    if (keyboardShortcutsDialog.open) { event.preventDefault(); closeKeyboardShortcuts(); }
    return;
  }
  if (event.isComposing || event.repeat || event.altKey || event.metaKey) return;
  const editable = event.target.closest("input,textarea,select,[contenteditable]");
  if (event.ctrlKey) {
    if (event.code === "KeyZ" && !event.shiftKey && !editable && toastAction && els.toast.classList.contains("undoable")) {
      event.preventDefault();
      els.toastAction.click();
    }
    return;
  }
  if (!navigationShortcutPending && !event.shiftKey && (event.code === "KeyT" || event.code === "KeyV")
    && !editable && !event.target.closest("[role='dialog']:not([hidden]),dialog[open]")
    && !document.querySelector("dialog:modal, .project-delete-dialog-backdrop:not([hidden]), .date-picker-backdrop:not([hidden]), .time-dialog-backdrop:not([hidden]), .project-attach-backdrop:not([hidden])")
    && els.editor.hidden && els.listEditor.hidden && els.settingsScreen.hidden && els.mainMenu.hidden
    && selectedTaskIds.size && !selectedTodayGroupIds.size && !selectedListSectionIds.size && !selectedProjectSectionIds.size) {
    const button = projectEls.screen.hidden
      ? event.code === "KeyT" ? els.dateSelected : els.listSelected
      : event.code === "KeyT" ? projectEls.dateSelected : projectEls.listSelected;
    if (!(projectEls.screen.hidden ? els.selectionToolbar : projectEls.selectionToolbar).hidden && !button.hidden && !button.disabled) {
      event.preventDefault();
      navigationShortcutPending = false;
      clearTimeout(navigationShortcutTimer);
      button.click();
      if (event.code === "KeyV") {
        const options = projectEls.screen.hidden ? els.selectedListOptions : projectEls.listOptions;
        if (!options.hidden) requestAnimationFrame(() => options.querySelector(".list-dropdown-search")?.focus());
      }
      return;
    }
  }
  if (editable || event.target.closest("[role='dialog']:not([hidden]),dialog[open]") || document.querySelector("dialog:modal, .project-delete-dialog-backdrop:not([hidden]), .date-picker-backdrop:not([hidden]), .time-dialog-backdrop:not([hidden]), .project-attach-backdrop:not([hidden])")) return;
  if (navigationShortcutPending) {
    navigationShortcutPending = false;
    clearTimeout(navigationShortcutTimer);
    if (["KeyI", "KeyT", "KeyP", "KeyC"].includes(event.code) && !event.shiftKey) {
      event.preventDefault();
      if (event.code === "KeyI") navigateWithShortcut(INBOX_LIST_ID);
      else if (event.code === "KeyT") navigateWithShortcut(TODAY_LIST_ID);
      else if (event.code === "KeyP") navigateWithShortcut("projects");
      else navigateWithShortcut("upcoming");
      return;
    }
    if (/^Digit[1-9]$/.test(event.code) && !event.shiftKey) {
      const list = lists.filter(item => item.kind === "regular")[Number(event.code.slice(-1)) - 1];
      if (list) {
        event.preventDefault();
        navigateWithShortcut(list.id);
      }
      return;
    }
  }
  if (event.code === "KeyG" && !event.shiftKey) {
    event.preventDefault();
    navigationShortcutPending = true;
    navigationShortcutTimer = setTimeout(() => { navigationShortcutPending = false; }, 1500);
  } else if ((event.key === "?" || event.code === "Slash" && event.shiftKey) && !keyboardShortcutsDialog.open) {
    event.preventDefault();
    keyboardShortcutsReturnFocus = document.activeElement;
    keyboardShortcutsDialog.showModal();
  } else if (event.code === "KeyQ" && !event.shiftKey) {
    event.preventDefault();
    els.add.click();
  }
});
document.addEventListener("keydown", event => {
  if (!desktopNavMedia.matches || event.code !== "KeyM" || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing || event.repeat) return;
  if (event.target.closest("input,textarea,select,[contenteditable], [role='dialog'], dialog")) return;
  event.preventDefault();
  desktopNavToggle.click();
});
syncDesktopNav();
const clearDataDialog = document.querySelector("#clear-data-dialog");
const clearDataPhrase = document.querySelector("#clear-data-phrase");
const clearDataConfirm = document.querySelector("#clear-data-confirm");
let clearDataSnapshot = null;
function resetClearDataDialog() {
  document.querySelector("#clear-data-form").reset();
  document.querySelector("#clear-data-error").hidden = true;
  clearDataConfirm.disabled = true;
}
document.querySelector("#clear-data-open").addEventListener("click", () => {
  resetClearDataDialog();
  clearDataDialog.showModal();
  clearDataPhrase.focus();
});
document.querySelector("#clear-data-cancel").addEventListener("click", () => {
  diagnostics.capture("operation.cancelled", diagnostics.start("data.clear"));
  clearDataDialog.close();
});
document.querySelectorAll('#clear-data-form input[type="checkbox"]').forEach(input => input.addEventListener("change", () => {
  clearDataConfirm.disabled = !document.querySelector('#clear-data-form input[type="checkbox"]:checked')
    || clearDataPhrase.value.trim().toLocaleLowerCase("uk-UA").replace(/\s+/g, " ") !== "так, видалити";
}));
clearDataPhrase.addEventListener("input", () => {
  clearDataConfirm.disabled = !document.querySelector('#clear-data-form input[type="checkbox"]:checked')
    || clearDataPhrase.value.trim().toLocaleLowerCase("uk-UA").replace(/\s+/g, " ") !== "так, видалити";
  document.querySelector("#clear-data-error").hidden = true;
});
document.querySelector("#clear-data-form").addEventListener("submit", async event => {
  const diagnosticOp = diagnostics.start("data.clear");
  event.preventDefault();
  if (clearDataConfirm.disabled) { diagnostics.capture("operation.rejected", diagnosticOp); document.querySelector("#clear-data-error").hidden = false; return; }
  clearDataConfirm.disabled = true;
  const selection = { completed: document.querySelector("#clear-completed").checked,
    active: document.querySelector("#clear-active").checked,
    lists: document.querySelector("#clear-lists").checked,
    projects: document.querySelector("#clear-projects").checked,
    settings: document.querySelector("#clear-settings").checked };
  try {
    diagnostics.capture("clear.selection", diagnosticOp, selection);
    const snapshot = await diagnostics.bind(diagnosticOp, appDb.clearUserData)(selection);
    clearDataSnapshot = { data: snapshot, expected: selection.lists
      ? placementInventory({ lists: [{ id: INBOX_LIST_ID }], sections: [] }) : placementInventory(snapshot) };
    clearDataDialog.close();
    await initializeApp();
    toast(selection.completed && !selection.active && !selection.lists && !selection.projects && !selection.settings ? "Історію видалено" : "Вибрані дані видалено", { duration: 3000, action: async () => {
      if (!clearDataSnapshot) return;
      const undoOp = diagnostics.start("action.undo", { parent: diagnosticOp?.id });
      const saved = clearDataSnapshot;
      clearDataSnapshot = null;
      try {
        await diagnostics.bind(undoOp, appDb.replaceAll)(saved.data, saved.expected);
        await initializeApp();
        toast("Очищення скасовано");
      } catch (_error) { diagnostics.error(undoOp, _error);
        clearDataSnapshot = saved;
        toast("Не вдалося відновити дані");
      }
    } });
    setTimeout(() => { if (clearDataSnapshot?.data === snapshot) clearDataSnapshot = null; }, 3000);
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    clearDataConfirm.disabled = false;
    toast("Не вдалося очистити дані");
  }
});
clearDataDialog.addEventListener("click", event => { if (event.target === clearDataDialog) clearDataDialog.close(); });
 els.navUpcoming.addEventListener("click", openUpcoming);
els.mainMenuOpen.addEventListener("click", () => {
  if (els.mainMenu.classList.contains("is-open")) {
    if (selectedListIds.size) clearListSelection();
    closeMainMenu();
    return;
  }
  if (selectedTaskIds.size) clearTaskSelection();
  openMainMenu();
});
for (const button of document.querySelectorAll("[data-all-lists-open]")) {
  button.addEventListener("click", () => {
    openMainMenu({ allLists: true });
    recordMobileNavigation();
  });
}
document.querySelector("#all-lists-back").addEventListener("click", () => {
  openMainMenu();
  recordMobileNavigation();
});
const allListsColumns = document.querySelector("#all-lists-columns");
const allListsView = document.querySelector("#all-lists-view");
function layoutAllListsColumns() {
  const nav = els.mainMenuLists;
  const width = nav.clientWidth;
  if (!isAllLists() || !width) return;
  const count = matchMedia("(min-width:760px)").matches
    ? Number(allListsColumns.value) || Math.max(1, Math.floor((width + 12) / 272)) : 1;
  const split = allListsView.value === "active-left" && count > 1;
  nav.classList.toggle("all-lists-split", split);
  nav.style.setProperty("--total-columns", count);
  for (const group of nav.querySelectorAll(".all-lists-active,.list-archive-items")) {
    const groupCount = split ? (group.classList.contains("all-lists-active") ? 1 : count - 1) : count;
    const rows = [...group.children].filter(row => !row.classList.contains("drag-source")).length;
    group.style.setProperty("--column-count", groupCount);
    group.style.setProperty("--row-count", Math.max(1, Math.ceil(rows / groupCount)));
  }
}
new ResizeObserver(layoutAllListsColumns).observe(els.mainMenuLists);
function applyAllListsColumns(count) {
  allListsColumns.value = String(count);
  layoutAllListsColumns();
}
allListsColumns.addEventListener("change", async () => {
  const count = Number(allListsColumns.value);
  applyAllListsColumns(count);
  try {
    await settingsDb.setAllListsColumns(count);
  } catch {
    applyAllListsColumns(await settingsDb.allListsColumns());
    toast("Не вдалося зберегти кількість колонок");
  }
});
allListsView.addEventListener("change", async () => {
  const view = allListsView.value;
  if (view === "active-left" && !allListsArchive.expanded) {
    rememberArchiveExpansion(allListsArchive, true);
    renderListMenu();
  }
  layoutAllListsColumns();
  try {
    await settingsDb.setAllListsView(view);
  } catch {
    allListsView.value = await settingsDb.allListsView();
    layoutAllListsColumns();
    toast("Не вдалося зберегти режим перегляду");
  }
});
document.querySelector("#all-lists-sections-toggle").addEventListener("click", toggleMenuSections);
allListsSearch.addEventListener("input", () => {
  allListsSearchArchive.expanded = true;
  renderListMenu();
  els.mainMenuLists.scrollTop = 0;
});
els.mainMenuSelectionClose.addEventListener("click", clearListSelection);
function openSelectedListsDeleteDialog() {
  els.listSelectionDeleteTitle.textContent = selectedListIds.size === 1 ? "Видалити список?" : `Видалити списки (${selectedListIds.size})?`;
  els.listSelectionDeleteBackdrop.hidden = false;
  document.body.classList.add("project-delete-dialog-open");
  requestAnimationFrame(() => els.listSelectionDeleteDialog.focus());
}
els.mainMenuDeleteSelected.addEventListener("click", () => {
  closeConversionMenu(listConversionMore);
  openSelectedListsDeleteDialog();
});
document.querySelector("#desktop-list-delete-selected").addEventListener("click", openSelectedListsDeleteDialog);
els.listSelectionDeleteCancel.addEventListener("click", closeSelectedListsDeleteDialog);
els.listSelectionDeleteConfirm.addEventListener("click", deleteSelectedLists);
els.listSelectionDeleteBackdrop.addEventListener("click", event => { if (event.target === els.listSelectionDeleteBackdrop) closeSelectedListsDeleteDialog(); });
els.mainMenuLists.addEventListener("click", event => {
  const section = event.target.closest("[data-menu-section-id]");
  const button = event.target.closest("[data-list-id]");
  if (els.mainMenuLists.dataset.suppressListClick === button?.dataset.listId) {
    delete els.mainMenuLists.dataset.suppressListClick;
    return;
  }
  delete els.mainMenuLists.dataset.suppressListClick;
  if (!button) return;
  if (selectedListIds.size && button.dataset.listKind === "regular") {
    toggleListSelection(button.dataset.listId);
    return;
  }
  if (isAllLists()) {
    allListsScroll = els.mainMenuLists.scrollTop;
    if (!mobileNavigationEnabled()) history.pushState({ overviewList: button.dataset.listId }, "");
  }
  openList(button.dataset.listId);
  if (section) {
    const target = els.list.querySelector(`[data-section-id="${CSS.escape(section.dataset.menuSectionId)}"]`);
    target?.scrollIntoView({ block: "start" });
  }
  recordMobileNavigation(true);
});
els.newListOpen.addEventListener("click", showNewListForm);
els.newListCancel.addEventListener("click", () => hideNewListForm());
els.newListForm.addEventListener("submit", event => {
  event.preventDefault();
  addList(els.newListTitle.value);
});
els.newListTitle.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    event.preventDefault();
    hideNewListForm();
  }
});
els.settingsOpen.addEventListener("click", openSettings);
els.settingsClose.addEventListener("click", () => closeSettings());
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
els.backupExport.addEventListener("click", async () => {
  const diagnosticOp = diagnostics.start("backup.export");
  if (backupBusy) return;
  const useFolder = !!backupDirectoryHandle && typeof window.showDirectoryPicker === "function";
  if (!useFolder && els.backupDownloadLink.href) {
    els.backupDownloadLink.click();
    clearPreparedBackupDownload();
    els.backupStatus.textContent = "Завантаження бекапу повторено.";
    return;
  }
  backupBusy = true;
  els.backupStatus.textContent = "Підготовка копії…";
  try {
    const exportDirectory = useFolder ? await pickBackupDirectory("readwrite") : null;
    const prefix = normalizeBackupPrefix(els.backupPrefix.value);
    els.backupPrefix.value = prefix;
    const version = backupNextVersion;
    let counts;
    let savedName;
    if (useFolder) {
      clearPreparedBackupDownload();
      const prepared = await prepareBackup({ prefix, version });
      savedName = await writeBackupToDirectory(exportDirectory, prepared.fileName, prepared.blob);
      counts = prepared.counts;
    } else {
      counts = await downloadBackup(els.backupDownloadLink, { prefix, version });
    }
    diagnostics.capture("backup.prepared", diagnosticOp, { count: counts.tasks });
    backupNextVersion = version + 1;
    try { await diagnostics.bind(diagnosticOp, settingsDb.setBackupNaming)(prefix, backupNextVersion); } catch (_error) { diagnostics.error(diagnosticOp, _error);
      // The file is ready; keep the next number for this session.
    }
    els.backupStatus.textContent = useFolder
      ? `Бекап ${savedName} збережено в папці ${backupDirectoryHandle.name}: ${counts.tasks} завдань, ${counts.projects} проєктів, ${counts.lists} списків.`
      : `Бекап підготовлено: ${counts.tasks} завдань, ${counts.projects} проєктів, ${counts.lists} списків. Якщо завантаження не почалося, натисніть «Експорт бекапу» ще раз.`;
  } catch (error) { diagnostics.error(diagnosticOp, error);
    els.backupStatus.textContent = error.name === "NotAllowedError"
      ? "Не вдалося записати бекап у папку. Перевірте дозвіл Chrome або виберіть папку ще раз."
      : error.message || "Не вдалося створити копію";
  } finally { backupBusy = false; }
});
els.backupImportOpen.addEventListener("click", importFromBackupDirectory);
els.backupFolderChoose.addEventListener("click", async () => {
  if (backupBusy || backupImportPending) return;
  els.backupStatus.textContent = "Відкриваємо вибір папки… Перевірте діалог браузера.";
  try {
    await pickBackupDirectory();
    clearBackupSelection();
    els.backupStatus.textContent = "Папку бекапів вибрано.";
  } catch (error) {
    els.backupStatus.textContent = error.name === "AbortError" ? "Вибір папки скасовано." : error.message || "Не вдалося вибрати папку.";
  }
});
els.backupPrefix.addEventListener("input", clearPreparedBackupDownload);
els.backupFile.addEventListener("change", () => chooseBackup(els.backupFile.files[0]));
els.backupMerge.addEventListener("click", () => applyBackup("merge"));
els.backupReplace.addEventListener("click", () => applyBackup("replace"));
els.backupCancel.addEventListener("click", () => { diagnostics.capture("operation.cancelled", diagnostics.start("backup.import")); clearBackupSelection(); els.backupStatus.textContent = "Імпорт скасовано"; });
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
window.addEventListener("popstate", event => {
  if (mobileNavigationEnabled()) return;
  if (event.state?.allLists) { openMainMenu({ fromHistory: true, allLists: true }); return; }
  if (event.state?.overviewList) { openList(event.state.overviewList); return; }
  if (event.state?.mainMenu && isAllLists()) { openMainMenu({ fromHistory: true }); return; }
  if (restoreDesktopSearchDialog(event.state)) return;
  if (event.state?.trash) { openTrash({ fromHistory: true, detailId: event.state.trashDetailId }); return; }
  if (!trashScreen.hidden) { closeTrash({ fromHistory: true }); return; }
  if (skipCompletedPopstate) { skipCompletedPopstate = false; return; }
  if (!els.completedTasksScreen.hidden) {
    closeCompletedTasks({ fromHistory: true });
    return;
  }
  if (!els.listEditor.hidden) {
    saveActiveListName(null, { fromHistory: true });
    return;
  }
  if (!els.settingsScreen.hidden) {
    closeSettings({ fromHistory: true });
    return;
  }
  if (!els.mainMenu.hidden) closeMainMenu({ fromHistory: true });
});
enableHorizontalSwipe(els.shell, {
  direction: "right",
  canStart: event => projectEls.overview.hidden && selectedTaskIds.size === 0
    && !event.target.closest(".task-card, .upcoming-week-viewport, .upcoming-expand"),
  canComplete: () => selectedTaskIds.size === 0,
  onSwipe: () => openMainMenu({ slide: true })
});
enableHorizontalSwipe(projectEls.overview, {
  direction: "right",
  canStart: event => {
    if (projectEls.overview.hidden || selectedProjectIds.size) return false;
    if (event.target.closest("#projects-swipe-zone")) return true;
    if (event.target.closest(".projects-header")) return !event.target.closest("button");
    return event.target === projectEls.overview
      && event.clientY < (projectEls.overviewHeader.hidden ? projectEls.overviewSelectionToolbar : projectEls.overviewHeader).getBoundingClientRect().top;
  },
  canComplete: () => selectedProjectIds.size === 0,
  onSwipe: openMainMenu
});
enableHorizontalSwipe(els.mainMenu.querySelector(".main-menu-panel"), {
  direction: "left",
  canStart: event => selectedListIds.size === 0 && !event.target.closest(".main-menu-footer, [data-open-search], .list-archive-trigger, .active-lists-trigger"),
  canComplete: () => selectedListIds.size === 0,
  onSwipe: closeMainMenu
});
enableListReordering({
  onReorder: placement => reorderTaskLists({ ...placement, archiveState: isAllLists() ? allListsArchive : mainMenuArchive }),
  canReorder: () => !allListsFiltered(),
  isSelectionMode: () => selectedListIds.size > 0,
  isSelected: id => selectedListIds.has(id),
  onLongPress: selectList,
  onSelectOnly: selectList,
  getSelectedIds: () => new Set(selectedListIds)
});
enableListReordering({
  container: document.querySelector("#desktop-nav-lists"),
  onReorder: placement => reorderTaskLists({ ...placement, archiveState: desktopArchive }),
  isSelectionMode: () => selectedListIds.size > 0,
  isSelected: id => selectedListIds.has(id),
  onLongPress: selectList,
  onSelectOnly: selectList,
  getSelectedIds: () => new Set(selectedListIds)
});
document.querySelector("#interface-accent-options").addEventListener("change", async event => {
  const options = event.currentTarget;
  const previous = options.querySelector(".color-options").dataset.preferredAccent;
  const selected = event.target.value;
  options.disabled = true;
  try {
    await settingsDb.setInterfaceAccent(selected);
    renderInterfaceAccent(selected);
  } catch {
    renderInterfaceAccent(previous);
    toast("Не вдалося зберегти акцент");
  } finally {
    options.disabled = false;
  }
});

els.themeToggle.addEventListener("change", async () => {
  const diagnosticOp = diagnostics.start("settings.theme_toggle");
  const previousTheme = manualTheme;
  manualTheme = els.themeToggle.checked ? "dark" : "light";
  renderAppearanceSettings();
  try {
    await diagnostics.bind(diagnosticOp, settingsDb.setTheme)(manualTheme);
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    manualTheme = previousTheme;
    renderAppearanceSettings();
    toast("Не вдалося зберегти тему");
  }
});
els.systemThemeToggle.addEventListener("change", async () => {
  const diagnosticOp = diagnostics.start("settings.system_theme_toggle");
  const previous = useSystemTheme;
  useSystemTheme = els.systemThemeToggle.checked;
  renderAppearanceSettings();
  try {
    await diagnostics.bind(diagnosticOp, settingsDb.setUseSystemTheme)(useSystemTheme);
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    useSystemTheme = previous;
    renderAppearanceSettings();
    toast("Не вдалося зберегти режим теми");
  }
});
els.returnOverdueToggle.addEventListener("change", async () => {
  const diagnosticOp = diagnostics.start("settings.return_overdue_toggle");
  const previous = returnOverdueToInbox;
  returnOverdueToInbox = els.returnOverdueToggle.checked;
  try {
    await diagnostics.bind(diagnosticOp, settingsDb.setReturnOverdueToInbox)(returnOverdueToInbox);
    if (await processOverdueTasks()) renderCurrentTasks();
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    returnOverdueToInbox = previous;
    els.returnOverdueToggle.checked = previous;
    toast("Не вдалося зберегти налаштування");
  }
});
els.searchActiveListsFirstToggle.addEventListener("change", async () => {
  const toggle = els.searchActiveListsFirstToggle;
  const diagnosticOp = diagnostics.start("settings.search_active_lists_first");
  toggle.disabled = true;
  try {
    await diagnostics.bind(diagnosticOp, settingsDb.setSearchActiveListsFirst)(toggle.checked);
    searchActiveListsFirst = toggle.checked;
  } catch (error) {
    diagnostics.error(diagnosticOp, error);
    toggle.checked = searchActiveListsFirst;
    toast("Не вдалося зберегти налаштування");
  } finally { toggle.disabled = false; }
});
els.showEarliestGroupTimeToggle.addEventListener("change", async () => {
  const toggle = els.showEarliestGroupTimeToggle;
  const diagnosticOp = diagnostics.start("settings.show_earliest_group_time");
  toggle.disabled = true;
  try {
    await diagnostics.bind(diagnosticOp, settingsDb.setShowEarliestGroupTime)(toggle.checked);
  } catch (error) {
    diagnostics.error(diagnosticOp, error);
    toggle.checked = showEarliestGroupTime;
    toast("Не вдалося зберегти налаштування");
    return;
  } finally { toggle.disabled = false; }
  showEarliestGroupTime = toggle.checked;
  renderCurrentTasks();
});
els.taskDescriptionExpandedToggle.addEventListener("change", async () => {
  const toggle = els.taskDescriptionExpandedToggle;
  const diagnosticOp = diagnostics.start("settings.task_description_expanded");
  toggle.disabled = true;
  try {
    await diagnostics.bind(diagnosticOp, settingsDb.setTaskDescriptionExpanded)(toggle.checked);
    taskDescriptionExpanded = toggle.checked;
  } catch (error) {
    diagnostics.error(diagnosticOp, error);
    toggle.checked = taskDescriptionExpanded;
    toast("Не вдалося зберегти налаштування");
  } finally { toggle.disabled = false; }
});
els.inboxContinuousAddToggle.addEventListener("change", async () => {
  const toggle = els.inboxContinuousAddToggle;
  const diagnosticOp = diagnostics.start("settings.inbox_continuous_add");
  toggle.disabled = true;
  try {
    await diagnostics.bind(diagnosticOp, settingsDb.setInboxContinuousAdd)(toggle.checked);
    inboxContinuousAdd = toggle.checked;
  } catch (error) {
    diagnostics.error(diagnosticOp, error);
    toggle.checked = inboxContinuousAdd;
    toast("Не вдалося зберегти налаштування");
  } finally { toggle.disabled = false; }
});
els.todayTaskCreationSelect.addEventListener("change", async () => {
  const diagnosticOp = diagnostics.start("settings.today_task_creation_select");
  const select = els.todayTaskCreationSelect;
  select.disabled = true;
  try {
    await diagnostics.bind(diagnosticOp, settingsDb.setTodayTaskCreationMode)(select.value);
    todayTaskCreationMode = select.value;
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    select.value = todayTaskCreationMode;
    toast("Не вдалося зберегти налаштування");
  } finally { select.disabled = false; }
});
els.showCompletedProjectsToggle.addEventListener("change", async () => {
  const toggle = els.showCompletedProjectsToggle;
  const enabled = toggle.checked;
  toggle.disabled = true;
  try {
    await settingsDb.setShowCompletedProjects(enabled);
    showCompletedProjects = enabled;
    renderProjects();
  } catch {
    toggle.checked = showCompletedProjects;
    toast("Не вдалося зберегти налаштування");
  } finally {
    toggle.disabled = false;
  }
});

els.projectPreviewToggle.addEventListener("change", async () => {
  const diagnosticOp = diagnostics.start("settings.project_preview_toggle");
  const previous = projectPreview;
  projectPreview = els.projectPreviewToggle.checked;
  try { await diagnostics.bind(diagnosticOp, settingsDb.setProjectPreview)(projectPreview); delete projectEls.steps.dataset.previewProjectId; }
  catch (_error) { diagnostics.error(diagnosticOp, _error); projectPreview = previous; els.projectPreviewToggle.checked = previous; toast("Не вдалося зберегти налаштування"); }
});
els.startScreenSelect.addEventListener("change", async () => {
  const diagnosticOp = diagnostics.start("settings.start_screen_select");
  const previous = startScreen;
  startScreen = els.startScreenSelect.value;
  try {
    await diagnostics.bind(diagnosticOp, settingsDb.setStartScreen)(startScreen);
    toast("Стартовий екран збережено");
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    startScreen = previous;
    els.startScreenSelect.value = previous;
    toast("Не вдалося зберегти стартовий екран");
  }
});
els.calendarRangeSelect.addEventListener("change", async () => {
  const diagnosticOp = diagnostics.start("settings.calendar_range_select");
  const previous = calendarRangeMode;
  calendarRangeMode = els.calendarRangeSelect.value;
  try { await diagnostics.bind(diagnosticOp, settingsDb.setCalendarRange)(calendarRangeMode); }
  catch (_error) { diagnostics.error(diagnosticOp, _error);
    calendarRangeMode = previous;
    els.calendarRangeSelect.value = previous;
    toast("Не вдалося зберегти період календаря");
  }
});
els.editorBack.addEventListener("click", () => saveAndLeaveTaskEditor({ allowEmptyNew: true, returnToSearch: true }));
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
  const updated = toggleTodayTaskDates(selected, date, new Date().toISOString());
  const diagnosticOp = diagnostics.start("task.bulk_today_mode", { count: updated.length });
  toggleSelectedTodayMode.disabled = true;
  closeTaskSelectionMore({ returnFocus: true });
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
    if (!task || task.listId !== listId) return;
    if (task.sectionId !== sectionId) {
      const diagnosticOp = diagnostics.start("task.move_section", { task: task.id, list: listId, section: sectionId });
      const updatedAt = new Date().toISOString();
      const moved = { ...task, sectionId, position: 0, updatedAt };
      try {
        await diagnostics.bind(diagnosticOp, taskDb.moveToFront)([moved], [task]);
        tasks = (await taskDb.all()).sort(compareTasks);
        renderCurrentTasks();
      } catch (_error) { diagnostics.error(diagnosticOp, _error); toast(_error instanceof DOMException ? "Не вдалося змінити секцію" : _error.message); return; }
    }
  }
  setTaskEditorSectionUI(listId, sectionId);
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
const quickTaskRecognition = createTitleDateField(els.quickTaskTitle, document.querySelector("#quick-task-title-mirror"), document.querySelector("#quick-task-date-dismiss"), (date, time) => {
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
      await addProjectSteps(titles, { sectionId: target.sectionId, description: els.quickTaskDescription.value.trim(), dates: drafts.map(draft => draft.date || (quickTaskManualDate ? quickTaskBaseDate : null)), times: drafts.map(draft => draft.time || quickTaskBaseTime) });
    } else {
      const fromDayPlan = target.kind === "today" || target.kind === "group";
      const date = fromDayPlan ? activePlanDate() : target.date || null;
      const fields = { listId: fromDayPlan || target.kind === "upcoming" ? validTodayDefaultListId() : target.listId,
        sectionId: target.kind === "list-section" ? target.sectionId : null,
        description: els.quickTaskDescription.value.trim(),
        ...(fromDayPlan && activeListId === TODAY_LIST_ID ? todayTaskDates(date, todayTaskCreationMode) : { dueDate: date }),
        position: 0 };
      const grouped = target.kind === "group";
      await diagnostics.bind(diagnosticOp, taskDb.insertBlock)((records, previous) => {
        const block = createTaskBlock(titles, fields, records);
        for (const [index, task] of block.entries()) {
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

function mobileNavigationEnabled() {
  return matchMedia("(max-width: 759px)").matches;
}

function mobileNavigationState() {
  const menuOpen = els.mainMenuOpen.getAttribute("aria-expanded") === "true";
  const settingsOpen = els.settingsOpen.getAttribute("aria-expanded") === "true";
  const listEditorOpen = els.listEditorOpen.getAttribute("aria-expanded") === "true";
  return {
    screen: projectEls.shell.classList.contains("projects-mode") ? "projects" : !upcoming.screen.hidden ? "upcoming" : "list",
    upcomingDate,
    listId: activeListId,
    projectId: !projectEls.screen.hidden ? activeProjectId : null,
    menu: menuOpen,
    allLists: menuOpen && isAllLists(),
    search: openSearchDialogMode(),
    settings: settingsOpen,
    trash: !trashScreen.hidden,
    trashDetail: trashScreen.hidden ? null : trashDetailId,
    completed: !els.completedTasksScreen.hidden,
    completedWeek: !els.completedTasksScreen.hidden ? completedWeekOffset : 0,
    completedDetail: !els.completedTasksScreen.hidden ? completedDetailId : null,
    listEditor: listEditorOpen,
    projectEditor: !projectEls.editor.hidden,
    projectSections: projectEls.sectionsDialog.open,
    projectSectionAction: projectEls.sectionActionDialog.open ? { action: projectEls.sectionActionDialog.dataset.action, ids: [...(sectionDialogScope?.kind === "list" ? selectedListSectionIds : selectedProjectSectionIds)], scope: sectionDialogScope } : null,
    projectDescription: projectEls.descriptionDialog.open,
    taskEditor: !els.editor.hidden && !els.editor.classList.contains("is-closing")
      ? (els.editor.dataset.taskId || "new") : null,
    taskListId: !els.editor.hidden && !els.editor.classList.contains("is-closing")
      ? els.taskListSelect.value : null,
    datePicker: !els.datePickerBackdrop.hidden,
    upcomingCalendar: !upcoming.backdrop.hidden,
    timeDialog: !els.timeDialogBackdrop.hidden,
    attachDialog: !projectEls.attachBackdrop.hidden,
    attachSectionId: attachTargetSectionId,
    convertDialog: !projectEls.convertDialogBackdrop.hidden,
    createFromStepsDialog: !projectEls.createFromStepsBackdrop.hidden,
    createFromStepsMode: projectEls.createFromStepsDialog.dataset.mode,
    completeDialog: !projectEls.completeDialogBackdrop.hidden,
    deleteDialog: !projectEls.deleteDialogBackdrop.hidden,
    overdueDialog: !projectEls.overdueDialogBackdrop.hidden,
    detachDialog: !els.taskDetachDialogBackdrop.hidden,
    taskAttachDialog: !els.taskAttachDialogBackdrop.hidden,
    listDeleteDialog: !els.listSelectionDeleteBackdrop.hidden
  };
}

function sameMobileNavigation(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function mobileNavigationEntry(index, view) {
  return { dimsTasksNavigation: mobileNavSession, index, view };
}

function recordMobileNavigation(alwaysPush = false) {
  if (!mobileNavSession || mobileNavApplying || !mobileNavigationEnabled()) return;
  const view = mobileNavigationState();
  if (sameMobileNavigation(view, mobileNavEntries[mobileNavIndex])) return;
  if (!alwaysPush && mobileNavIndex > 0 && sameMobileNavigation(view, mobileNavEntries[mobileNavIndex - 1])) {
    history.back();
    return;
  }
  mobileNavEntries = mobileNavEntries.slice(0, mobileNavIndex + 1);
  mobileNavEntries.push(view);
  mobileNavIndex++;
  history.pushState(mobileNavigationEntry(mobileNavIndex, view), "");
}

function replaceMobileNavigation() {
  if (!mobileNavSession || !mobileNavigationEnabled()) return;
  const view = mobileNavigationState();
  mobileNavEntries[mobileNavIndex] = view;
  history.replaceState(mobileNavigationEntry(mobileNavIndex, view), "");
}

function scheduleMobileNavigationRecord() {
  if (!mobileNavSession || mobileNavApplying || !mobileNavigationEnabled()) return;
  clearTimeout(mobileNavTimer);
  mobileNavTimer = setTimeout(recordMobileNavigation, 0);
}

async function restoreMobileNavigation(view) {
  const diagnosticOp = diagnostics.start("navigation.history");
  mobileNavApplying = true;
  clearTimeout(mobileNavTimer);
  try {
    const current = mobileNavigationState();
    if (current.search && !view.search) hideGlobalSearch();
    const sameParent = ["screen", "listId", "projectId", "menu", "allLists", "settings", "completed",
      "listEditor", "projectEditor", "taskEditor"].every(key => current[key] === view[key]);
    if (sameParent) {
      if (current.trash && !view.trash) closeTrash({ fromHistory: true });
      if (view.trash && !current.trash) openTrash({ fromHistory: true, detailId: view.trashDetail });
      else if (view.trash && view.trashDetail !== current.trashDetail) showTrashView(view.trashDetail);
      if (current.projectSectionAction && !view.projectSectionAction) closeProjectSectionAction();
      if (view.projectSectionAction && !current.projectSectionAction) restoreProjectSectionAction(view.projectSectionAction);
      if (current.projectSections && !view.projectSections) closeProjectSections();
      if (current.projectDescription && !view.projectDescription) closeProjectDescription();
      if (view.projectSections && !current.projectSections) await openProjectSections();
      if (view.projectDescription && !current.projectDescription) openProjectDescription();
      if (current.timeDialog && !view.timeDialog) closeTimeDialog();
      if (current.datePicker && !view.datePicker) closeDatePicker();
      if (current.upcomingCalendar && !view.upcomingCalendar) closeUpcomingCalendar();
      if (view.upcomingCalendar && !current.upcomingCalendar) openUpcomingCalendar();
      if (current.attachDialog && !view.attachDialog) closeAttachDialog();
      if (current.convertDialog && !view.convertDialog) closeProjectConvertDialog();
      if (current.createFromStepsDialog && !view.createFromStepsDialog) closeCreateFromStepsDialog();
      if (current.detachDialog && !view.detachDialog) closeTaskDetachDialog();
      if (current.taskAttachDialog && !view.taskAttachDialog) closeTaskAttachDialog();
      if (current.listDeleteDialog && !view.listDeleteDialog) closeSelectedListsDeleteDialog();
      if (current.completeDialog && !view.completeDialog) closeProjectCompleteDialog(null);
      if (current.deleteDialog && !view.deleteDialog) closeProjectDeleteDialog(null);
      if (current.overdueDialog && !view.overdueDialog) closeProjectOverdueDialog();
      if (view.completed) {
        completedWeekOffset = view.completedWeek;
        completedDetailId = tasks.some(task => task.id === view.completedDetail && task.status === "completed")
          ? view.completedDetail : null;
        renderCompletedTasks();
      }
      if (view.datePicker && !current.datePicker) {
        editingProjectDate = view.projectEditor;
        openDatePicker(view.projectEditor ? projectEls.dueDate.value : els.date.value,
          view.projectEditor ? projectEls.dueTime.value : els.time.value);
      }
      if (view.timeDialog && !current.timeDialog) openTimeDialog();
      if (view.attachDialog && !current.attachDialog) openAttachDialog(view.attachSectionId || null,
        projectEls.taskList.querySelector(`[data-section-id="${view.attachSectionId || PROJECT_ROOT_SECTION_ID}"] .list-section-add`) || projectEls.editOpen);
      if (view.convertDialog && !current.convertDialog) openProjectConvertDialog();
      if (view.createFromStepsDialog && !current.createFromStepsDialog) openCreateFromStepsDialog(view.createFromStepsMode);
      if (view.detachDialog && !current.detachDialog) openTaskDetachDialog();
      if (view.taskAttachDialog && !current.taskAttachDialog) els.taskAttachProject.click();
      if (view.completeDialog && !current.completeDialog) requestProjectCompletion(Math.max(1, selectedProjectIds.size));
      if (view.deleteDialog && !current.deleteDialog) requestProjectDeletion(Math.max(1, selectedProjectIds.size));
      if (view.overdueDialog && !current.overdueDialog) openProjectOverdueDialog();
      if (view.listDeleteDialog && !current.listDeleteDialog) els.mainMenuDeleteSelected.click();
      if (view.search) showGlobalSearch({ mode: view.search });
      return;
    }
    if (projectEls.sectionActionDialog.open) closeProjectSectionAction();
    if (projectEls.sectionsDialog.open) closeProjectSections();
    if (projectEls.descriptionDialog.open) closeProjectDescription();
    if (!els.timeDialogBackdrop.hidden) closeTimeDialog();
    if (!els.datePickerBackdrop.hidden) closeDatePicker();
    if (!projectEls.attachBackdrop.hidden) closeAttachDialog();
    if (!projectEls.convertDialogBackdrop.hidden) closeProjectConvertDialog();
    if (!projectEls.createFromStepsBackdrop.hidden) closeCreateFromStepsDialog();
    if (!els.taskDetachDialogBackdrop.hidden) closeTaskDetachDialog();
    if (!els.taskAttachDialogBackdrop.hidden) closeTaskAttachDialog();
    if (!els.listSelectionDeleteBackdrop.hidden) closeSelectedListsDeleteDialog();
    if (!projectEls.completeDialogBackdrop.hidden) closeProjectCompleteDialog(null);
    if (!projectEls.deleteDialogBackdrop.hidden) closeProjectDeleteDialog(null);
    if (!projectEls.overdueDialogBackdrop.hidden) closeProjectOverdueDialog();
    if (!els.editor.hidden && !els.editor.classList.contains("is-closing")) {
      await saveAndLeaveTaskEditor({ allowEmptyNew: true });
      if (!els.editor.classList.contains("is-closing")) {
        history.pushState(mobileNavigationEntry(mobileNavIndex, mobileNavigationState()), "");
        return;
      }
    }
    if (!projectEls.editor.hidden) {
      await saveProjectFields({ closeAfter: true });
      if (!projectEls.editor.hidden) return;
    }
    if (!els.listEditor.hidden && els.listEditor.classList.contains("is-open")) {
      await saveActiveListName(null, { fromHistory: true });
      if (els.listEditor.classList.contains("is-open")) return;
    }
    if (!trashScreen.hidden) closeTrash({ fromHistory: true });
    if (!els.completedTasksScreen.hidden) closeCompletedTasks({ fromHistory: true });
    if (!els.settingsScreen.hidden) closeSettings({ fromHistory: true });
    if (!els.mainMenu.hidden) closeMainMenu({ fromHistory: true });
    if (!projectEls.screen.hidden) await closeProject();

    if (view.screen === "projects") {
      openProjects();
      if (view.projectId && projects.some(project => project.id === view.projectId)) openProject(view.projectId, { showOverdue: false });
    } else if (view.screen === "upcoming") {
      openUpcoming({ date: view.upcomingDate || localDateValue() });
    } else {
      openList(lists.some(list => list.id === view.listId) || isDayList(view.listId)
        ? view.listId : INBOX_LIST_ID);
    }
    if (view.menu) openMainMenu({ allLists: view.allLists });
    if (view.settings) openSettings();
    if (view.trash) openTrash({ fromHistory: true, detailId: view.trashDetail });
    if (view.completed) {
      openCompletedTasks();
      completedWeekOffset = view.completedWeek;
      completedDetailId = tasks.some(task => task.id === view.completedDetail && task.status === "completed")
        ? view.completedDetail : null;
      renderCompletedTasks();
    }
    if (view.listEditor && activeList()?.kind === "regular") openListEditor();
    if (view.projectEditor && view.projectId && !projectEls.screen.hidden) openProjectEditor();
    if (view.projectSections) await openProjectSections();
    if (view.projectSectionAction) restoreProjectSectionAction(view.projectSectionAction);
    if (view.projectDescription && !projectEls.editor.hidden) openProjectDescription();
    if (view.taskEditor) {
      const task = tasks.find(item => item.id === view.taskEditor);
      if (task) openTaskDetails(task);
      else if (view.taskEditor === "new") openNewTaskEditor(view.taskListId || activeListId, view.screen === "upcoming" ? "upcoming" : activeListId);
    }
    if (view.datePicker) openDatePicker();
    if (view.upcomingCalendar) openUpcomingCalendar();
    if (view.timeDialog && view.datePicker) openTimeDialog();
    if (view.attachDialog && view.projectId) openAttachDialog(view.attachSectionId || null,
      projectEls.taskList.querySelector(`[data-section-id="${view.attachSectionId || PROJECT_ROOT_SECTION_ID}"] .list-section-add`) || projectEls.editOpen);
    if (view.convertDialog && view.projectId) openProjectConvertDialog();
    if (view.createFromStepsDialog && view.projectId) openCreateFromStepsDialog(view.createFromStepsMode);
    if (view.detachDialog && view.taskEditor) openTaskDetachDialog();
    if (view.taskAttachDialog && view.taskEditor) els.taskAttachProject.click();
    if (view.completeDialog) requestProjectCompletion(Math.max(1, selectedProjectIds.size));
    if (view.deleteDialog) requestProjectDeletion(Math.max(1, selectedProjectIds.size));
    if (view.overdueDialog && view.projectId) openProjectOverdueDialog();
    if (view.listDeleteDialog) els.mainMenuDeleteSelected.click();
    if (view.search) showGlobalSearch({ mode: view.search });
  } finally {
    // The snapshot ignores closing animation frames, so the next user action can be recorded immediately.
    setTimeout(() => { mobileNavApplying = false; scheduleMobileNavigationRecord(); }, 0);
  }
}

function initializeMobileNavigation() {
  if (!mobileNavigationEnabled()) return;
  mobileNavSession = crypto.randomUUID();
  const initial = mobileNavigationState();
  mobileNavEntries = [initial];
  mobileNavIndex = 0;
  history.replaceState(mobileNavigationEntry(0, initial), "");
  new MutationObserver(scheduleMobileNavigationRecord).observe(document.body, {
    subtree: true, childList: true, attributes: true, attributeFilter: ["hidden", "class"]
  });
}

window.addEventListener("popstate", event => {
  if (!mobileNavigationEnabled() || !mobileNavSession) return;
  const entry = event.state;
  if (entry?.dimsTasksNavigation !== mobileNavSession) return;
  const taskId = mobileNavigationState().taskEditor || mobileNavEntries[mobileNavIndex]?.taskEditor;
  const searchOrigin = entry.index < mobileNavIndex && !entry.view.taskEditor && !entry.view.search
    ? searchOriginForTask(taskId) : null;
  mobileNavIndex = entry.index;
  if (searchOrigin) {
    restoreMobileNavigation(searchOrigin).then(() => {
      if (openSearchDialogMode()) replaceMobileNavigation();
    });
  } else {
    restoreMobileNavigation(entry.view);
  }
});


const trashScreen = document.getElementById("trash-screen");
const trashConfirmDialog = document.getElementById("trash-confirm");
const trashRetentionDialog = document.getElementById("trash-retention-dialog");
const trashMenu = document.getElementById("trash-menu");
const trashMenuTrigger = document.getElementById("trash-menu-trigger");
const trashDateFormat = new Intl.DateTimeFormat("uk-UA", { dateStyle: "medium", timeStyle: "short" });
let trashView = { days: DEFAULT_TRASH_RETENTION, entries: [] };
let trashDetailId = null;
let trashExpiryTimer;
let trashBusy = false;

function setTrashMenu(open) {
  trashMenu.hidden = !open;
  trashMenuTrigger.setAttribute("aria-expanded", String(open));
  if (open) document.getElementById("trash-clear").focus();
}

function showTrashView(detailId = null) {
  trashDetailId = trashView.entries.some(entry => entry.id === detailId) ? detailId : null;
  setTrashMenu(false);
  renderTrash();
  scheduleMobileNavigationRecord();
  (trashDetailId ? document.getElementById("trash-detail-title") : document.getElementById("trash-back")).focus();
}

function openTrash({ fromHistory = false, detailId = null } = {}) {
  trashScreen.hidden = false;
  showTrashView(detailId);
  if (!mobileNavigationEnabled() && !fromHistory) history.pushState({ trash: true }, "");
  void inspectTrash();
}

function closeTrash({ fromHistory = false } = {}) {
  if (trashScreen.hidden) return;
  if (!fromHistory && !mobileNavigationEnabled() && history.state?.trash) { history.back(); return; }
  trashScreen.hidden = true;
  trashDetailId = null;
  setTrashMenu(false);
  if (trashConfirmDialog.open) trashConfirmDialog.close();
  if (trashRetentionDialog.open) trashRetentionDialog.close();
  document.getElementById("trash-open").focus({ preventScroll: true });
}

function trashDaysLabel(days) { return days === 2 ? "2 дні" : `${days} днів`; }

function trashEntrySummary(entry) {
  if (entry.type === "project") return `Проєкт · Кількість кроків — ${entry.steps.length}`;
  const type = entry.type === "step" ? "Крок" : "Завдання";
  return entry.sourceTitle ? `${type} · ${entry.sourceTitle}` : type;
}

function trashExpiryLabel(entry) {
  return `Видалиться ${trashDateFormat.format(trashExpiresAt(entry, trashView.days))}`;
}

function renderTrash() {
  if (trashScreen.hidden) return;
  const entry = trashView.entries.find(item => item.id === trashDetailId);
  if (!entry) trashDetailId = null;
  document.getElementById("trash-title").textContent = entry
    ? { project: "Видалений проєкт", step: "Видалений крок", task: "Видалене завдання" }[entry.type] : "Кошик";
  document.getElementById("trash-overview").hidden = Boolean(entry);
  document.getElementById("trash-detail").hidden = !entry;
  trashMenuTrigger.hidden = Boolean(entry) || !trashView.entries.length;
  if (trashMenuTrigger.hidden) setTrashMenu(false);
  document.getElementById("trash-days").textContent = trashDaysLabel(trashView.days);
  if (!entry) {
    document.getElementById("trash-empty").hidden = trashView.entries.length > 0;
    const list = document.getElementById("trash-list");
    const focusedId = list.contains(document.activeElement) ? document.activeElement.dataset.trashId : null;
    list.replaceChildren(...trashView.entries.map(item => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "settings-row";
      button.dataset.trashId = item.id;
      const copy = document.createElement("span");
      copy.className = "settings-copy";
      const title = document.createElement("strong");
      title.textContent = item.entity.title;
      const summary = document.createElement("small");
      summary.textContent = trashEntrySummary(item);
      const expiry = document.createElement("small");
      expiry.textContent = trashExpiryLabel(item);
      const arrow = document.createElement("span");
      arrow.setAttribute("aria-hidden", "true");
      arrow.textContent = "›";
      copy.append(title, summary, expiry);
      button.append(copy, arrow);
      if (focusedId === item.id) queueMicrotask(() => button.focus({ preventScroll: true }));
      return button;
    }));
    return;
  }
  document.getElementById("trash-detail-title").textContent = entry.entity.title;
  const completed = entry.steps.filter(isTaskCompleted).length;
  document.getElementById("trash-detail-summary").textContent = trashEntrySummary(entry)
    + (completed ? ` · Завершено — ${completed}` : "");
  document.getElementById("trash-detail-deleted").textContent = `Видалено ${trashDateFormat.format(Date.parse(entry.createdAt))}`;
  document.getElementById("trash-detail-expiration").textContent = trashExpiryLabel(entry);
  const description = document.getElementById("trash-detail-description");
  description.textContent = entry.entity.description;
  description.hidden = !entry.entity.description;
  const missingParent = entry.type === "step" && !projects.some(project => project.id === entry.entity.projectId);
  const parentEntry = missingParent && trashView.entries.find(item => item.type === "project" && item.entity.id === entry.entity.projectId);
  const help = document.getElementById("trash-parent-help");
  help.hidden = !missingParent;
  help.textContent = parentEntry ? "Проєкт у кошику. Відновіть спочатку проєкт або відновіть крок як окреме завдання."
    : "Проєкт видалено. Цей крок можна відновити як окреме завдання.";
  const parentButton = document.getElementById("trash-parent");
  parentButton.hidden = !parentEntry;
  parentButton.dataset.trashId = parentEntry?.id || "";
  const restore = document.getElementById("trash-restore");
  restore.textContent = missingParent ? "Відновити як окреме завдання"
    : entry.steps.length ? "Відновити проєкт і кроки" : "Відновити";
  restore.dataset.standalone = String(missingParent);
}

async function inspectTrash() {
  clearTimeout(trashExpiryTimer);
  try {
    trashView = await trashDb.inspect();
    renderTrash();
  } catch (error) {
    if (!trashScreen.hidden && localDateValue() === currentLocalDate) toast("Не вдалося прочитати кошик");
  } finally {
    clearTimeout(trashExpiryTimer);
    const next = trashView.entries.reduce((time, entry) => Math.min(time, trashExpiresAt(entry, trashView.days)), Infinity);
    trashExpiryTimer = setTimeout(inspectTrash, Math.min(60000, Math.max(1000, next - Date.now())));
  }
}

function confirmTrashAction(title, description, label) {
  document.getElementById("trash-confirm-title").textContent = title;
  document.getElementById("trash-confirm-copy").textContent = description;
  document.getElementById("trash-confirm-yes").textContent = label;
  trashConfirmDialog.returnValue = "";
  trashConfirmDialog.showModal();
  return new Promise(resolve => {
    trashConfirmDialog.addEventListener("close", () => resolve(trashConfirmDialog.returnValue === "yes"), { once: true });
  });
}

async function runTrashAction(action) {
  if (trashBusy) return;
  trashBusy = true;
  try { await action(); await inspectTrash(); }
  catch (_error) { toast("Не вдалося виконати дію в кошику"); }
  finally { trashBusy = false; }
}

function trashBack() {
  if (!trashMenu.hidden) { setTrashMenu(false); trashMenuTrigger.focus(); }
  else if (trashDetailId) {
    if (!mobileNavigationEnabled() && history.state?.trashDetailId) history.back();
    else showTrashView();
  } else closeTrash();
}

document.getElementById("trash-open").addEventListener("click", () => openTrash());
document.getElementById("trash-back").addEventListener("click", trashBack);
trashMenuTrigger.addEventListener("click", () => setTrashMenu(trashMenu.hidden));
trashScreen.addEventListener("click", event => {
  const id = event.target.closest("[data-trash-id]")?.dataset.trashId;
  if (id) {
    showTrashView(id);
    if (!mobileNavigationEnabled()) history.pushState({ trash: true, trashDetailId: id }, "");
  }
  if (!event.target.closest("#trash-menu, #trash-menu-trigger")) setTrashMenu(false);
});
document.getElementById("trash-restore").addEventListener("click", event => {
  const standalone = event.currentTarget.dataset.standalone === "true";
  void runTrashAction(async () => {
    if (await restoreTrashEntries([trashDetailId], { standalone })) trashBack();
  });
});
document.getElementById("trash-remove").addEventListener("click", () => {
  const id = trashDetailId;
  void runTrashAction(async () => {
    if (await confirmTrashAction("Видалити назавжди?", "Запис і всі вкладені кроки буде остаточно видалено.", "Видалити назавжди")) {
      await trashDb.remove([id]);
      trashBack();
      toast("Запис видалено назавжди");
    }
  });
});
document.getElementById("trash-clear").addEventListener("click", () => {
  void runTrashAction(async () => {
    await inspectTrash();
    const ids = trashView.entries.map(entry => entry.id);
    if (ids.length && await confirmTrashAction("Очистити кошик?",
      `Кількість записів для остаточного видалення — ${ids.length}. Разом із проєктами видаляться їхні вкладені кроки.`,
      "Видалити назавжди")) {
      await trashDb.remove(ids);
      toast("Кошик очищено");
    }
  });
});
document.getElementById("trash-retention-open").addEventListener("click", () => {
  trashRetentionDialog.querySelector(`input[value="${trashView.days}"]`).checked = true;
  trashRetentionDialog.showModal();
});
document.getElementById("trash-retention-cancel").addEventListener("click", () => trashRetentionDialog.close());
document.getElementById("trash-retention-form").addEventListener("submit", event => {
  event.preventDefault();
  const days = Number(new FormData(event.currentTarget).get("days"));
  void runTrashAction(async () => {
    let ids = await trashDb.setRetention(days);
    while (ids.length) {
      if (!await confirmTrashAction("Скоротити строк зберігання?",
        `Одразу буде остаточно видалено записів — ${ids.length}.`, "Зберегти")) return;
      ids = await trashDb.setRetention(days, ids);
    }
    trashRetentionDialog.close();
    toast("Строк зберігання збережено");
  });
});

initializeApp({ openStartScreen: true }).then(() => {
  initializeMobileNavigation();
  scheduleDateChangeCheck();
}).catch(() => toast("Не вдалося відкрити локальне сховище")).finally(() => {
  document.documentElement.dataset.appearanceReady = "";
});

const favoritesDialog = document.querySelector("#favorites");
const favoritesResults = document.querySelector("#favorites-results");
let favoriteWrite = Promise.resolve();

function favoriteSelection(store, ids) {
  return (store === "tasks" ? tasks : projects).filter(record => ids.has(record.id));
}

function favoriteActionLabel(isFavorite) {
  return isFavorite ? "Прибрати з улюбленого" : "Додати до улюбленого";
}

function syncFavoriteAction(kind, records) {
  const button = document.querySelector("#" + kind + "-favorite-action");
  button.hidden = !records.length;
  button.lastElementChild.textContent = favoriteActionLabel(records.length && records.every(record => record.isFavorite));
}

function syncFavoriteToggle(kind, record) {
  const button = document.querySelector("#" + kind + "-favorite");
  button.hidden = !record;
  button.setAttribute("aria-pressed", String(record?.isFavorite === true));
  button.setAttribute("aria-label", favoriteActionLabel(record?.isFavorite));
  syncFavoriteAction(kind, record ? [record] : []);
}

function toggleFavorites(store, records) {
  if (!records.length) return;
  const ids = new Set(records.map(record => record.id));
  favoriteWrite = favoriteWrite.then(async () => {
    if (!ensureCurrentDay()) return;
    const updates = new Map();
    const scope = favoriteSelection(store, ids);
    if (!scope.length) return;
    const isFavorite = !scope.every(record => record.isFavorite === true);
    const updatedAt = new Date().toISOString();
    await transact(store, "readwrite", (_tx, stores) => {
      for (const { id } of scope) {
        const request = stores[store].get(id);
        request.onsuccess = () => {
          if (!request.result) return;
          const changes = { isFavorite, updatedAt, ...(request.result.isFavorite !== isFavorite && { lastEditedAt: updatedAt }) };
          stores[store].put({ ...request.result, ...changes });
          updates.set(id, changes);
        };
      }
    });
    const apply = record => updates.has(record.id) ? { ...record, ...updates.get(record.id) } : record;
    if (store === "tasks") tasks = tasks.map(apply);
    else projects = projects.map(apply);
    syncFavoriteToggle("task", tasks.find(task => task.id === els.editor.dataset.taskId));
    syncFavoriteToggle("project", projects.find(project => project.id === activeProjectId));
    if (updates.size) toast(isFavorite ? "Додано до улюбленого" : "Прибрано з улюбленого");
  }).catch(() => toast("Не вдалося змінити улюблене"));
}

function renderFavorites() {
  favoritesResults.replaceChildren();
  for (const { type, title, records } of [
    { type: "task", title: "Завдання", records: tasks },
    { type: "project", title: "Проєкти", records: projects }
  ]) {
    const favorites = records.filter(record => record.isFavorite === true)
      .sort((a, b) => a.title.localeCompare(b.title, "uk"));
    if (!favorites.length) continue;
    const heading = document.createElement("h3");
    heading.textContent = title;
    const list = document.createElement("ul");
    for (const record of favorites) {
      const row = document.createElement("li");
      row.className = "global-search-result";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "global-search-open";
      button.textContent = record.title;
      if (type === "task") {
        const context = document.createElement("span");
        context.className = "global-search-meta";
        const project = projects.find(item => item.id === record.projectId);
        const list = lists.find(item => item.id === record.listId);
        context.textContent = project?.title || (list ? displayListTitle(list) : "");
        if (context.textContent) button.append(context);
      }
      button.addEventListener("click", () => {
        favoritesDialog.close();
        closeMainMenu({ fromHistory: true });
        if (type === "task") openTaskDetails(record);
        else {
          openProjects();
          openProject(record.id, { showOverdue: false });
        }
      });
      row.append(button);
      list.append(row);
    }
    favoritesResults.append(heading, list);
  }
  if (!favoritesResults.childElementCount) {
    const empty = document.createElement("p");
    empty.className = "global-search-meta";
    empty.textContent = "Торкніться зірочки у відкритому завданні чи проєкті, щоб додати його сюди.";
    favoritesResults.append(empty);
  }
}

document.querySelector("#favorites-open").addEventListener("click", async () => {
  await favoriteWrite;
  if (favoritesDialog.open) return;
  renderFavorites();
  favoritesDialog.showModal();
});
document.querySelector("#favorites-close").addEventListener("click", () => favoritesDialog.close());

for (const { id, store, selected, close } of [
  { id: "task", store: "tasks", selected: () => [els.editor.dataset.taskId], close: () => {
    closeTaskActionsMenu();
    els.taskActionsTrigger.focus();
  } },
  { id: "project", store: "projects", selected: () => [activeProjectId], close: () => closeProjectActions({ focus: true }) },
  { id: "selected-task", store: "tasks", selected: () => selectedTaskIds, close: () => closeTaskSelectionMore({ returnFocus: true }) },
  { id: "selected-upcoming", store: "tasks", selected: () => selectedTaskIds, close: () => closeUpcomingMenu({ restoreFocus: true }) },
  { id: "selected-step", store: "tasks", selected: () => selectedTaskIds, close: () => closeProjectSelectionMore({ focus: true }) },
  { id: "selected-project", store: "projects", selected: () => selectedProjectIds, close: () => {
    setOverviewSelectionMenu(false);
    overviewSelectionMore.focus();
  } }
]) {
  const toggle = () => toggleFavorites(store, favoriteSelection(store, new Set(selected())));
  document.querySelector("#" + id + "-favorite")?.addEventListener("click", toggle);
  document.querySelector("#" + id + "-favorite-action").addEventListener("click", () => {
    close();
    toggle();
  });
}
