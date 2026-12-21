let listKeywordSettings = null;

function availableKeywordRules() {
  const rules = listKeywordSettings?.rules;
  return Array.isArray(rules) ? rules.filter(rule => typeof rule?.phrase === "string" && rule.phrase.trim() &&
    typeof rule.listId === "string" && (rule.sectionId === null || typeof rule.sectionId === "string")) : [];
}

function keywordDestination(rule) {
  const list = lists.find(item => item.id === rule.listId && !isListArchived(item));
  if (!list) return null;
  const section = sections.find(item => item.listId === list.id && item.id === rule.sectionId);
  if (rule.sectionId !== null && !section) return null;
  return { listId: list.id, sectionId: rule.sectionId };
}

function keywordLabel(destination) {
  const list = lists.find(item => item.id === destination.listId);
  const section = sections.find(item => item.id === destination.sectionId);
  return displayListTitle(list) + " · " + (section?.title || "Без секції");
}

function matchListKeywords(line, ignored, dates) {
  const matches = [];
  for (const rule of availableKeywordRules()) {
    const destination = keywordDestination(rule);
    if (!destination) continue;
    const phrase = rule.phrase.trim().split(/\s+/u).map(word => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+");
    const word = "[\\p{L}\\p{N}\\p{M}_'’ʼ]";
    const pattern = new RegExp("(?<!" + word + ")" + phrase + "(?!" + word + ")", "giu");
    for (const { index: start, 0: text } of line.matchAll(pattern)) {
      const end = start + text.length;
      // A dismissed date must stay literal even when it also matches a rule.
      if (ignored.some(span => span.destination
        ? span.start <= start && span.end >= end
        : span.start < end && span.end > start)) continue;
      if (dates.some(span => span.start < end && span.end > start)) continue;
      matches.push({ start, end, text, destination });
    }
  }
  return matches.sort((a, b) => a.end - b.end || b.start - a.start);
}

function setupListKeywords() {
  const dialog = document.querySelector("#list-keywords");
  const form = dialog.querySelector("form");
  const { phrase, listId, sectionId } = form.elements;
  const submit = form.querySelector("[type=submit]");
  const cancel = form.querySelector("[type=reset]");
  const error = dialog.querySelector("[role=alert]");
  const rows = dialog.querySelector("#keyword-rules");
  let editing = null;
  let saving = false;

  function showError(message) {
    error.textContent = message;
    error.hidden = !message;
  }

  function fillSections() {
    sectionId.replaceChildren(new Option("Без секції", ""),
      ...listSections(listId.value).map(item => new Option(item.title, item.id)));
  }

  function edit(rule = null) {
    editing = rule;
    showError("");
    phrase.value = rule?.phrase || "";
    const active = lists.filter(item => !isListArchived(item));
    listId.replaceChildren(...active.map(item => new Option(displayListTitle(item), item.id)));
    if (rule) listId.value = rule.listId;
    fillSections();
    sectionId.value = rule?.sectionId || "";
    cancel.hidden = !rule;
    submit.textContent = rule ? "Зберегти зміни" : "Додати правило";
    if (rule) phrase.focus();
  }

  function renderRules() {
    rows.replaceChildren();
    for (const rule of availableKeywordRules()) {
      const row = document.createElement("article");
      const title = document.createElement("strong");
      title.textContent = rule.phrase;
      const place = document.createElement("p");
      place.textContent = keywordDestination(rule) ? keywordLabel(rule) : "Потребує оновлення";
      const modify = document.createElement("button");
      modify.textContent = "Редагувати";
      modify.onclick = () => edit(rule);
      const remove = document.createElement("button");
      remove.textContent = "Видалити";
      remove.onclick = () => save(availableKeywordRules().filter(item => item !== rule));
      row.append(title, place, modify, " ", remove);
      rows.append(row);
    }
  }

  async function save(rules) {
    if (saving) return;
    saving = true;
    const now = nowIso();
    const record = { id: "list-keywords", entityVersion: 1, rules,
      createdAt: listKeywordSettings?.createdAt || now, updatedAt: now };
    try {
      await appDb.put("settings", record);
      listKeywordSettings = record;
      edit();
      renderRules();
    } catch {
      showError("Не вдалося зберегти правила. Спробуйте ще раз.");
    } finally {
      saving = false;
    }
  }

  document.querySelector("#list-keywords-open").onclick = () => {
    edit();
    renderRules();
    dialog.showModal();
  };
  dialog.querySelector(".settings-close").onclick = () => dialog.close();
  dialog.addEventListener("keydown", event => {
    if (event.key === "Escape") event.stopPropagation();
  });
  listId.onchange = fillSections;
  form.onreset = event => { event.preventDefault(); edit(); };
  form.onsubmit = event => {
    event.preventDefault();
    const next = { phrase: phrase.value.trim().replace(/\s+/gu, " "), listId: listId.value, sectionId: sectionId.value || null };
    if (!next.phrase) return showError("Введіть слово або фразу.");
    if (!keywordDestination(next) || sectionId.selectedIndex < 0) return showError("Виберіть список і секцію або «Без секції».");
    const rules = availableKeywordRules().filter(rule => rule !== editing);
    if (rules.some(rule => rule.phrase.toLowerCase() === next.phrase.toLowerCase())) return showError("Ця фраза вже використовується.");
    if (rules.some(rule => rule.listId === next.listId && rule.sectionId === next.sectionId)) return showError("Для цього місця вже є правило.");
    save([...rules, next]);
  };
}

