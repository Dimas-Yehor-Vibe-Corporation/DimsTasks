/**
 * Recognize calendar dates in a title using an explicit YYYY-MM-DD local date.
 * Returns { status, date, spans } where spans have original UTF-16 offsets
 * (start inclusive, end exclusive), text and date. The title is never edited.
 */
function parseTitleDate(title, referenceDate) {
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
  // A numeric token introducing another date or a time cannot be a year.
  const nextDateOrTime = "\\s+\\d+(?::\\d|\\s+(?:" + vocabulary(months) + ")(?!" + word + "))";
  const pattern = new RegExp(
    "(?<!" + word + ")(?:" +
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
  for (const match of normalized.matchAll(pattern)) {
    const { relative, quantity, unit, absolute, day, month, year, weekday, weekdayName, simple } = Object.fromEntries(Object.entries(match.groups).map(([key, value]) => [key, value?.toLowerCase()]));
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
    if (relative) {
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
    spans.push({ start, end, text: title.slice(start, end), date });
  }
  const dates = new Set(spans.map(span => span.date));
  return {
    status: dates.size > 1 ? "ambiguous" : dates.size === 1 ? "matched" : "none",
    date: dates.size === 1 ? spans[0].date : null,
    spans
  };
}
