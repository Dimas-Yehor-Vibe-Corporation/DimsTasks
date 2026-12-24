// Finding and merging duplicate tasks. DOM-free: the screen lives in duplicates-dialog.js.
const DUPLICATE_LEVELS = ["strict", "normal", "broad"];
const DUPLICATE_SKIPS_SETTINGS_ID = "duplicate-skips";
// Words that rarely tell two tasks apart. "Не", "без", "до" and "від" change the meaning, so they stay.
const duplicateFillerWords = new Set(["а", "в", "з", "зі", "и", "і", "із", "й", "на", "о", "об", "по", "про", "та", "у"]);

function duplicatePairKey(a, b) {
  return a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
}

// Edit distance where swapping two neighbouring letters counts as one typo.
function wordEditDistance(a, b, limit) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let beforePrevious = [];
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      let cost = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + Number(a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cost = Math.min(cost, beforePrevious[j - 2] + 1);
      row.push(cost);
      best = Math.min(best, cost);
    }
    if (best > limit) return limit + 1;
    beforePrevious = previous;
    previous = row;
  }
  return previous[b.length];
}

// For two different words without digits: "Розділ 1" and "Розділ 2" are different tasks.
function duplicateWordsMatch(a, b, level) {
  const shorter = Math.min(a.length, b.length);
  const longer = Math.max(a.length, b.length);
  if (shorter < 4) return false;
  let prefix = 0;
  while (prefix < shorter && a[prefix] === b[prefix]) prefix++;
  // Short words may differ only in the last letter: "мамі" and "мами", but not "лист" and "ліст".
  if (shorter === 4) return longer === 4 && prefix === 3;
  if (level === "broad" && prefix >= 5 && prefix / longer >= .6) return true;
  const limit = shorter >= 8 ? 2 : 1;
  return wordEditDistance(a, b, limit) <= limit;
}

// Compares every word with every other one, so cheap checks rule out most pairs before the edit distance.
function similarDuplicateWords(vocabulary, level) {
  const similar = new Map(vocabulary.map(word => [word, new Set([word])]));
  if (level === "strict") return similar;
  const words = vocabulary.filter(word => word.length >= 4 && !/\p{N}/u.test(word)).map(word => {
    let letters = 0;
    for (let index = 0; index < word.length; index++) letters |= 1 << (word.charCodeAt(index) & 31);
    return { word, letters, size: word.length, prefix: word.slice(0, 5) };
  }).sort((a, b) => a.size - b.size);
  for (let i = 0; i < words.length; i++) {
    const a = words[i];
    for (let j = i + 1; j < words.length; j++) {
      const b = words[j];
      const samePrefix = level === "broad" && a.prefix === b.prefix;
      if (!samePrefix) {
        if (b.size - a.size > 2) {
          if (level === "normal") break;
          continue;
        }
        // One typo changes at most two distinct letters, and at most two typos are allowed.
        let difference = a.letters ^ b.letters;
        let count = 0;
        while (difference && count <= 4) { difference &= difference - 1; count++; }
        if (count > (a.size >= 8 ? 4 : 2)) continue;
      }
      if (!duplicateWordsMatch(a.word, b.word, level)) continue;
      similar.get(a.word).add(b.word);
      similar.get(b.word).add(a.word);
    }
  }
  return similar;
}

function duplicateTitleWords(title, level) {
  const words = searchWords(title).map(word => word.value);
  const meaningful = level === "strict" ? words : words.filter(word => !duplicateFillerWords.has(word));
  if (meaningful.length) return meaningful;
  // A title of symbols or emoji has no words, so only an identical one can match it.
  return words.length ? words : [`\u0000${title.trim()}`];
}

// Returns 1 for identical wording, 0 for tasks that are not duplicates at this level.
function duplicateTitleScore(first, second, level, matches) {
  const left = new Set(second.keys());
  const unmatched = [];
  for (const word of first) {
    const index = [...left].find(index => second[index] === word);
    if (index === undefined) unmatched.push(word);
    else left.delete(index);
  }
  let typos = 0;
  const missing = unmatched.filter(word => {
    const index = [...left].find(index => matches(word, second[index]));
    if (index === undefined) return true;
    left.delete(index);
    typos++;
    return false;
  });
  const extra = [...left].map(index => second[index]);
  if (level === "strict") return missing.length || extra.length ? 0 : 1;
  // Different numbers or, below the broad level, a replaced word mean different tasks.
  const hasNumber = words => words.some(word => /\p{N}/u.test(word));
  if (missing.length && extra.length && (level === "normal" || hasNumber(missing) && hasNumber(extra))) return 0;
  const score = 2 * (first.length - missing.length) / (first.length + second.length);
  return score >= (level === "normal" ? .8 : .6) ? score - typos * .001 : 0;
}

function findDuplicatePairs(tasks, level = "normal") {
  const entries = tasks.filter(task => task.status === "active" && !isTaskCompleted(task))
    .map(task => ({ id: task.id, words: duplicateTitleWords(task.title, level) }));
  const byWord = new Map();
  entries.forEach(({ words }, index) => {
    for (const word of new Set(words)) {
      if (!byWord.has(word)) byWord.set(word, []);
      byWord.get(word).push(index);
    }
  });
  // Compare each distinct word once, then only tasks that share a similar word.
  const similar = similarDuplicateWords([...byWord.keys()], level);
  const matches = (a, b) => similar.get(a).has(b);
  const pairs = [];
  entries.forEach(({ id, words }, index) => {
    const candidates = new Set();
    for (const word of words) for (const other of similar.get(word)) for (const candidate of byWord.get(other)) {
      if (candidate > index) candidates.add(candidate);
    }
    for (const candidate of candidates) {
      const score = duplicateTitleScore(words, entries[candidate].words, level, matches);
      if (score) pairs.push({ a: id, b: entries[candidate].id, score });
    }
  });
  return pairs.sort((a, b) => b.score - a.score);
}

// Every two tasks in a group are similar, so a chain of small differences never joins unrelated tasks.
function groupDuplicatePairs(pairs, skipped = new Set()) {
  const allowed = new Set();
  for (const { a, b } of pairs) {
    const key = duplicatePairKey(a, b);
    if (!skipped.has(key)) allowed.add(key);
  }
  const groupOf = new Map();
  const groups = new Set();
  for (const { a, b } of pairs) {
    if (!allowed.has(duplicatePairKey(a, b))) continue;
    const first = groupOf.get(a) || [a];
    const second = groupOf.get(b) || [b];
    if (first === second || !first.every(x => second.every(y => allowed.has(duplicatePairKey(x, y))))) continue;
    first.push(...second);
    groups.delete(second);
    groups.add(first);
    for (const id of first) groupOf.set(id, first);
  }
  return [...groups];
}

// The record can come from an imported backup, so anything that is not a pair of task ids is ignored.
function storedDuplicateSkipKeys(record) {
  const pairs = Array.isArray(record?.pairs) ? record.pairs : [];
  return new Set(pairs.filter(pair => Array.isArray(pair) && pair.length === 2 && pair[0] !== pair[1]
    && pair.every(id => typeof id === "string" && id)).map(([a, b]) => duplicatePairKey(a, b)));
}

function duplicateSkipKeys(ids, taskId = null) {
  const keys = [];
  ids.forEach((a, index) => {
    for (const b of ids.slice(index + 1)) if (!taskId || a === taskId || b === taskId) keys.push(duplicatePairKey(a, b));
  });
  return keys;
}

// Saved project steps can live only in a standalone task (see validSavedProjectContent in model.js).
function duplicateMergeProblem(target, sources) {
  return target.projectId && sources.some(hasSavedProjectContent)
    ? "Серед вибраних є завдання зі збереженими кроками проєкту. Залиште завдання, яке не належить до проєкту." : null;
}

function mergeSavedProjectContent(target, sources) {
  const records = [target, ...sources].filter(hasSavedProjectContent);
  if (!records.length || records.length === 1 && records[0] === target) return {};
  const base = records.find(task => task.savedProjectLayout);
  const layout = base ? restoredProjectLayout(base === target || !hasSavedProjectContent(target) ? base : target) : null;
  const titleKey = section => section.title.trim().toLocaleLowerCase("uk-UA");
  const savedSteps = [];
  for (const task of records) {
    const sectionIds = new Map();
    for (const section of task.savedProjectLayout?.projectSections || []) {
      const sameTitle = layout.projectSections.filter(item => titleKey(item) === titleKey(section));
      let match = sameTitle.find(item => item.id === section.id) || sameTitle[0];
      if (!match) {
        // Copies of one task share section ids, even after a section was renamed in one of them.
        const taken = layout.projectSections.some(item => item.id === section.id);
        match = { ...section, ...(taken && { id: crypto.randomUUID() }) };
        layout.projectSections.push(match);
      }
      sectionIds.set(section.id, match.id);
    }
    for (const step of task.savedSteps || []) savedSteps.push(step.projectSectionId == null ? step
      : { ...step, projectSectionId: sectionIds.get(step.projectSectionId) ?? null });
  }
  return { savedSteps, savedProjectLayout: layout };
}

// Keeps every setting of the target. Checklists are part of descriptions, so they move with them.
function mergeDuplicateTasks(target, sources, updatedAt) {
  const problem = duplicateMergeProblem(target, sources);
  if (problem) throw new Error(problem);
  const descriptions = [];
  for (const task of [target, ...sources]) {
    const description = (task.description || "").replace(/^(?:[ \t]*\r?\n)+/, "").trimEnd();
    if (description && !descriptions.includes(description)) descriptions.push(description);
  }
  return { ...target, description: descriptions.join("\n\n"), ...mergeSavedProjectContent(target, sources), updatedAt };
}
