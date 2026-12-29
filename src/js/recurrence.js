// Calendar arithmetic uses UTC dates so daylight-saving transitions never change the interval.
function recurrenceDate(anchor, unit, amount, monthDay = null) {
  const date = new Date(anchor + "T00:00:00Z");
  if (unit === "month") {
    const day = monthDay ?? date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + amount + 1, 0);
    date.setUTCDate(Math.min(day, date.getUTCDate()));
  } else date.setUTCDate(date.getUTCDate() + amount * (unit === "week" ? 7 : 1));
  return Number.isFinite(date.getTime()) && date.getUTCFullYear() <= 9999 ? date.toISOString().slice(0, 10) : null;
}

// A phrase without its own weekday counts from the deadline of the task.
function recurrenceFromDeadline(rule, dueDate) {
  return rule.days.length || !dueDate ? rule : { ...rule, anchor: dueDate };
}

function validRecurrence(rule) {
  if (rule == null) return true;
  const validDate = value => typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) && recurrenceDate(value, "day", 0) === value;
  return ["calendar", "completion"].includes(rule.mode) && ["day", "week", "month"].includes(rule.unit)
    && Number.isInteger(rule.interval) && rule.interval >= 1 && rule.interval <= 999
    && (rule.monthDay === undefined || Number.isInteger(rule.monthDay) && rule.monthDay >= 1 && rule.monthDay <= 31)
    && (rule.repeatClock === undefined || typeof rule.repeatClock === "boolean") && validDate(rule.anchor) && (rule.until === null || validDate(rule.until))
    && (rule.remaining === null || Number.isSafeInteger(rule.remaining) && rule.remaining > 0)
    && !(rule.until && rule.remaining) && Array.isArray(rule.days)
    && rule.days.every(day => Number.isInteger(day) && day >= 0 && day <= 6);
}

function nextRecurrenceDate(rule, due, today, skip = false) {
  if (!rule || !validRecurrence(rule) || (!skip && rule.remaining === 1)) return null;
  const calendar = rule.mode === "calendar";
  const anchor = calendar ? rule.anchor : today;
  const after = calendar && due > today ? due : today;
  let next;
  if (calendar && rule.unit === "week" && rule.days.length) {
    const weekStart = Date.parse(anchor) - ((new Date(anchor).getUTCDay() + 6) % 7) * 86400000;
    let day = recurrenceDate(after, "day", 1);
    while (day) {
      const week = Math.floor((Date.parse(day) - weekStart) / 604800000);
      if (week >= 0 && week % rule.interval === 0 && rule.days.includes(new Date(day).getUTCDay())) break;
      day = recurrenceDate(day, "day", 1);
    }
    next = day;
  } else {
    const diff = rule.unit === "month"
      ? (Number(after.slice(0, 4)) - Number(anchor.slice(0, 4))) * 12 + Number(after.slice(5, 7)) - Number(anchor.slice(5, 7))
      : (Date.parse(after) - Date.parse(anchor)) / (86400000 * (rule.unit === "week" ? 7 : 1));
    let step = Math.max(calendar ? 0 : 1, Math.floor(diff / rule.interval));
    const monthDay = calendar ? rule.monthDay : undefined;
    next = recurrenceDate(anchor, rule.unit, step * rule.interval, monthDay);
    if (next && next <= after) next = recurrenceDate(anchor, rule.unit, ++step * rule.interval, monthDay);
  }
  return next && (!rule.until || next <= rule.until) ? next : null;
}

function recurringSuccessor(task, date, now, records, skip) {
  const rule = task.recurrence;
  const dueDate = nextRecurrenceDate(rule, task.dueDate, date, skip);
  if (!dueDate) return null;
  let reminder = task.reminder?.kind === "before-due" && !task.reminder.seriesStopped
    ? { ...task.reminder, stopped: false, delivery: null } : null;
  if (rule.repeatClock && task.reminder?.kind === "at" && !task.reminder.seriesStopped) {
    const offset = (Date.parse(task.reminder.at.slice(0, 10)) - Date.parse(task.dueDate)) / 86400000;
    const day = recurrenceDate(dueDate, "day", offset);
    if (day) reminder = { ...task.reminder, at: day + task.reminder.at.slice(10), stopped: false, delivery: null };
  }
  const customFields = { ...task.customFields };
  delete customFields.upcomingOrder;
  return { ...task, id: crypto.randomUUID(), createdAt: now, updatedAt: now, lastEditedAt: now,
    status: "active", completedAt: null, returnedToInboxAt: null, addedToTodayDate: null, todayPosition: null,
    description: task.description.replace(/^(\s*[-*+] )\[[xX]\]/gm, "$1[ ]"), dueDate, reminder, customFields,
    projectPosition: task.projectId ? records.reduce((max, item) => item.projectId === task.projectId ? Math.max(max, item.projectPosition ?? 0) : max, -1) + 1 : null,
    recurrence: { ...rule, remaining: rule.remaining && rule.remaining - (skip ? 0 : 1) } };
}

function parseRecurrencePhrase(line, referenceDate) {
  const monthly = /(?<![\p{L}\p{N}])(?:повторювати\s+)?кожного\s+([1-9]|[12]\d|3[01])(?:-го)?\s+числа(?!\p{L})/iu.exec(line);
  const weekdays = ["неділ", "понеділ", "вівтор", "серед", "четвер", "п’ятниц", "субот"];
  const word = "(?:неділі|понеділка|вівторка|середи|четверга|п[’'ʼ]ятниці|суботи)";
  const pattern = new RegExp("(?<![\\p{L}\\p{N}])(?:повторювати\\s+)?(?:що(?<short>дня|денно|тижня|місяця|" + word + ")|кожн(?:ого|ої)\\s+(?<single>дня|тижня|місяця|" + word + ")|кожні?\\s+(?<amount>\\d{1,3})\\s+(?<units>дні(?:в)?|тижні(?:в)?|місяці(?:в)?))(?![\\p{L}\\p{N}])", "iu");
  const match = monthly || pattern.exec(line);
  if (!match) return null;
  const token = (monthly ? "місяця" : match.groups.short || match.groups.single || match.groups.units).toLowerCase().replace(/['ʼ]/g, "’");
  const weekday = weekdays.findIndex(prefix => token.startsWith(prefix));
  const unit = weekday >= 0 || token.startsWith("тиж") ? "week" : token.startsWith("міс") ? "month" : "day";
  const interval = Number(match.groups?.amount || 1);
  if (!interval) return null;
  let end = match.index + match[0].length;
  const mode = line.slice(end).match(/^\s+від\s+(дати виконання|виконання|заданої дати)/iu);
  if (mode) end += mode[0].length;
  let remaining = null, until = null;
  const count = line.slice(end).match(/^[,\s]+(?:усього\s+|всього\s+)?([1-9]\d{0,5})\s+раз(?:и|ів)?(?!\p{L})/iu);
  const limit = line.slice(end).match(/^\s+до\s+/iu);
  if (count) { remaining = Number(count[1]); end += count[0].length; }
  else if (limit) {
    const tail = line.slice(end + limit[0].length);
    const date = parseTitleDate(tail, referenceDate).spans.find(span => span.start === 0 && span.date);
    if (date) { until = date.date; end += limit[0].length + date.end; }
  }
  let anchor = weekday < 0 ? referenceDate : recurrenceDate(referenceDate, "day", (weekday - new Date(referenceDate).getUTCDay() + 7) % 7);
  if (monthly) {
    const day = Number(monthly[1]);
    const first = referenceDate.slice(0, 8) + "01";
    const month = recurrenceDate(first, "month", day < Number(referenceDate.slice(8)) ? 1 : 0);
    const requested = month.slice(0, 8) + String(day).padStart(2, "0");
    anchor = recurrenceDate(requested, "day", 0) === requested ? requested : recurrenceDate(recurrenceDate(month, "month", 1), "day", -1);
  }
  return { start: match.index, end, text: line.slice(match.index, end),
    recurrence: { unit, interval, anchor, mode: mode?.[1].toLowerCase().includes("виконання") ? "completion" : "calendar",
      remaining, until, days: weekday < 0 ? [] : [weekday], ...(monthly && { monthDay: Number(monthly[1]) }) } };
}
