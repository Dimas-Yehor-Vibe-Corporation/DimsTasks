// Proactive attention on Today and the separate stale-task review screen.
const attentionSection = document.querySelector("#today-attention");
const attentionList = document.querySelector("#today-attention-list");
const staleReviewScreen = document.querySelector("#stale-review-screen");
const staleReviewList = document.querySelector("#stale-review-list");
const attentionSettings = document.querySelector("#attention-settings");
const attentionTypesLabel = { projects: "Проєкти без наступного кроку", active: "Застарілі завдання в активних списках",
  archived: "Застарілі завдання в архіві", backup: "Резервна копія" };
let attentionRecord = createAttentionRecord(Date.now());
let attentionReady = false;
let attentionTimer;
let attentionCheckRunning = false;
let attentionCheckPending = false;
let attentionRevision = 0;
let staleReviewTab = "active";
let staleReviewSelections = { active: new Set(), archived: new Set() };
let staleReviewTaskId = null;
let attentionViewKey = "";
let staleViewKey = "";
let projectAttentionSettingsKey = "";

function attentionData() { return { tasks, lists, projects }; }

// Serialize changes against the current database record, including changes in another tab.
async function changeAttention(transform) {
  const revision = ++attentionRevision;
  const updated = await readwriteSnapshot(["settings", "tasks", "lists", "projects"], (data, stores) => {
    const now = Date.now();
    const previous = data.settings.find(record => record.id === ATTENTION_SETTINGS_ID);
    const record = createAttentionRecord(now, previous);
    const candidates = attentionCandidates(data, record, now);
    const next = transform(clearResolvedAttention(record, candidates), now, candidates);
    if (JSON.stringify(previous) === JSON.stringify(next)) return next;
    const saved = { ...next, updatedAt: new Date(now).toISOString() };
    stores.settings.put(saved);
    return saved;
  });
  if (revision === attentionRevision) {
    attentionRecord = updated;
    renderAttentionSettings();
    renderAttentionViews();
  }
  return updated;
}

async function initializeAttention() {
  await changeAttention(record => record);
  attentionReady = true;
  renderAttentionViews();
}

function queueAttentionCheck() {
  if (!attentionReady) return;
  if (attentionCheckRunning) { attentionCheckPending = true; return; }
  clearTimeout(attentionTimer);
  attentionTimer = setTimeout(checkAttention, 0);
}

async function checkAttention() {
  attentionCheckRunning = true;
  const revision = attentionRevision;
  try {
    const previous = await appDb.get("settings", ATTENTION_SETTINGS_ID);
    if (revision !== attentionRevision) return;
    const now = Date.now();
    const record = createAttentionRecord(now, previous);
    if (!previous || clearResolvedAttention(record, attentionCandidates(attentionData(), record, now)) !== record) {
      await changeAttention(current => current);
    } else {
      attentionRecord = record;
      renderAttentionSettings();
      renderAttentionViews();
    }
  } catch (error) { diagnostics.error(diagnostics.start("attention.check"), error); }
  finally {
    attentionCheckRunning = false;
    clearTimeout(attentionTimer);
    attentionTimer = setTimeout(checkAttention, attentionCheckPending ? 0 : 30000);
    attentionCheckPending = false;
  }
}

function startAttention() {
  document.addEventListener("visibilitychange", queueAttentionCheck);
  window.addEventListener("focus", queueAttentionCheck);
  window.addEventListener("pageshow", queueAttentionCheck);
  queueAttentionCheck();
}

function attentionAction(label, action, type, id = null) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "secondary-action";
  button.textContent = label;
  button.dataset.attentionAction = action;
  button.dataset.attentionType = type;
  if (id !== null) button.dataset.attentionId = id;
  return button;
}

function createAttentionCard(type, project = null) {
  const row = document.createElement("li");
  row.className = "attention-card";
  row.dataset.attentionType = type;
  if (project) row.dataset.attentionId = project.id;
  const copy = document.createElement("div");
  const title = document.createElement("strong");
  const subtitle = document.createElement("small");
  title.textContent = project?.title || "Резервна копія";
  subtitle.textContent = project ? "Немає наступного кроку" : attentionRecord.lastBackupAt
    ? `Остання копія: ${fullDateFormatter.format(new Date(attentionRecord.lastBackupAt))}` : "Ще немає підтвердженої копії";
  copy.append(title, subtitle);
  const actions = document.createElement("div");
  actions.className = "attention-actions";
  actions.append(attentionAction(project ? "Відкрити проєкт" : "Створити копію", "open", type, project?.id),
    attentionAction("Відкласти", "review", type, project?.id));
  row.append(copy, actions);
  return row;
}

function createStaleMenuItem() {
  const button = document.createElement("button");
  button.id = "main-menu-stale-review";
  button.type = "button";
  button.className = "main-menu-item";
  const icon = document.createElement("span");
  icon.className = "calendar-icon";
  icon.setAttribute("aria-hidden", "true");
  const label = document.createElement("span");
  label.className = "main-menu-label";
  label.textContent = "Застарілі завдання";
  const count = document.createElement("span");
  count.className = "main-menu-count";
  count.dataset.staleCount = "";
  button.append(icon, count, label);
  button.addEventListener("click", () => openStaleReview());
  const now = Date.now();
  updateStaleCount(count, dueAttention(attentionCandidates(attentionData(), attentionRecord, now), attentionRecord, now));
  return button;
}

function updateStaleCount(element, due) {
  const count = due.active.length + due.archived.length;
  element.textContent = String(count);
  element.hidden = count === 0;
  element.setAttribute("aria-label", `Завдань для перегляду: ${count}`);
}

function renderAttentionViews() {
  if (!attentionReady) return;
  const now = Date.now();
  const candidates = attentionCandidates(attentionData(), attentionRecord, now);
  const due = dueAttention(candidates, attentionRecord, now);
  const showToday = activeListId === TODAY_LIST_ID && (due.projects.length || due.backup);
  attentionSection.hidden = !showToday;
  const key = JSON.stringify([due.projects.map(project => [project.id, project.title]), due.backup, attentionRecord.lastBackupAt]);
  if (key !== attentionViewKey) {
    attentionViewKey = key;
    attentionList.replaceChildren(...due.projects.map(project => createAttentionCard("projects", project)),
      ...(due.backup ? [createAttentionCard("backup")] : []));
  }
  const count = document.querySelector("[data-stale-count]");
  if (count) updateStaleCount(count, due);
  renderStaleReview(candidates, due);
}

function createStaleReviewRow(task, dueIds) {
  const row = document.createElement("li");
  row.className = "stale-review-row";
  row.dataset.staleId = task.id;
  const select = document.createElement("input");
  select.type = "checkbox";
  select.checked = staleReviewSelections[staleReviewTab].has(task.id);
  select.setAttribute("aria-label", `Вибрати: ${task.title}`);
  const open = document.createElement("button");
  open.type = "button";
  open.className = "stale-task-open";
  const title = document.createElement("strong");
  title.textContent = task.title;
  const meta = document.createElement("small");
  const date = fullDateFormatter.format(new Date(attentionEditedAt(task)));
  const list = displayListTitle(lists.find(item => item.id === task.listId));
  meta.textContent = [list, `Без змін з ${date}`, !dueIds.has(task.id) && (attentionRecord.preferences[staleReviewTab].enabled ? "Нагадування відкладено" : "Нагадування вимкнено")].filter(Boolean).join(" · ");
  open.append(title, meta);
  row.append(select, open);
  return row;
}

function renderStaleReview(candidates, due) {
  if (staleReviewScreen.hidden) return;
  const now = Date.now();
  candidates ??= attentionCandidates(attentionData(), attentionRecord, now);
  due ??= dueAttention(candidates, attentionRecord, now);
  const records = candidates[staleReviewTab];
  const ids = new Set(records.map(task => task.id));
  staleReviewSelections[staleReviewTab] = new Set([...staleReviewSelections[staleReviewTab]].filter(id => ids.has(id)));
  document.querySelector("#stale-review-panel").setAttribute("aria-labelledby", `stale-${staleReviewTab}-tab`);
  for (const tab of staleReviewScreen.querySelectorAll("[data-stale-tab]")) {
    const type = tab.dataset.staleTab;
    tab.setAttribute("aria-selected", String(type === staleReviewTab));
    tab.querySelector("span").textContent = String(candidates[type].length);
  }
  const dueIds = new Set(due[staleReviewTab].map(task => task.id));
  const key = JSON.stringify([staleReviewTab, records.map(task => [task.id, task.title, task.listId, attentionEditedAt(task), dueIds.has(task.id)]), attentionRecord.preferences[staleReviewTab].enabled]);
  if (key !== staleViewKey) {
    staleViewKey = key;
    staleReviewList.replaceChildren(...records.map(task => createStaleReviewRow(task, dueIds)));
  }
  for (const row of staleReviewList.children) row.querySelector("input").checked = staleReviewSelections[staleReviewTab].has(row.dataset.staleId);
  document.querySelector("#stale-review-empty").hidden = records.length > 0;
  const all = document.querySelector("#stale-select-all");
  all.disabled = !records.length;
  all.setAttribute("aria-pressed", String(records.length > 0 && staleReviewSelections[staleReviewTab].size === records.length));
  document.querySelector("#stale-review-count").textContent = `Вибрано: ${staleReviewSelections[staleReviewTab].size}`;
  document.querySelector("#stale-review-selected").disabled = staleReviewSelections[staleReviewTab].size === 0;
  document.querySelector("#stale-review-snooze").disabled = records.length === 0;
}

function openStaleReview({ fromHistory = false, tab = null } = {}) {
  const opening = staleReviewScreen.hidden;
  if (opening) {
    staleReviewTaskId = null;
    const now = Date.now();
    const due = dueAttention(attentionCandidates(attentionData(), attentionRecord, now), attentionRecord, now);
    staleReviewTab = tab || (!due.active.length && due.archived.length ? "archived" : "active");
    staleReviewSelections = { active: new Set(), archived: new Set() };
  } else if (tab && tab !== staleReviewTab) {
    staleReviewTab = tab;
  }
  staleReviewScreen.hidden = false;
  if (opening) staleReviewScreen.scrollTop = 0;
  renderStaleReview();
  if (opening && !mobileNavigationEnabled() && !fromHistory) history.pushState({ staleReview: true }, "");
  if (opening) document.querySelector("#stale-review-back").focus({ preventScroll: true });
}

function closeStaleReview({ fromHistory = false } = {}) {
  if (staleReviewScreen.hidden) return;
  if (!fromHistory && !mobileNavigationEnabled() && history.state?.staleReview) { history.back(); return; }
  staleReviewScreen.hidden = true;
  staleReviewSelections = { active: new Set(), archived: new Set() };
  document.querySelector("#main-menu-stale-review")?.focus({ preventScroll: true });
}

async function saveAttentionAction(type, ids, snoozeDays = null) {
  try {
    await changeAttention((record, now) => suppressAttention(record, type, ids, now, snoozeDays));
    toast("Нагадування відкладено");
  } catch { toast("Не вдалося відкласти нагадування"); }
}

attentionList.addEventListener("click", event => {
  const button = event.target.closest("[data-attention-action]");
  if (!button) return;
  const { attentionAction: action, attentionType: type, attentionId: id } = button.dataset;
  if (action === "review") { void saveAttentionAction(type, [id || null]); return; }
  if (type === "projects") { openProjects(); openProject(id); }
  else {
    openSettings();
    document.querySelector("#settings-backup-heading").closest("details").open = true;
    requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector("#settings-backup-heading").scrollIntoView({ block: "start" })));
  }
});

document.querySelector("#stale-review-back").addEventListener("click", () => closeStaleReview());
staleReviewScreen.addEventListener("keydown", event => {
  if (event.key === "Escape") { event.preventDefault(); closeStaleReview(); }
  else if (event.target.matches("[data-stale-tab]") && ["ArrowLeft", "ArrowRight"].includes(event.key)) {
    event.preventDefault();
    const other = staleReviewScreen.querySelector(`[data-stale-tab="${staleReviewTab === "active" ? "archived" : "active"}"]`);
    other.click();
    other.focus();
  }
});
staleReviewScreen.querySelectorAll("[data-stale-tab]").forEach(button => button.addEventListener("click", () => {
  if (staleReviewTab === button.dataset.staleTab) return;
  staleReviewTab = button.dataset.staleTab;
  renderStaleReview();
  scheduleMobileNavigationRecord();
}));
document.querySelector("#stale-select-all").addEventListener("click", () => {
  const ids = [...staleReviewList.children].map(row => row.dataset.staleId);
  staleReviewSelections[staleReviewTab] = staleReviewSelections[staleReviewTab].size === ids.length ? new Set() : new Set(ids);
  renderStaleReview();
});
staleReviewList.addEventListener("change", event => {
  const id = event.target.closest("[data-stale-id]")?.dataset.staleId;
  if (!id || event.target.type !== "checkbox") return;
  if (event.target.checked) staleReviewSelections[staleReviewTab].add(id); else staleReviewSelections[staleReviewTab].delete(id);
  renderStaleReview();
});
staleReviewList.addEventListener("click", event => {
  const id = event.target.closest(".stale-task-open")?.closest("[data-stale-id]")?.dataset.staleId;
  const task = tasks.find(item => item.id === id);
  if (!task) return;
  staleReviewTaskId = task.id;
  closeStaleReview({ fromHistory: true });
  closeMainMenu({ fromHistory: true });
  openTaskDetails(task);
});
document.querySelector("#stale-review-selected").addEventListener("click", async () => {
  const type = staleReviewTab;
  const ids = [...staleReviewSelections[staleReviewTab]];
  staleReviewSelections[staleReviewTab].clear();
  await saveAttentionAction(type, ids);
  renderStaleReview();
});
document.querySelector("#stale-review-snooze").addEventListener("click", () => saveAttentionAction(staleReviewTab, [null]));

function reopenStaleReviewAfterTask(taskId) {
  if (staleReviewTaskId !== taskId) return;
  staleReviewTaskId = null;
  openMainMenu({ fromHistory: true });
  openStaleReview({ fromHistory: true, tab: staleReviewTab });
}

// Settings use separate controls for eligibility age, repeat interval, enablement and snooze.
function attentionUntilLabel(until) {
  return Number.isFinite(until) ? `Відкладено до ${fullDateFormatter.format(new Date(until))} · ${localTimeValue(new Date(until))}` : "Відкладено";
}

function renderProjectAttentionSettings(now) {
  const container = document.querySelector("#attention-projects-postponed");
  const eligible = attentionCandidates(attentionData(), attentionRecord, now).projects;
  const postponed = eligible.flatMap(project => {
    const item = attentionRecord.suppressed.find(item => item.type === "projects" && item.id === project.id);
    const until = item && attentionSuppressedUntil(attentionRecord, item);
    return until > now ? [{ project, until }] : [];
  });
  const key = JSON.stringify(postponed.map(({ project, until }) => [project.id, project.title, until]));
  if (key === projectAttentionSettingsKey) return;
  projectAttentionSettingsKey = key;
  container.hidden = postponed.length === 0;
  container.replaceChildren(...postponed.map(({ project, until }) => {
    const row = document.createElement("div");
    row.className = "attention-setting";
    const title = document.createElement("strong");
    title.textContent = project.title;
    const actions = document.createElement("div");
    actions.className = "attention-actions";
    const status = document.createElement("small");
    status.textContent = attentionUntilLabel(until);
    const resume = attentionAction("Відновити нагадування", "resume", "projects", project.id);
    resume.setAttribute("aria-label", `Відновити нагадування: ${project.title}`);
    actions.append(resume, status);
    row.append(title, actions);
    return row;
  }));
}

function renderAttentionSettings() {
  for (const input of attentionSettings.querySelectorAll("[data-attention-field]")) {
    if (document.activeElement === input && input.type === "number") continue;
    const value = attentionRecord.preferences[input.dataset.attentionType][input.dataset.attentionField];
    if (input.type === "checkbox") input.checked = value; else input.value = value;
  }
  const now = Date.now();
  for (const status of attentionSettings.querySelectorAll("[data-attention-status]")) {
    const type = status.dataset.attentionStatus;
    const item = attentionRecord.suppressed.find(item => item.type === type && item.id === null && attentionSuppressedUntil(attentionRecord, item) > now);
    const until = item && attentionSuppressedUntil(attentionRecord, item);
    status.textContent = item ? attentionUntilLabel(until) : "";
    status.parentElement.querySelector('[data-attention-action="resume"]').hidden = !item;
  }
  renderProjectAttentionSettings(now);
}

function createAttentionSetting(type) {
  const section = document.createElement("section");
  section.className = "attention-setting backup-setting";
  const heading = document.createElement("h4");
  heading.textContent = attentionTypesLabel[type];
  section.append(heading);
  const addField = (field, label) => {
    const row = document.createElement("label");
    row.className = "backup-prefix-field attention-setting-row";
    row.dataset.settingsKeywords = attentionTypesLabel[type];
    const text = document.createElement("span");
    text.textContent = label;
    const input = document.createElement("input");
    input.id = `attention-${type}-${field}`;
    input.dataset.attentionType = type;
    input.dataset.attentionField = field;
    input.type = field === "enabled" ? "checkbox" : "number";
    if (field !== "enabled") { input.min = "1"; input.step = "1"; input.inputMode = "numeric"; }
    row.append(text);
    if (field === "enabled") {
      const control = document.createElement("span");
      control.className = "theme-switch";
      const knob = document.createElement("span");
      knob.setAttribute("aria-hidden", "true");
      input.setAttribute("role", "switch");
      control.append(input, knob);
      row.append(control);
    } else row.append(input);
    section.append(row);
  };
  addField("enabled", "Нагадувати");
  if ("age" in ATTENTION_DEFAULTS[type]) addField("age", type === "archived" ? "Без змін, місяців" : "Без змін, днів");
  addField("repeat", type === "archived" ? "Повторювати через, місяців" : "Повторювати через, днів");
  const actions = document.createElement("div");
  actions.className = "attention-actions";
  const status = document.createElement("small");
  status.dataset.attentionStatus = type;
  actions.append(attentionAction("Відкласти на день", "snooze", type), attentionAction("Відновити нагадування", "resume", type), status);
  section.append(actions);
  if (type === "projects") {
    const postponed = document.createElement("div");
    postponed.id = "attention-projects-postponed";
    postponed.hidden = true;
    section.append(postponed);
  }
  return section;
}
attentionSettings.append(...ATTENTION_TYPES.map(createAttentionSetting));
attentionSettings.addEventListener("change", async event => {
  const input = event.target.closest("[data-attention-field]");
  if (!input) return;
  const { attentionType: type, attentionField: field } = input.dataset;
  const value = input.type === "checkbox" ? input.checked : Number(input.value);
  if (input.type !== "checkbox" && !validAttentionInterval(value)) {
    input.value = attentionRecord.preferences[type][field];
    toast("Вкажіть додатне ціле число");
    return;
  }
  try {
    await changeAttention(record => ({ ...record, preferences: { ...record.preferences,
      [type]: { ...record.preferences[type], [field]: value } } }));
  } catch {
    const previous = attentionRecord.preferences[type][field];
    if (input.type === "checkbox") input.checked = previous; else input.value = previous;
    toast("Не вдалося зберегти налаштування");
  }
});
attentionSettings.addEventListener("click", async event => {
  const button = event.target.closest("[data-attention-action]");
  if (!button) return;
  const { attentionAction: action, attentionType: type, attentionId: id = null } = button.dataset;
  if (action === "snooze") await saveAttentionAction(type, [null], 1);
  else if (action === "resume") {
    try { await changeAttention(record => resumeAttention(record, type, id)); }
    catch { toast("Не вдалося відновити нагадування"); }
  }
});

async function markAttentionBackupSaved(time = Date.now()) {
  try { await changeAttention(record => recordSuccessfulBackup(record, time)); }
  catch { toast("Копію створено, але час збереження не вдалося записати"); }
}
