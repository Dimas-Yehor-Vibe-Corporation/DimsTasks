let listKeywordSettings = null;

function availableKeywordRules() {
  const rules = listKeywordSettings?.rules;
  return Array.isArray(rules) ? rules.filter(rule => typeof rule?.phrase === "string" && rule.phrase.trim() &&
    typeof rule.listId === "string" && (rule.sectionId === null || typeof rule.sectionId === "string")) : [];
}

function keywordDestination(rule, data = { lists, sections }) {
  const list = data.lists.find(item => item.id === rule.listId);
  if (!list) return null;
  const section = data.sections.find(item => item.listId === list.id && item.id === rule.sectionId);
  if (rule.sectionId !== null && !section) return null;
  return { listId: list.id, sectionId: rule.sectionId };
}

// Resolve against the same snapshot that will receive the new task.
function applyKeywordDraft(task, draft, data) {
  if (draft?.durationMinutes) task.durationMinutes = draft.durationMinutes;
  if (draft?.reminder) task.reminder = createReminder(draft.reminder);
  if (!draft?.destination) return;
  const destination = keywordDestination(draft.destination, data);
  if (destination) {
    Object.assign(task, destination);
    return destination;
  }
  task.title = draft.literalTitle;
  if (!keywordDestination(task, data)) {
    task.listId = INBOX_LIST_ID;
    task.sectionId = null;
  }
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

function normalizeKeywordPhrase(value) {
  return value.trim().replace(/\s+/gu, " ");
}

function keywordGroups() {
  const groups = new Map();
  for (const rule of availableKeywordRules()) {
    const key = JSON.stringify([rule.listId, rule.sectionId]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(rule);
  }
  const ordered = [...lists].sort((a, b) =>
    Number(isListArchived(a)) - Number(isListArchived(b)) || compareLists(a, b));
  const result = [];
  for (const list of ordered) {
    for (const id of [null, ...listSections(list.id).map(section => section.id)]) {
      const key = JSON.stringify([list.id, id]);
      if (groups.has(key)) result.push(groups.get(key));
      groups.delete(key);
    }
  }
  return result.concat([...groups.values()]);
}

function addKeywordPreview(option, rules) {
  const row = document.createElement("div");
  row.className = "keyword-choice";
  const preview = document.createElement("ul");
  preview.hidden = true;
  preview.id = "keyword-preview-" + option.dataset.listId;
  for (const rule of rules) {
    const item = document.createElement("li");
    item.textContent = rule.phrase;
    if (rule.sectionId !== null) {
      const section = sections.find(item => item.id === rule.sectionId && item.listId === rule.listId);
      const label = document.createElement("span");
      label.textContent = " · " + (section?.title || "Секція недоступна");
      item.append(label);
    }
    preview.append(item);
  }
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "keyword-disclosure";
  toggle.setAttribute("aria-label", "Кодові фрази списку «" + option.textContent + "» — " + rules.length);
  toggle.setAttribute("aria-expanded", "false");
  toggle.setAttribute("aria-controls", preview.id);
  toggle.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3"/></svg>';
  const arrow = document.createElement("span");
  arrow.className = "dropdown-chevron";
  toggle.append(String(rules.length), arrow);
  toggle.onclick = event => {
    event.stopPropagation();
    preview.hidden = !preview.hidden;
    toggle.setAttribute("aria-expanded", String(!preview.hidden));
    if (!preview.hidden) preview.firstElementChild.scrollIntoView({ block: "nearest" });
  };
  option.replaceWith(row);
  row.append(option, toggle, preview);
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

  const trigger = dialog.querySelector("#keyword-trigger");
  const picker = document.querySelector("#keyword-picker");
  picker.addEventListener("close", () => {
    picker.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    trigger.focus({ preventScroll: true });
  });
  picker.addEventListener("keydown", event => {
    if (event.key === "Escape") event.stopPropagation();
  });
  picker.onclick = event => {
    if (event.target !== picker) return;
    const rect = picker.getBoundingClientRect();
    if (event.clientY < rect.top || event.clientX < rect.left || event.clientX > rect.right) picker.close();
  };
  trigger.onclick = () => {
    renderSelectedListOptions(lists, listId.value, picker, false, () => picker.close());
    picker.removeAttribute("role");
    picker.setAttribute("aria-label", "Вибрати список");
    const rules = availableKeywordRules();
    for (const option of picker.querySelectorAll("[data-list-id]")) {
      const id = option.dataset.listId;
      option.removeAttribute("role");
      option.setAttribute("aria-pressed", option.getAttribute("aria-selected"));
      option.removeAttribute("aria-selected");
      option.onclick = () => {
        if (listId.value !== id) {
          listId.value = id;
          fillSections();
        }
        picker.close();
      };
      const phrases = rules.filter(rule => rule.listId === id);
      if (phrases.length) addKeywordPreview(option, phrases);
    }
    syncListPickerViewport(picker);
    picker.hidden = false;
    picker.showModal();
    picker.scrollTop = 0;
    trigger.setAttribute("aria-expanded", "true");
  };

  function fillSections() {
    const selected = lists.find(item => item.id === listId.value);
    trigger.firstElementChild.textContent = selected ? displayListTitle(selected) : "Виберіть список";
    sectionId.replaceChildren(new Option("Без секції", ""),
      ...listSections(listId.value).map(item => new Option(item.title, item.id)));
  }

  function edit(rule = null, target = rule) {
    editing = rule;
    showError("");
    phrase.value = rule?.phrase || "";
    listId.value = target ? lists.find(item => item.id === target.listId)?.id || "" : lists[0]?.id || "";
    fillSections();
    sectionId.value = target?.sectionId || "";
    cancel.hidden = !target;
    submit.textContent = rule ? "Зберегти зміни" : "Додати правило";
    if (target) {
      form.scrollIntoView({ block: "center" });
      phrase.focus();
    }
  }

  function ruleRow(rule) {
    const row = document.createElement("div");
    row.className = "keyword-phrase";
    const title = document.createElement("strong");
    title.textContent = rule.phrase;
    const modify = document.createElement("button");
    modify.textContent = "Редагувати";
    modify.onclick = () => edit(rule);
    const remove = document.createElement("button");
    remove.textContent = "Видалити";
    remove.onclick = async () => {
      if (await confirmTrashAction("Видалити кодову фразу?", rule.phrase, "Видалити")) {
        save(listKeywordSettings.rules.filter(item => item !== rule));
      }
    };
    row.append(title, modify, remove);
    return row;
  }

  function renderRules() {
    rows.replaceChildren();
    for (const group of keywordGroups()) {
      const rule = group[0];
      const list = lists.find(item => item.id === rule.listId);
      const section = sections.find(item => item.listId === rule.listId && item.id === rule.sectionId);
      const card = document.createElement("article");
      const heading = document.createElement("h3");
      if (list?.customFields?.accentColor) {
        const dot = document.createElement("span");
        setListGlyph(dot, list);
        heading.append(dot);
      }
      heading.append(list ? displayListTitle(list) : "Список недоступний");
      const place = document.createElement("p");
      place.textContent = section?.title || (rule.sectionId === null ? "Без секції" : "Секція недоступна");
      if (isListArchived(list)) place.append(" · Архів");
      card.append(heading, place);
      const destination = keywordDestination(rule);
      if (!destination) {
        const warning = document.createElement("small");
        warning.textContent = "Потребує оновлення";
        card.append(warning);
      }
      card.append(...group.map(ruleRow));
      if (destination) {
        const add = document.createElement("button");
        add.textContent = "+ Додати синонім";
        add.onclick = () => edit(null, destination);
        card.append(add);
      }
      rows.append(card);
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
  form.onreset = event => { event.preventDefault(); edit(); };
  form.onsubmit = event => {
    event.preventDefault();
    const next = { phrase: normalizeKeywordPhrase(phrase.value), listId: listId.value, sectionId: sectionId.value || null };
    if (!next.phrase) return showError("Введіть слово або фразу.");
    if (!keywordDestination(next) || sectionId.selectedIndex < 0) return showError("Виберіть список і секцію або «Без секції».");
    const key = next.phrase.toLowerCase();
    const conflict = availableKeywordRules().find(rule =>
      rule !== editing && normalizeKeywordPhrase(rule.phrase).toLowerCase() === key);
    if (conflict) {
      const list = lists.find(item => item.id === conflict.listId);
      const place = list ? keywordLabel(conflict) + (isListArchived(list) ? " · Архів" : "") : "Список недоступний";
      return showError("Ця кодова фраза вже використовується — " + place + ".");
    }
    const rules = Array.isArray(listKeywordSettings?.rules) ? listKeywordSettings.rules : [];
    save(editing ? rules.map(rule => rule === editing ? next : rule) : [...rules, next]);
  };
}
