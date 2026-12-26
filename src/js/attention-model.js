// Local proactive reminders. These rules are independent of task reminder delivery.
const ATTENTION_SETTINGS_ID = "attention";
const ATTENTION_DEFAULTS = Object.freeze({
  projects: { enabled: true, repeat: 1 },
  active: { enabled: true, age: 30, repeat: 3 },
  archived: { enabled: true, age: 6, repeat: 1 },
  backup: { enabled: true, repeat: 3 }
});
const ATTENTION_TYPES = Object.keys(ATTENTION_DEFAULTS);

function validAttentionInterval(value) {
  return Number.isSafeInteger(value) && value >= 1;
}

function validAttentionMoment(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

function validAttentionRecord(record) {
  return record && ATTENTION_TYPES.every(type => {
    const preference = record.preferences?.[type];
    return preference && typeof preference.enabled === "boolean" && validAttentionInterval(preference.repeat)
      && (!("age" in ATTENTION_DEFAULTS[type]) || validAttentionInterval(preference.age));
  }) && (record.lastBackupAt === null || validAttentionMoment(record.lastBackupAt))
    && Array.isArray(record.suppressed) && record.suppressed.every(item => item && ATTENTION_TYPES.includes(item.type)
      && (item.id === null || typeof item.id === "string" && item.id.length > 0)
      && (item.reviewedAt === null || validAttentionMoment(item.reviewedAt))
      && (item.snoozedUntil === null || validAttentionMoment(item.snoozedUntil))
      && (item.reviewedAt !== null || item.snoozedUntil !== null)
      && (item.type !== "backup" || item.id === null))
    && new Set(record.suppressed.map(item => JSON.stringify([item.type, item.id]))).size === record.suppressed.length;
}

function createAttentionRecord(now, previous) {
  const timestamp = new Date(now).toISOString();
  const preferences = Object.fromEntries(ATTENTION_TYPES.map(type => {
    const defaults = ATTENTION_DEFAULTS[type];
    const stored = previous?.preferences?.[type];
    return [type, { enabled: typeof stored?.enabled === "boolean" ? stored.enabled : defaults.enabled,
      repeat: validAttentionInterval(stored?.repeat) ? stored.repeat : defaults.repeat,
      ...("age" in defaults && { age: validAttentionInterval(stored?.age) ? stored.age : defaults.age }) }];
  }));
  return { id: ATTENTION_SETTINGS_ID, entityVersion: 1, createdAt: validAttentionMoment(previous?.createdAt) ? previous.createdAt : timestamp,
    updatedAt: validAttentionMoment(previous?.updatedAt) ? previous.updatedAt : timestamp,
    preferences, lastBackupAt: validAttentionMoment(previous?.lastBackupAt) ? previous.lastBackupAt : null,
    suppressed: validAttentionRecord(previous) ? previous.suppressed : [] };
}

// Calendar months retain the local time and clamp the day at the end of shorter months.
function attentionAdvance(timestamp, amount, months = false) {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return NaN;
  if (months) {
    const day = date.getDate();
    date.setDate(1);
    date.setMonth(date.getMonth() + amount);
    const end = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    date.setDate(Math.min(day, end));
  } else date.setDate(date.getDate() + amount);
  return Number.isFinite(date.getTime()) ? date.getTime() : Infinity;
}

function attentionEditedAt(task) {
  const edited = Date.parse(task.lastEditedAt);
  return Number.isFinite(edited) ? edited : Date.parse(task.createdAt);
}

function attentionCandidates({ tasks, lists, projects }, record, now) {
  const listMap = new Map(lists.map(list => [list.id, list]));
  const today = formatLocalDate(new Date(now));
  const stale = { active: [], archived: [] };
  for (const task of visibleProjectTasks(tasks, projects)) {
    if (isTaskCompleted(task)) continue;
    // A date-only deadline is still in the future until that local day starts.
    if (task.dueDate && (task.dueDate > today || task.dueDate === today && task.dueTime
      && new Date(`${task.dueDate}T${task.dueTime}`).getTime() > now)) continue;
    const type = isListArchived(listMap.get(task.listId)) ? "archived" : "active";
    const edited = attentionEditedAt(task);
    if (Number.isFinite(edited) && attentionAdvance(edited, record.preferences[type].age, type === "archived") <= now) stale[type].push(task);
  }
  for (const records of Object.values(stale)) records.sort((a, b) => attentionEditedAt(a) - attentionEditedAt(b) || a.id.localeCompare(b.id));
  const missingSteps = projects.filter(project => project.status === "active" && !currentProjectTask(tasks, project.id, projects));
  const backupDue = attentionAdvance(Date.parse(record.lastBackupAt || record.createdAt), record.preferences.backup.repeat) <= now;
  return { ...stale, projects: missingSteps, backup: backupDue };
}

function attentionSuppressedUntil(record, item) {
  return Math.max(item.snoozedUntil === null ? 0 : Date.parse(item.snoozedUntil),
    item.reviewedAt === null ? 0 : attentionAdvance(Date.parse(item.reviewedAt), record.preferences[item.type].repeat, item.type === "archived"));
}

function attentionIsDue(record, type, id, now) {
  if (!record.preferences[type].enabled) return false;
  return !record.suppressed.some(item => item.type === type && (item.id === null || item.id === id)
    && attentionSuppressedUntil(record, item) > now);
}

function dueAttention(candidates, record, now) {
  return { projects: candidates.projects.filter(project => attentionIsDue(record, "projects", project.id, now)),
    active: candidates.active.filter(task => attentionIsDue(record, "active", task.id, now)),
    archived: candidates.archived.filter(task => attentionIsDue(record, "archived", task.id, now)),
    backup: candidates.backup && attentionIsDue(record, "backup", null, now) };
}

function suppressAttention(record, type, ids, now, snoozeDays = null) {
  const target = new Set(ids);
  const suppressed = record.suppressed.filter(item => item.type !== type || !target.has(item.id));
  return { ...record, suppressed: [...suppressed, ...ids.map(id => ({ type, id,
    reviewedAt: snoozeDays === null ? new Date(now).toISOString() : null,
    snoozedUntil: snoozeDays === null ? null : new Date(attentionAdvance(now, snoozeDays)).toISOString() }))] };
}

function resumeAttention(record, type, id = null) {
  return { ...record, suppressed: record.suppressed.filter(item => item.type !== type || item.id !== id) };
}

function clearResolvedAttention(record, candidates) {
  const eligible = Object.fromEntries(["projects", "active", "archived"].map(type => [type, new Set(candidates[type].map(item => item.id))]));
  const suppressed = record.suppressed.filter(item => item.id === null || eligible[item.type]?.has(item.id));
  return suppressed.length === record.suppressed.length ? record : { ...record, suppressed };
}

function recordSuccessfulBackup(record, now) {
  const timestamp = new Date(now).toISOString();
  if (record.lastBackupAt && record.lastBackupAt >= timestamp) return record;
  return { ...record, lastBackupAt: timestamp, suppressed: record.suppressed.filter(item => item.type !== "backup") };
}
