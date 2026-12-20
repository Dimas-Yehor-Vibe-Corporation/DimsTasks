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

function prepareTitleDateDrafts(value, accepted) {
  let offset = 0;
  return value.split("\n").map(title => {
    const spans = accepted.filter(span => span.start >= offset && span.end <= offset + title.length)
      .map(span => ({ ...span, start: span.start - offset, end: span.end - offset }));
    offset += title.length + 1;
    const cleaned = stripAcceptedTitleSpans(title, spans).trim();
    return { title: cleaned, date: spans[0]?.date || null, empty: spans.length > 0 && !cleaned };
  });
}

// Keep the native textarea as the only editable surface. The mirror is used
// solely for painting and hit testing, so editing and composition stay native.
function createTitleDateField(field, mirror, dismissButton, onChange) {
  let previous = "";
  let dismissed = [];
  let accepted = [];
  let date = null;
  let composing = false;
  let press = null;
  let edit = null;
  const sameSpan = (a, b) => a.start === b.start && a.end === b.end && a.text === b.text;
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
  }
  function update() {
    const next = field.value;
    dismissed = shiftDismissedTitleSpans(previous, next, dismissed, edit);
    edit = null;
    previous = next;
    const parsed = parseTitleDate(next.replace(/\n/g, ";"), localDateValue());
    const candidates = parsed.spans.filter(span => !dismissed.some(item => sameSpan(item, span)));
    const dates = new Set(candidates.map(span => span.date));
    accepted = composing || dates.size !== 1 ? [] : candidates;
    date = accepted[0]?.date || null;
    render();
    onChange(date);
  }
  function dismiss(span) {
    dismissed.push(...(span ? [span] : accepted));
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
      dismissed = literal ? parseTitleDate(previous.replace(/\n/g, ";"), localDateValue()).spans : [...ignored];
      accepted = []; date = null; composing = false; press = null; edit = null;
      update();
    },
    override() { dismissed = parseTitleDate(field.value.replace(/\n/g, ";"), localDateValue()).spans; update(); },
    snapshot() { update(); return { text: field.value, spans: [...accepted], ignored: [...dismissed] }; },
    prepare() { update(); return prepareTitleDateDrafts(field.value, accepted); }
  };
}
