function shiftDismissedTitleSpans(previous, next, spans, edit = null) {
  if (previous === next && !edit) return spans;
  let start = 0;
  while (start < previous.length && start < next.length && previous[start] === next[start]) start++;
  let suffix = 0;
  while (suffix < previous.length - start && suffix < next.length - start &&
      previous[previous.length - 1 - suffix] === next[next.length - 1 - suffix]) suffix++;
  let end = previous.length - suffix;
  const delta = next.length - previous.length;
  if (edit && edit.start <= edit.end && edit.end + delta >= edit.start &&
      previous.slice(0, edit.start) === next.slice(0, edit.start) &&
      previous.slice(edit.end) === next.slice(edit.end + delta)) {
    start = edit.start;
    end = edit.end;
  }
  return spans.flatMap(span => {
    if (span.end <= start) return [span];
    if (span.start >= end) return [{ ...span, start: span.start + delta, end: span.end + delta }];
    return [];
  });
}

function stripAcceptedTitleSpans(title, spans) {
  for (const span of [...spans].reverse()) {
    let left = title.slice(0, span.start);
    let right = title.slice(span.end);
    if (!left.trim()) left = "";
    if (!right.trim()) right = "";
    if (!left || !right) {
      left = left.trimEnd();
      right = right.trimStart();
    } else if (/\s$/u.test(left) && /^\s/u.test(right)) {
      right = right.replace(/^\s+/u, "");
    } else if (/\s$/u.test(left) && /^[,.;:!?)]/u.test(right)) {
      left = left.trimEnd();
    }
    title = left + right;
  }
  return title;
}

function parseTitleDuration(line) {
  const command = /(?<![\p{L}\p{N}_])(?:тривалість|триває)\s+(?:(\d+(?:[.,]\d+)?)\s*(?:години|годину|годин|година|год|г)(?:\s*(\d+)\s*(?:хвилини|хвилину|хвилин|хвилина|хв))?|(\d+)(?:\s*(?:хвилини|хвилину|хвилин|хвилина|хв))?)(?![\p{L}\p{N}_]|[.,]\d)/iu;
  const match = command.exec(line);
  if (!match) return null;
  const [text, hours, extra, minutes] = match;
  if (extra && (Number(extra) >= 60 || /[.,]/.test(hours))) return null;
  const durationMinutes = hours ? Math.round(Number(hours.replace(",", ".")) * 60) + Number(extra || 0) : Number(minutes);
  if (!Number.isSafeInteger(durationMinutes) || durationMinutes <= 0) return null;
  return { start: match.index, end: match.index + text.length, text, durationMinutes };
}

function prepareTitleDateDrafts(value, accepted) {
  let offset = 0;
  return value.split("\n").map(title => {
    const spans = accepted.filter(span => span.start >= offset && span.end <= offset + title.length)
      .map(span => ({ ...span, start: span.start - offset, end: span.end - offset }));
    offset += title.length + 1;
    const cleaned = stripAcceptedTitleSpans(title, spans).trim();
    const destination = spans.findLast(span => span.destination)?.destination;
    const durationMinutes = spans.find(span => span.durationMinutes)?.durationMinutes;
    const reminder = spans.findLast(span => span.reminder)?.reminder;
    const literalTitle = destination && stripAcceptedTitleSpans(title, spans.filter(span => !span.destination)).trim();
    return { title: cleaned, ...(durationMinutes && { durationMinutes }), ...(destination && { destination, literalTitle }), ...(reminder && { reminder }), ...(spans.some(span => span.recurrence) && { recurrence: spans.find(span => span.recurrence).recurrence }), date: spans.findLast(span => span.date)?.date || null, time: spans.findLast(span => span.time)?.time || null, empty: spans.length > 0 && !cleaned };
  });
}

// A reminder phrase split by title words has two spans that are accepted and dismissed together.
function isSameTitlePhrase(a, b) {
  return a === b || (a.phrase !== undefined && a.phrase === b.phrase);
}

// Keep the native textarea as the only editable surface. The mirror is used
// solely for painting and hit testing, so editing and composition stay native.
function createTitleDateField(field, mirror, dismissButton, onChange, getBaseDate = () => null, getBaseTime = () => null) {
  let previous = "";
  let dismissed = [];
  let accepted = [];
  let candidates = [];
  let composing = false;
  let press = null;
  let edit = null;
  function parseLines(value) {
    const now = new Date();
    let offset = 0;
    return value.split("\n").map(line => {
      const ignored = dismissed.filter(span => span.start >= offset && span.end <= offset + line.length)
        .map(span => ({ ...span, start: span.start - offset, end: span.end - offset }));
      const literal = ignored.filter(span => !span.destination);
      const repeat = parseRecurrencePhrase(line, localDateValue(now));
      const duration = parseTitleDuration(line);
      const repeatSpans = [repeat, duration].filter(Boolean);
      const today = localDateValue(now);
      const time = localTimeValue(now);
      const overlapsRepeat = span => span.start < repeat.end && span.end > repeat.start;
      // «Щопонеділка» and «кожного 10 числа» name a day, so a time beside them belongs to that day.
      let repeatDay = repeat && (repeat.recurrence.days.length || repeat.recurrence.monthDay) && !literal.some(overlapsRepeat)
        ? repeat.recurrence.anchor : null;
      const parse = () => {
        const phrases = parseTitleReminders(line, today, time, reminderDefaultTime, [...literal, ...repeatSpans],
          { date: repeatDay || getBaseDate() || repeat?.recurrence.anchor, time: getBaseTime() });
        return { phrases, parsed: parseTitleDate(line, today, time, [...literal, ...repeatSpans, ...phrases], repeatDay || getBaseDate()) };
      };
      let { phrases, parsed } = parse();
      if (repeatDay === today && parsed.date === today && parsed.time && parsed.time <= time) {
        // The time has already passed today, so the first deadline is the next day of the schedule.
        repeatDay = nextRecurrenceDate(repeat.recurrence, today, today, true) || today;
        ({ phrases, parsed } = parse());
      }
      if (repeat && ![...literal, ...phrases].some(overlapsRepeat)) parsed.spans.push(repeat);
      // A phrase that cannot set a reminder stays in the title and still never becomes a deadline.
      // «До терміну» needs a deadline. Without one the phrase stays in the title.
      parsed.spans.push(...phrases.filter(span => span.reminder && !phrases.some(part => isSameTitlePhrase(part, span) &&
        literal.some(item => item.start < part.end && item.end > part.start))
        && (span.reminder.kind === "at" || parsed.date || getBaseDate() || repeat)));
      if (repeat && parsed.spans.includes(repeat) && !parsed.date) {
        repeat.date = repeatDay || getBaseDate() || repeat.recurrence.anchor;
        parsed.date = repeat.date;
      }
      if (repeat && parsed.spans.includes(repeat)) {
        for (const span of parsed.spans.filter(item => item.date && item !== repeat)) {
          const marker = line.slice(0, span.start).match(/(?<!\p{L})термін\s+$/iu);
          if (marker) { span.start -= marker[0].length; span.text = line.slice(span.start, span.end); }
        }
      }
      const places = matchListKeywords(line, ignored, parsed.spans);
      parsed.spans.push(...places);
      if (duration && !ignored.some(span => span.start < duration.end && span.end > duration.start)) {
        // Only accept a suffix or a command followed by another recognized command.
        const rest = line.slice(duration.end);
        const followed = parsed.spans.some(span => span.start >= duration.end &&
          /^\s*\.?\s*$/u.test(line.slice(duration.end, span.start)));
        if (!rest.trim() || TITLE_SEPARATOR_END.test(rest) || followed) parsed.spans.push(duration);
      }
      const spans = joinTitleSeparators(line, parsed.spans).map(span => ({
        ...span, start: span.start + offset, end: span.end + offset,
        ...(span.phrase !== undefined && { phrase: `${offset}:${span.phrase}` })
      }));
      offset += line.length + 1;
      return { ...parsed, spans, place: spans.findLast(span => span.destination),
        phrase: spans.findLast(span => span.reminder) };
    });
  }
  function syncScroll() {
    mirror.scrollTop = field.scrollTop;
    mirror.scrollLeft = field.scrollLeft;
  }
  function render() {
    const style = getComputedStyle(field);
    for (const property of ["font", "lineHeight", "letterSpacing", "wordSpacing", "padding", "borderWidth", "textAlign", "direction", "tabSize"]) {
      mirror.style[property] = style[property];
    }
    mirror.style.width = `${field.clientWidth + parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth)}px`;
    mirror.replaceChildren();
    let cursor = 0;
    for (const span of accepted) {
      mirror.append(field.value.slice(cursor, span.start));
      const mark = document.createElement("mark");
      mark.textContent = span.text;
      mark.dataset.start = span.start;
      mirror.append(mark);
      cursor = span.end;
    }
    mirror.append(field.value.slice(cursor), "\n");
    syncScroll();
    dismissButton.hidden = !accepted.length;
    dismissButton.textContent = accepted.some(span => span.destination || span.durationMinutes || span.recurrence || span.reminder) ? "Залишити все в назві" : "Залишити дату й час у назві";
  }
  function update() {
    const next = field.value;
    dismissed = shiftDismissedTitleSpans(previous, next, dismissed, edit);
    edit = null;
    previous = next;
    const lines = parseLines(next);
    candidates = lines.flatMap(line => line.spans);
    accepted = composing ? [] : lines.flatMap(line => line.spans.filter(span => span.destination
      ? span === line.place : span.durationMinutes || span.recurrence ? true : span.reminder ? isSameTitlePhrase(span, line.phrase) : span.date === line.date && (!span.time || span.time === line.time))
      .sort((a, b) => a.start - b.start));
    const last = composing ? null : lines.findLast(line => line.date);
    render();
    onChange(last?.date || null, last?.time || null, accepted.findLast(span => span.destination)?.destination);
    field.dispatchEvent(new CustomEvent("titleduration", { detail: accepted.findLast(span => span.durationMinutes)?.durationMinutes || null }));
    field.dispatchEvent(new CustomEvent("titlerecurrence", { detail: accepted.findLast(span => span.recurrence)?.recurrence || null }));
    field.dispatchEvent(new CustomEvent("titlereminder", { detail: accepted.findLast(span => span.reminder)?.reminder || null }));
  }
  function dismiss(span) {
    dismissed.push(...(span ? candidates.filter(item => item === span || isSameTitlePhrase(item, span)) : candidates));
    update();
  }
  field.addEventListener("beforeinput", event => {
    edit = event.inputType.startsWith("insert") || field.selectionStart !== field.selectionEnd
      ? { start: field.selectionStart, end: field.selectionEnd } : null;
  });
  field.addEventListener("input", update);
  field.addEventListener("compositionstart", () => { composing = true; });
  field.addEventListener("compositionend", () => { composing = false; update(); });
  field.addEventListener("scroll", syncScroll);
  new ResizeObserver(render).observe(field);
  field.addEventListener("pointerdown", event => {
    press = { x: event.clientX, y: event.clientY, time: performance.now() };
  });
  field.addEventListener("click", event => {
    if (!press || performance.now() - press.time > 500 || Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8 || field.selectionStart !== field.selectionEnd) return;
    const mark = [...mirror.querySelectorAll("mark")].find(item => [...item.getClientRects()].some(rect => event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom));
    if (mark) dismiss(accepted.find(span => span.start === Number(mark.dataset.start)));
  });
  field.addEventListener("keydown", event => {
    if (event.key === "Escape" && !event.isComposing && accepted.length) {
      event.preventDefault();
      event.stopPropagation();
      dismiss();
    }
  });
  dismissButton.addEventListener("click", () => { dismiss(); field.focus(); });
  return {
    reset({ literal = false, ignored = [] } = {}) {
      previous = field.value;
      dismissed = [...ignored];
      if (literal) dismissed = parseLines(previous).flatMap(line => line.spans);
      accepted = []; candidates = []; composing = false; press = null; edit = null;
      update();
    },
    override(placement = false) {
      const spans = parseLines(field.value).flatMap(line => line.spans);
      dismissed.push(...spans.filter(span => !span.durationMinutes && !span.reminder && !span.recurrence && Boolean(span.destination) === placement));
      update();
    },
    overrideRecurrence() {
      dismissed.push(...parseLines(field.value).flatMap(line => line.spans).filter(span => span.recurrence));
      update();
    },
    overrideDuration() {
      dismissed.push(...parseLines(field.value).flatMap(line => line.spans).filter(span => span.durationMinutes));
      update();
    },
    overrideReminder() {
      dismissed.push(...parseLines(field.value).flatMap(line => line.spans).filter(span => span.reminder));
      update();
    },
    snapshot() { update(); return { text: field.value, spans: [...accepted], ignored: [...dismissed] }; },
    prepare() { update(); return prepareTitleDateDrafts(field.value, accepted); }
  };
}
