// Task reminder rules. Keep this file free of the DOM and IndexedDB.
//
// Task.reminder is null or { kind, at, offsetMinutes, stopped, delivery }:
//   kind "at"         fires at the local wall-clock time `at` (YYYY-MM-DDTHH:mm);
//   kind "before-due" fires `offsetMinutes` before the task deadline.
// `delivery` describes one planned time (`base`). When the deadline or the default time
// moves the planned time, the old delivery no longer matches and the reminder is armed again.
const DEFAULT_REMINDER_TIME = "10:00";
let reminderDefaultTime = DEFAULT_REMINDER_TIME;
const REMINDER_MAX_OFFSET = 366 * 1440;
const REMINDER_SNOOZE_MINUTES = [15, 60, 240];

function validLocalDateTime(value) {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d$/.test(value)) return false;
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  return !Number.isNaN(date.getTime()) && formatLocalDate(date) === value.slice(0, 10);
}

function localDateTimeValue(date) {
  return `${formatLocalDate(date)}T${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function normalizeReminderTime(value) {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : DEFAULT_REMINDER_TIME;
}

function createReminder({ kind, at = null, offsetMinutes = null }) {
  return { kind, at: kind === "at" ? at : null, offsetMinutes: kind === "before-due" ? offsetMinutes : null,
    stopped: false, delivery: null };
}

function validReminder(value) {
  if (value == null) return true;
  if (typeof value !== "object" || Array.isArray(value) || typeof value.stopped !== "boolean") return false;
  const schedule = value.kind === "at" ? validLocalDateTime(value.at) && value.offsetMinutes === null
    : value.kind === "before-due" && value.at === null
      && Number.isSafeInteger(value.offsetMinutes) && value.offsetMinutes > 0 && value.offsetMinutes <= REMINDER_MAX_OFFSET;
  if (!schedule) return false;
  const delivery = value.delivery;
  if (delivery === null) return true;
  return typeof delivery === "object" && !Array.isArray(delivery) && validLocalDateTime(delivery.base)
    && typeof delivery.presented === "boolean"
    && typeof delivery.triggeredOn === "string" && validLocalDateTime(`${delivery.triggeredOn}T00:00`)
    && (delivery.snoozedUntil === null || typeof delivery.snoozedUntil === "string" && Number.isFinite(Date.parse(delivery.snoozedUntil)));
}

function sameReminderSchedule(a, b) {
  if (!a || !b) return !a && !b;
  return a.kind === b.kind && a.at === b.at && a.offsetMinutes === b.offsetMinutes && a.stopped === b.stopped;
}

// Whole days use the calendar, so a reminder keeps its clock time across a DST change.
function reminderBase(reminder, { dueDate, dueTime }, defaultTime = DEFAULT_REMINDER_TIME) {
  if (!reminder) return null;
  if (reminder.kind === "at") return reminder.at;
  if (!dueDate) return null;
  const date = new Date(`${dueDate}T${dueTime || normalizeReminderTime(defaultTime)}:00`);
  const days = Math.floor(reminder.offsetMinutes / 1440);
  date.setDate(date.getDate() - days);
  return localDateTimeValue(new Date(date.getTime() - (reminder.offsetMinutes - days * 1440) * 60000));
}

function reminderDelivery(task, defaultTime) {
  const delivery = task.reminder?.delivery;
  return delivery && delivery.base === reminderBase(task.reminder, task, defaultTime) ? delivery : null;
}

// The next (or last) moment of the reminder in epoch milliseconds, or null without a deadline.
function reminderMoment(task, defaultTime) {
  const base = reminderBase(task.reminder, task, defaultTime);
  if (!base) return null;
  const snoozedUntil = reminderDelivery(task, defaultTime)?.snoozedUntil;
  return snoozedUntil ? Date.parse(snoozedUntil) : new Date(`${base}:00`).getTime();
}

function hasActiveReminder(task, defaultTime) {
  return Boolean(task.reminder) && task.status === "active" && !isTaskCompleted(task) && reminderMoment(task, defaultTime) !== null;
}

function isReminderPending(task, defaultTime) {
  return hasActiveReminder(task, defaultTime) && !task.reminder.stopped && !reminderDelivery(task, defaultTime)?.presented;
}

function compareReminders(a, b, defaultTime) {
  return reminderMoment(a, defaultTime) - reminderMoment(b, defaultTime)
    || String(a.createdAt).localeCompare(String(b.createdAt)) || a.id.localeCompare(b.id);
}

function dueReminderTasks(records, now, defaultTime) {
  return records.filter(task => isReminderPending(task, defaultTime) && reminderMoment(task, defaultTime) <= now)
    .sort((a, b) => compareReminders(a, b, defaultTime));
}

function nextReminderMoment(records, now, defaultTime) {
  return records.reduce((next, task) => {
    const moment = isReminderPending(task, defaultTime) ? reminderMoment(task, defaultTime) : null;
    return moment !== null && moment > now ? Math.min(next, moment) : next;
  }, Infinity);
}

// Reminders shown today or waiting to be shown right now, for the section on «Сьогодні».
function todayReminderTasks(records, now, defaultTime) {
  const today = formatLocalDate(new Date(now));
  return records.filter(task => hasActiveReminder(task, defaultTime) && !task.reminder.stopped
    && (reminderDelivery(task, defaultTime)?.triggeredOn === today
      || isReminderPending(task, defaultTime) && reminderMoment(task, defaultTime) <= now))
    .sort((a, b) => compareReminders(a, b, defaultTime));
}

function groupReminderTasks(records, now, defaultTime) {
  const today = formatLocalDate(new Date(now));
  const groups = { past: [], today: [], later: [] };
  for (const task of records.filter(task => hasActiveReminder(task, defaultTime))
    .sort((a, b) => compareReminders(a, b, defaultTime))) {
    const moment = reminderMoment(task, defaultTime);
    if (task.reminder.stopped || moment <= now) groups.past.push(task);
    else groups[formatLocalDate(new Date(moment)) === today ? "today" : "later"].push(task);
  }
  groups.past.reverse();
  return groups;
}

function presentedReminder(task, now, defaultTime) {
  return { ...task.reminder, delivery: { base: reminderBase(task.reminder, task, defaultTime), presented: true,
    triggeredOn: formatLocalDate(new Date(now)), snoozedUntil: reminderDelivery(task, defaultTime)?.snoozedUntil ?? null } };
}

// Allow up to a year of snoozing, expressed in whole minutes or hours.
function customSnoozeMinutes(value, unit) {
  if (!/^\d+$/.test(value) || !["minutes", "hours"].includes(unit)) return null;
  const minutes = Number(value) * (unit === "hours" ? 60 : 1);
  return Number.isSafeInteger(minutes) && minutes > 0 && minutes <= 525600 ? minutes : null;
}

function snoozedReminder(task, minutes, now, defaultTime) {
  return { ...task.reminder, stopped: false, delivery: { base: reminderBase(task.reminder, task, defaultTime), presented: false,
    triggeredOn: formatLocalDate(new Date(now)), snoozedUntil: new Date(now + minutes * 60000).toISOString() } };
}

function stoppedReminder(reminder) {
  return { ...reminder, stopped: true };
}

// A new default time must not repeat a reminder that was already shown, unless its new time is still ahead.
function rebasedReminder(task, previousTime, nextTime, now) {
  const delivery = reminderDelivery(task, previousTime);
  const base = reminderBase(task.reminder, task, nextTime);
  if (!delivery || !base || delivery.base === base) return task.reminder;
  if (!delivery.snoozedUntil && new Date(`${base}:00`).getTime() > now) return task.reminder;
  return { ...task.reminder, delivery: { ...delivery, base } };
}
