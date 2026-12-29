// A title may hold several commands: «Звіт завтра о 15. Нагадай за годину».
// A full stop or the spoken word «крапка» can separate them. It leaves the title
// only next to a recognized command. A command is any span with `start` and `end`.
const TITLE_SEPARATOR_BEFORE = /\s*(?:(?<dot>\.)|(?<![\p{L}\p{M}\p{N}_'’])крапка[.,]?)\s+$/iu;
const TITLE_SEPARATOR_AFTER = /^\s*(?:\.|крапка[.,]?)\s+(?=\S)/iu;
const TITLE_SEPARATOR_END = /^\s*(?:\.|крапка\.?)\s*$/iu;

/**
 * Find the separator that ends `before`, the text in front of a command.
 * After a full stop a command starts with a capital letter, so «500 грн. завтра» keeps its abbreviation.
 */
function titleSeparatorBefore(before, command, anyCase = false) {
  const match = before.match(TITLE_SEPARATOR_BEFORE);
  if (!match || !before.slice(0, match.index).trim()) return null;
  return !match.groups.dot || anyCase || /^\p{Lu}/u.test(command) ? match : null;
}

/** Extend command spans of one title line over the separators around them. */
function joinTitleSeparators(line, spans) {
  const ordered = [...spans].sort((a, b) => a.start - b.start);
  const joined = new Map();
  let separated = false;
  let leading = true;
  ordered.forEach((span, index) => {
    const gap = line.slice(index ? ordered[index - 1].end : 0, span.start);
    const rest = line.slice(span.end, ordered[index + 1]?.start);
    const linked = index > 0 && TITLE_SEPARATOR_BEFORE.test(`-${gap}`) && !gap.replace(TITLE_SEPARATOR_BEFORE, "").trim();
    // Commands may come before the title: «Нагадай за годину. Звіт завтра о 15».
    leading = leading && (!gap.trim() || linked);
    // Text after a date belongs to an ordinary sentence: «Купити в ТОВ. Завтра зустріч».
    const alone = span.reminder || (leading && linked) || !rest.trim() || TITLE_SEPARATOR_END.test(rest)
      || TITLE_SEPARATOR_AFTER.test(rest) || titleSeparatorBefore(`-${rest}`, "", true);
    // Between two commands the full stop cannot belong to an abbreviation in the title.
    const anyCase = linked || span.durationMinutes || /^\P{L}*нагадай/iu.test(span.text);
    const match = alone && titleSeparatorBefore((index ? "-" : "") + gap, span.text, anyCase);
    const start = match ? span.start - match[0].length : span.start;
    separated = separated || Boolean(match || span.reminder || span.durationMinutes);
    let end = separated && index === ordered.length - 1 && TITLE_SEPARATOR_END.test(rest) ? line.length : span.end;
    const after = leading && rest.match(TITLE_SEPARATOR_AFTER);
    if (after && after[0].length < rest.length) end += after[0].length;
    joined.set(span, start === span.start && end === span.end ? span : { ...span, start, end, text: line.slice(start, end) });
  });
  return spans.map(span => joined.get(span));
}
