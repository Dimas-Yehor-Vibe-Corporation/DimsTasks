/**
 * Recognize calendar dates and times using an explicit local date and time.
 * Spans have original UTF-16 offsets (start inclusive, end exclusive).
 */
function parseTitleDate(title, referenceDate, referenceTime = "00:00", ignored = [], baseDate = null) {
  const reference = new Date(referenceDate + "T12:00:00");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(referenceDate) ||
      formatLocalDate(reference) !== referenceDate) {
    throw new RangeError("Expected a valid local reference date");
  }

  const weekdays = [
    "неділя неділю неділі неділею нд",
    "понеділок понеділка понеділку понеділком пн",
    "вівторок вівторка вівторку вівторком вт",
    "середа середу середи середою ср",
    "четвер четверга четвергу четвергом чт",
    "п'ятниця п'ятницю п'ятниці п'ятницею пт",
    "субота суботу суботи суботою сб"
  ];
  const months = [
    "січень січня січні", "лютий лютого лютому",
    "березень березня березні", "квітень квітня квітні",
    "травень травня травні", "червень червня червні",
    "липень липня липні", "серпень серпня серпні",
    "вересень вересня вересні", "жовтень жовтня жовтні",
    "листопад листопада листопаді", "грудень грудня грудні"
  ];
  const numbers = [
    "нуль", "один одна одне одну одного однієї", "два дві двох",
    "три трьох", "чотири чотирьох", "п'ять п'ятьох п'яти",
    "шість шістьох шести", "сім сімох семи", "вісім вісьмох восьми",
    "дев'ять дев'ятьох дев'яти", "десять десятьох десяти",
    "одинадцять одинадцяти", "дванадцять дванадцяти",
    "тринадцять тринадцяти", "чотирнадцять чотирнадцяти",
    "п'ятнадцять п'ятнадцяти", "шістнадцять шістнадцяти",
    "сімнадцять сімнадцяти", "вісімнадцять вісімнадцяти",
    "дев'ятнадцять дев'ятнадцяти", "двадцять двадцяти"
  ];
  const units = [
    "день дні днів дня днями",
    "тиждень тижні тижнів тижня",
    "місяць місяці місяців місяця",
    "рік роки років року"
  ];
  const vocabulary = groups => groups.join(" ").replaceAll(" ", "|");
  const indexOfWord = (groups, word) => groups.findIndex(group => group.split(" ").includes(word));
  // Replace apostrophes without changing the original character offsets.
  const normalized = title.replace(/[’ʼ‘]/g, "'");
  const word = "[\\p{L}\\p{M}\\p{N}_]";
  const durationNumbers = new Map(numbers.flatMap((forms, amount) => forms.split(" ").map(form => [form, amount])));
  for (const [tens, value] of [["двадцять", 20], ["тридцять", 30], ["сорок", 40], ["п'ятдесят", 50]]) {
    durationNumbers.set(tens, value);
    for (const [form, amount] of [...durationNumbers]) {
      if (amount > 0 && amount < 10) durationNumbers.set(`${tens} ${form}`, value + amount);
    }
  }
  const durationQuantity = "(?:\\d+|" + [...durationNumbers.keys()].sort((a, b) => b.length - a.length).join("|").replaceAll(" ", "\\s+") + ")";
  const hourUnit = "(?:годину|години|годин|год\\.?)";
  const minuteUnit = "(?:хвилину|хвилини|хвилин|хв\\.?)";
  const durationPattern = "(?<duration>(?:через|за)\\s+(?:" +
    "(?:(?<naturalHour>півтори\\s+години|пів\\s+години|годину)|" +
    "(?<durationHours>" + durationQuantity + ")\\s+" + hourUnit + ")" +
    "(?:\\s+(?:(?:і|й|та)\\s+)?(?<extraMinutes>" + durationQuantity + ")\\s+" + minuteUnit + ")?|" +
    "(?<durationMinutes>" + durationQuantity + ")\\s+" + minuteUnit + "))";
  const partialMinuteUnit = "х(?:в(?:и(?:л(?:и)?)?)?)?";
  const unfinishedMinutes = new RegExp("^\\s+(?:(?:і|й|та)|(?:(?:і|й|та)\\s+)?" +
    durationQuantity + "(?:\\s+" + partialMinuteUnit + ")?)[\\s\\p{P}]*$", "iu");
  const durationAmount = value => value === undefined ? 0 : /^\d+$/.test(value) ? Number(value) : durationNumbers.get(value.replace(/\s+/gu, " "));
  // A numeric token introducing another date or a time cannot be a year.
  const nextDateOrTime = "\\s+\\d+(?::\\d|\\s+(?:" + vocabulary(months) + ")(?!" + word + "))";
  const pattern = new RegExp(
    "(?<!" + word + ")(?:" +
    durationPattern + "|" +
    "(?<relative>через\\s+(?:(?<quantity>\\d+|" + vocabulary(numbers) + ")\\s+)?(?<unit>" + vocabulary(units) + "))|" +
    "(?<absolute>(?:(?:на|до)\\s+)?(?<day>\\d+)\\s+(?<month>" + vocabulary(months) + ")(?:(?!(?:" + nextDateOrTime + "))\\s+(?<year>\\d+)(?:\\s+року)?)?)|" +
    "(?<weekday>(?:(?:у|в|на|до)\\s+)?(?<weekdayName>" + vocabulary(weekdays) + "))|" +
    "(?<simple>сьогодні|завтра|післязавтра)" +
    ")(?!" + word + ")", "giu"
  );
  const unsupportedWeekdayPrefix = new RegExp(
    "(?:^|[^\\p{L}\\p{M}])(?:через\\s+(?:\\d+|" + vocabulary(numbers) +
    ")|кож\\p{L}*\\s+(?:друг\\p{L}*|трет\\p{L}*))\\s+$", "iu"
  );
  const followingDateOrTime = new RegExp("^" + nextDateOrTime, "iu");
  const spans = [];
  let recurringWeekdayEnd = -1;
  const dateMatches = [...normalized.matchAll(pattern)];
  for (const match of dateMatches) {
    const { duration, naturalHour, durationHours, extraMinutes, durationMinutes, relative, quantity, unit, absolute, day, month, year, weekday, weekdayName, simple } = Object.fromEntries(Object.entries(match.groups).map(([key, value]) => [key, value?.toLowerCase()]));
    const prefix = normalized.slice(0, match.index);
    const suffix = normalized.slice(match.index + match[0].length);
    if (/[\p{L}\p{M}\p{N}_]'$/u.test(prefix) || /^'[\p{L}\p{M}\p{N}_]/u.test(suffix)) continue;
    // Recurring and qualified weekday phrases require their own grammar.
    const recurring = /(?:^|[^\p{L}\p{M}])(?:кож\p{L}*|щотижня|щодня|щомісяця|щороку|по)\s*$/iu.test(prefix);
    const recurringContinuation = recurringWeekdayEnd >= 0 &&
      /^\s*(?:,\s*)?(?:і|й|та|або)?\s*$/iu.test(normalized.slice(recurringWeekdayEnd, match.index));
    if (weekday && (recurring || recurringContinuation)) {
      recurringWeekdayEnd = match.index + match[0].length;
      continue;
    }
    if (recurring || /(?:^|[^\p{L}\p{M}])(?:наступн\p{L}*|минул\p{L}*|цього|цієї|через)\s*$/iu.test(prefix)) continue;
    if (weekday && unsupportedWeekdayPrefix.test(prefix)) continue;
    let date = null;
    let time = null;
    if (duration) {
      if ((durationHours || naturalHour) && !extraMinutes && unfinishedMinutes.test(suffix)) continue;
      const natural = naturalHour?.replace(/\s+/gu, " ");
      const hourMinutes = natural ? { "годину": 60, "пів години": 30, "півтори години": 90 }[natural] : durationAmount(durationHours) * 60;
      const minutes = hourMinutes + durationAmount(extraMinutes) + durationAmount(durationMinutes);
      if (!Number.isSafeInteger(minutes) || minutes < 0) continue;
      const target = new Date(new Date(`${referenceDate}T${referenceTime}:00`).getTime() + minutes * 60000);
      if (!Number.isFinite(target.getTime())) continue;
      date = formatLocalDate(target);
      time = `${String(target.getHours()).padStart(2, "0")}:${String(target.getMinutes()).padStart(2, "0")}`;
    } else if (relative) {
      const amount = quantity === undefined ? 1 :
        /^\d+$/.test(quantity) ? Number(quantity) : indexOfWord(numbers, quantity);
      const unitIndex = indexOfWord(units, unit);
      if (!Number.isSafeInteger(amount) || amount > 3652059 ||
          (quantity === undefined && !["день", "тиждень", "місяць", "рік"].includes(unit))) continue;
      date = unitIndex < 2
        ? upcomingAdvance(referenceDate, amount * (unitIndex === 0 ? 1 : 7))
        : upcomingMonthBoundary(referenceDate, amount * (unitIndex === 2 ? 1 : 12));
    } else if (absolute) {
      // A signed, decimal or longer malformed day is not a partial date.
      if (/[\d+\-]$|\d[.,]$/u.test(prefix)) continue;
      if (year === undefined && /^\s+\d/u.test(suffix) && !followingDateOrTime.test(suffix)) continue;
      if (year !== undefined && /^[.,]\d/u.test(suffix)) continue;
      const dayNumber = Number(day);
      const monthNumber = indexOfWord(months, month) + 1;
      if (dayNumber < 1 || dayNumber > 31 || (year !== undefined && !/^\d{4}$/.test(year))) continue;
      const firstYear = year === undefined ? reference.getFullYear() : Number(year);
      const lastYear = year === undefined ? firstYear + 8 : firstYear;
      for (let candidateYear = firstYear; candidateYear <= lastYear && candidateYear <= 9999; candidateYear++) {
        if (candidateYear < 1) continue;
        const candidate = [String(candidateYear).padStart(4, "0"), String(monthNumber).padStart(2, "0"), String(dayNumber).padStart(2, "0")].join("-");
        if (formatLocalDate(new Date(candidate + "T12:00:00")) !== candidate) continue;
        if (year !== undefined || candidate >= referenceDate) {
          date = candidate;
          break;
        }
      }
    } else if (weekday) {
      const distance = (indexOfWord(weekdays, weekdayName) - reference.getDay() + 7) % 7;
      date = upcomingAdvance(referenceDate, distance || 7);
    } else {
      date = upcomingAdvance(referenceDate, ["сьогодні", "завтра", "післязавтра"].indexOf(simple));
    }
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const start = match.index;
    const end = start + match[0].length;
    spans.push({ start, end, text: title.slice(start, end), date, ...(time ? { time } : {}) });
  }
  const eligible = span => !ignored.some(item => span.start >= item.start && span.end <= item.end);
  const dates = spans.filter(eligible);
  const times = parseTitleTimes(title, normalized, dates).filter(span => eligible(span) &&
    !dateMatches.some(match => {
      const end = match.index + match[0].length;
      return (span.start < end && span.end > match.index) ||
        (end <= span.start && /^\s*,?\s*$/u.test(title.slice(end, span.start)) && !spans.some(date => date.start === match.index));
    }));
  const expressions = [];
  for (const span of [...dates, ...times].sort((a, b) => a.start - b.start)) {
    const previous = expressions.at(-1);
    if (previous && span.start < previous.end) continue;
    const gap = previous ? title.slice(previous.end, span.start) : "";
    if (previous && /^\s*,?\s*$/u.test(gap) && Boolean(previous.date) !== Boolean(span.date) && Boolean(previous.time) !== Boolean(span.time)) {
      previous.end = span.end;
      previous.text = title.slice(previous.start, span.end);
      previous.date = previous.date || span.date;
      previous.time = previous.time || span.time;
    } else {
      expressions.push({ ...span });
    }
  }
  let explicitDate = null;
  const firstDate = expressions.find(span => span.date)?.date;
  for (const span of expressions) {
    if (span.date) explicitDate = span.date;
    else span.date = explicitDate || firstDate || baseDate || (span.time > referenceTime ? referenceDate : upcomingAdvance(referenceDate, 1));
  }
  const candidates = expressions.filter(span => eligible(span) && /^\d{4}-\d{2}-\d{2}$/.test(span.date));
  const last = candidates.at(-1);
  return {
    status: last ? "matched" : "none",
    date: last?.date || null,
    time: candidates.findLast(span => span.date === last?.date && span.time)?.time || null,
    spans: candidates
  };
}

function parseTitleTimes(title, normalized, dates) {
  const ordinalHours = ["нульовій", "першій", "другій", "третій", "четвертій", "п'ятій", "шостій", "сьомій", "восьмій", "дев'ятій",
    "десятій", "одинадцятій", "дванадцятій", "тринадцятій", "чотирнадцятій", "п'ятнадцятій", "шістнадцятій", "сімнадцятій",
    "вісімнадцятій", "дев'ятнадцятій", "двадцятій", "двадцять першій", "двадцять другій", "двадцять третій"];
  const cardinal = ["нуль", "одна", "дві", "три", "чотири", "п'ять", "шість", "сім", "вісім", "дев'ять", "десять", "одинадцять",
    "дванадцять", "тринадцять", "чотирнадцять", "п'ятнадцять", "шістнадцять", "сімнадцять", "вісімнадцять", "дев'ятнадцять"];
  const minutes = [...cardinal];
  for (const tens of ["двадцять", "тридцять", "сорок", "п'ятдесят"]) {
    minutes.push(tens, ...cardinal.slice(1, 10).map(unit => `${tens} ${unit}`));
  }
  const hours = new Map();
  ordinalHours.forEach((word, hour) => hours.set(word, hour));
  minutes.slice(0, 24).forEach((word, hour) => hours.set(word, hour));
  const minuteValues = new Map(minutes.map((word, minute) => [word, minute]));
  for (const [word, minute] of [["один", 1], ["два", 2], ["двадцять один", 21], ["двадцять два", 22]]) {
    hours.set(word, minute);
    minuteValues.set(word, minute);
  }
  for (let minute = 0; minute < 10; minute++) minuteValues.set(`нуль ${cardinal[minute]}`, minute);
  const alternatives = words => [...words].sort((a, b) => b.length - a.length).join("|").replaceAll(" ", "\\s+");
  const word = "[\\p{L}\\p{M}\\p{N}_']";
  const pattern = new RegExp("(?<!" + word + ")(?:(?:(?:о|об)\\s+)?(?<numeric>\\d{1,2}):(?<digits>\\d{2})|" +
    "(?:о|об)\\s+(?<hour>" + alternatives(hours.keys()) + "|\\d{1,2})(?:\\s+годин(?:і|а|и)?)?(?:\\s+(?<minute>" + alternatives(minuteValues.keys()) + "|\\d{1,2})(?:\\s+хвилин(?:а|и)?)?)?)" +
    "(?:\\s+(?<period>ранку|дня|вечора|ночі))?(?!" + word + "|:\\d)", "giu");
  const spans = [];
  for (const match of normalized.matchAll(pattern)) {
    const { numeric, digits, hour, minute, period } = match.groups;
    const start = match.index;
    const end = start + match[0].length;
    if (/[\d:+-]$/u.test(normalized.slice(0, start)) || /^[:.,]\d/u.test(normalized.slice(end))) continue;
    const adjacentDate = dates.some(date =>
      (date.end <= start && /^\s*,?\s*$/u.test(title.slice(date.end, start))) ||
      (end <= date.start && /^\s*,?\s*$/u.test(title.slice(end, date.start))));
    const prefixed = /^(?:о|об)\s/iu.test(match[0]);
    if (numeric !== undefined && !prefixed && !period && !adjacentDate && title.trim() !== match[0]) continue;
    if (hour && /^\d+$/.test(hour) && !minute && !period &&
        !/годин/iu.test(match[0]) && !adjacentDate && /^\s+(?!(?:нагадай|крапка)(?![\p{L}\p{M}]))\p{L}/iu.test(title.slice(end))) continue;
    const value = hour?.toLowerCase().replace(/\s+/gu, " ");
    const minuteValue = minute?.toLowerCase().replace(/\s+/gu, " ");
    let h = numeric !== undefined ? Number(numeric) : /^\d+$/.test(value) ? Number(value) : hours.get(value);
    const m = digits !== undefined ? Number(digits) : minuteValue === undefined ? 0 : /^\d+$/.test(minuteValue) ? Number(minuteValue) : minuteValues.get(minuteValue);
    if (!Number.isInteger(h) || h < 0 || h > 23 || !Number.isInteger(m) || m < 0 || m > 59) continue;
    if (period && h >= 1 && h <= 12 && !(h === 12 && period.toLowerCase() === "ранку")) {
      h = h % 12 + (["дня", "вечора"].includes(period.toLowerCase()) ? 12 : 0);
    }
    spans.push({ start, end, text: title.slice(start, end), time: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}` });
  }
  return spans;
}

const REMINDER_WORD = "[\\p{L}\\p{M}\\p{N}_']";
const REMINDER_PREFIX = new RegExp(`(?<!${REMINDER_WORD})нагадай(?:\\s+мені)?\\s*[:,–—-]?\\s+`, "giu");
const REMINDER_NUMBERS = new Map([["один", 1], ["одну", 1], ["два", 2], ["дві", 2], ["три", 3], ["чотири", 4], ["п'ять", 5],
  ["шість", 6], ["сім", 7], ["вісім", 8], ["дев'ять", 9], ["десять", 10], ["п'ятнадцять", 15], ["двадцять п'ять", 25],
  ["двадцять", 20], ["тридцять", 30], ["сорок п'ять", 45], ["сорок", 40], ["п'ятдесят", 50]]);
const REMINDER_QUANTITY = "\\d{1,5}|" + [...REMINDER_NUMBERS.keys()].sort((a, b) => b.length - a.length).join("|").replaceAll(" ", "\\s+");
const REMINDER_LEAD = "за\\s+(?:(?<half>пів\\s*години)|(?<oneAndHalf>півтори\\s+години)|" +
  `(?:(?<amount>${REMINDER_QUANTITY})\\s+)?(?<unit>хвилин[уи]?|хв\\.?|годин[уи]?|год\\.?|день|дні|днів|дня|тиждень|тижні|тижнів)` +
  `(?:\\s+(?:(?:і|й|та)\\s+)?(?<extra>${REMINDER_QUANTITY})\\s+(?:хвилин[уи]?|хв\\.?))?)`;
const REMINDER_DUE_WORD = `\\s+до\\s+(?:терміну|дедлайну|строку)(?!${REMINDER_WORD})`;
// «За годину» right after «нагадай» may omit «до терміну». Further on, the title needs the full phrase.
const REMINDER_BEFORE_DUE = new RegExp(`^${REMINDER_LEAD}(?<due>${REMINDER_DUE_WORD})?(?!${REMINDER_WORD})`, "iu");
const REMINDER_LATER_BEFORE_DUE = new RegExp(`(?<!${REMINDER_WORD})${REMINDER_LEAD}${REMINDER_DUE_WORD}`, "iu");
const REMINDER_CLOCK = new RegExp(`^(?:(?:о|об)\\s+)?\\d{1,2}:\\d{2}(?!${REMINDER_WORD}|[:.,]\\d)|^(?:о|об)\\s+\\d{1,2}(?!${REMINDER_WORD}|[:.,]\\d)`, "iu");

function reminderOffsetFromMatch({ half, oneAndHalf, amount, unit, extra }) {
  if (half) return 30;
  if (oneAndHalf) return 90;
  const quantity = value => value === undefined ? undefined
    : /^\d+$/.test(value) ? Number(value) : REMINDER_NUMBERS.get(value.toLowerCase().replace(/\s+/gu, " "));
  const size = /^хв/iu.test(unit) ? 1 : /^год/iu.test(unit) ? 60 : /^т/iu.test(unit) ? 10080 : 1440;
  return (quantity(amount) ?? 1) * size + (quantity(extra) ?? 0);
}

/**
 * Find the time of a reminder in the text after «нагадай».
 * It may follow some words of the title: «нагадай здати звіт завтра о 10».
 */
function findReminderTime(tail, referenceDate, referenceTime) {
  const leading = tail.match(REMINDER_BEFORE_DUE);
  if (leading) return { start: 0, end: leading[0].length, before: leading.groups };
  const spans = parseTitleDate(tail, referenceDate, referenceTime).spans;
  const adjacent = spans.find(span => span.start === 0) || tail.match(REMINDER_CLOCK);
  if (adjacent) return { start: 0, end: adjacent.end ?? adjacent[0].length };
  const later = tail.match(REMINDER_LATER_BEFORE_DUE);
  const found = [...(later ? [{ start: later.index, end: later.index + later[0].length, before: later.groups }] : []),
    ...spans.map(({ start, end }) => ({ start, end }))].sort((a, b) => a.start - b.start || b.end - a.end)[0];
  // A separator closes the reminder, so the date after it is another command.
  return found && !titleSeparatorBefore(tail.slice(0, found.start), tail.slice(found.start)) ? found : null;
}

/** A time without a day means the day of the deadline, unless the deadline comes earlier that day. */
function reminderPhraseMoment(phrase, referenceDate, referenceTime, defaultTime, due) {
  const now = `${referenceDate}T${referenceTime}`;
  const nearest = parseTitleDate(phrase, referenceDate, referenceTime);
  if (!nearest.date) return null;
  let date = nearest.date;
  if (nearest.time && due.date && due.date >= referenceDate && !(due.time && nearest.time > due.time)) {
    // The base date changes the result only when the phrase names no day.
    date = parseTitleDate(phrase, referenceDate, referenceTime, [], due.date).date;
  }
  const at = `${date}T${nearest.time || defaultTime}`;
  return at > now ? { kind: "at", at } : null;
}

function parseReminderInput(text, referenceDate, referenceTime, defaultTime, base) {
  // Numeric dates are explicit in this dedicated field; task titles keep their existing grammar.
  const months = ["січня", "лютого", "березня", "квітня", "травня", "червня", "липня", "серпня", "вересня", "жовтня", "листопада", "грудня"];
  const normalized = text.replace(/(?<![\p{L}\d.,])([0-3]?\d)\.([01]?\d)(?:\.(\d{4}))?(?![\p{L}\d]|\.\d)/gu,
    (match, day, month, year) => months[Number(month) - 1] ? `${day} ${months[Number(month) - 1]}${year ? ` ${year}` : ""}` : match);
  const phrase = /^нагадай(?:\s|:)/iu.test(normalized) ? normalized : `Нагадай ${normalized}`;
  const spans = parseTitleReminders(phrase, referenceDate, referenceTime, defaultTime, [], base);
  const joined = joinTitleSeparators(phrase, spans);
  if (joined.length !== 1 || phrase.slice(0, joined[0].start).trim() || phrase.slice(joined[0].end).trim()) return null;
  return joined[0].reminder;
}

/**
 * Find «Нагадай …» phrases. Their inner dates and times never become a deadline.
 * Each span carries `reminder`: { kind: "at", at } or { kind: "before-due", offsetMinutes }.
 * It is null when the phrase cannot set a reminder, for example when its time has passed.
 * When title words stand between «нагадай» and its time, two spans share one `reminder` and `phrase`.
 * `ignored` and `base` give the literal parts of the title and the deadline the task already has.
 */
function parseTitleReminders(title, referenceDate, referenceTime = "00:00", defaultTime = "10:00", ignored = [], base = {}) {
  const normalized = title.replace(/[’ʼ‘]/g, "'");
  const prefixes = [...normalized.matchAll(REMINDER_PREFIX)];
  const found = prefixes.flatMap((match, index) => {
    const tailStart = match.index + match[0].length;
    const time = findReminderTime(normalized.slice(tailStart, prefixes[index + 1]?.index), referenceDate, referenceTime);
    if (!time) return [];
    const [start, end] = [tailStart + time.start, tailStart + time.end];
    const parts = time.start ? [[match.index, match.index + match[0].trimEnd().length], [start, end]] : [[match.index, end]];
    return [{ before: time.before, phrase: normalized.slice(start, end), parts: parts.map(([start, end]) => ({ start, end })) }];
  });
  if (!found.length) return [];
  const deadline = parseTitleDate(title, referenceDate, referenceTime, [...ignored, ...found.flatMap(item => item.parts)], base.date);
  // The editors keep the time of the task when the title names only a new date.
  const due = deadline.date ? { date: deadline.date, time: deadline.time || base.time } : base;
  return found.flatMap(({ before, phrase, parts }, index) => {
    let reminder = null;
    // Without a deadline «за годину» can only count from now, as «через годину» does.
    if (before && (before.due !== undefined || due.date || !parseTitleDate(phrase, referenceDate, referenceTime).date)) {
      const offsetMinutes = reminderOffsetFromMatch(before);
      if (offsetMinutes >= 1 && offsetMinutes <= 366 * 1440) reminder = { kind: "before-due", offsetMinutes };
    } else {
      reminder = reminderPhraseMoment(phrase, referenceDate, referenceTime, defaultTime, due);
    }
    const last = parts.at(-1);
    if (!title.slice(last.end).trim()) parts[0].start -= normalized.slice(0, parts[0].start).match(/\s*[,;]\s*$/u)?.[0].length || 0;
    return parts.map(({ start, end }) => ({ start, end, text: title.slice(start, end), reminder, ...(parts.length > 1 && { phrase: index }) }));
  });
}
