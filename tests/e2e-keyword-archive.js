const assert = require("node:assert/strict");
const { openTestApp } = require("./e2e-helper");

async function scenario(run) {
  const { browser, page, errors } = await openTestApp({ fixedTime: new Date(2026, 8, 3, 9) });
  try {
    await page.evaluate(async () => {
      const list = createList({ id: "out", title: "Надворі", isListArchived: true });
      list.customFields.accentColor = "blue";
      await listDb.putMany([list, createList({ id: "work", title: "Робота" })]);
      await sectionDb.put(createSection({ id: "park", title: "Парк", listId: "out" }));
      const now = nowIso();
      const rules = ["надворі", "на дворі", "на вулиці"].map(phrase => ({ phrase, listId: "out", sectionId: null }));
      rules.push({ phrase: "офіс", listId: "work", sectionId: null });
      await appDb.put("settings", { id: "list-keywords", entityVersion: 1, rules, createdAt: now, updatedAt: now });
    });
    await reload(page);
    const result = await run(page);
    assert.deepEqual(errors, []);
    return result;
  } finally {
    await browser.close();
  }
}

const reload = page => page.reload({ waitUntil: "networkidle" });
const tasks = page => page.evaluate(() => taskDb.all());
const rules = page => page.evaluate(async () => (await appDb.get("settings", "list-keywords")).rules);
const archived = page => page.evaluate(async () => (await appDb.get("lists", "out")).isListArchived);

async function quick(page, title, phrase, beforeSave) {
  await page.click("#nav-inbox");
  await page.click("#add-task-btn");
  await page.fill("#quick-task-title", title);
  if (phrase) assert.ok((await page.locator("#quick-task-title-mirror mark").allTextContents()).includes(phrase));
  if (beforeSave) await beforeSave();
  await page.press("#quick-task-title", "Enter");
  await page.locator("#quick-task-backdrop").waitFor({ state: "hidden" });
}

async function compareMove(page, manual) {
  await page.evaluate(() => taskDb.put(createTask({ id: "existing", title: "Сусід", listId: "out" })));
  const phrase = manual ? "" : " на вулиці";
  await quick(page, "Купити воду" + phrase + " завтра о 10", phrase.trim());
  if (manual) {
    await page.locator("#task-list .task-open").filter({ hasText: "Купити воду" }).click();
    await page.click("#task-list-trigger");
    await page.click("#task-list-options .list-archive-trigger");
    await page.click('#task-list-options [data-list-id="out"]');
    await page.locator("#task-list-options").waitFor({ state: "hidden" });
    await page.click("#task-editor-back");
    await page.locator("#task-editor").waitFor({ state: "hidden" });
  }
  await reload(page);
  assert.equal(await archived(page), true);
  const all = await tasks(page);
  assert.equal(all.length, 2);
  const task = all.find(item => item.title === "Купити воду");
  assert.deepEqual([task.listId, task.sectionId, task.position, task.status, task.dueDate, task.dueTime],
    ["out", null, 0, "active", "2026-09-04", "10:00"]);
  assert.equal(all.find(item => item.id === "existing").position, 1);
  await page.evaluate(() => openList("out"));
  await page.locator("#task-list .task-text").filter({ hasText: "Купити воду" }).waitFor();
  await page.click("#nav-upcoming");
  await page.locator("#upcoming-screen").waitFor();
  const upcoming = await page.locator("#upcoming-screen").innerText();
  const { id, createdAt, updatedAt, lastEditedAt, ...properties } = task;
  return { properties, upcoming: upcoming.includes(task.title) };
}

async function settings(page) {
  await page.click("#main-menu-open");
  await page.click("#settings-open");
  if (!await page.isVisible("#list-keywords-open")) await page.click("#settings-tasks-heading");
  await page.click("#list-keywords-open");
}

async function lifecycle(page) {
  await settings(page);
  const picker = page.locator("#keyword-picker");
  const trigger = page.locator("#keyword-trigger");
  const group = picker.locator(".list-archive-trigger");
  const option = picker.locator('[data-list-id="out"]');
  const toggle = option.locator("+ .keyword-disclosure");
  const form = page.locator("#list-keywords form");
  const cards = page.locator("#keyword-rules article");
  const save = async phrase => {
    await form.locator("[name=phrase]").fill(phrase);
    await form.locator("[type=submit]").click();
  };
  await trigger.click();
  assert.equal(await group.getAttribute("aria-expanded"), "false");
  await group.click();
  await toggle.click();
  assert.equal(await toggle.textContent(), "3");
  assert.equal(await trigger.textContent(), "Нові");
  assert.equal(await option.locator(".list-color-dot").count(), 1);
  if (process.env.KEYWORD_ARCHIVE_SHOTS) {
    await option.scrollIntoViewIfNeeded();
    await page.screenshot({ animations: "disabled", path: process.env.KEYWORD_ARCHIVE_SHOTS + "/archive.png" });
  }
  await option.click();
  await form.locator("[name=sectionId]").selectOption("park");
  await save(" ОФІС ");
  assert.match(await page.innerText("#list-keywords [role=alert]"), /Робота/);
  await save("у парку");
  await cards.getByText("у парку", { exact: true }).waitFor();
  assert.deepEqual(await cards.locator("h3").allTextContents(), ["Робота", "Надворі", "Надворі"]);
  await cards.last().getByText("Редагувати").click();
  await trigger.click();
  assert.equal(await group.getAttribute("aria-expanded"), "false");
  assert.equal(await option.getAttribute("aria-pressed"), "true");
  await group.click();
  assert.equal(await toggle.textContent(), "4");
  await picker.locator(".list-dropdown-search-back").click();
  assert.equal(await form.locator("[name=sectionId]").inputValue(), "park");
  await save("біля парку");
  await cards.getByText("біля парку", { exact: true }).waitFor();
  if (process.env.KEYWORD_ARCHIVE_SHOTS) {
    await cards.last().scrollIntoViewIfNeeded();
    await page.screenshot({ animations: "disabled", path: process.env.KEYWORD_ARCHIVE_SHOTS + "/archive-cards.png" });
  }
  const original = await rules(page);
  await reload(page);
  await quick(page, "Прогулянка біля парку", "біля парку");
  assert.equal((await tasks(page))[0].sectionId, "park");
  for (const state of [false, true, false]) {
    await page.evaluate(() => openList("out"));
    await page.click("#list-editor-open");
    await page.locator("#list-editor-archived").setChecked(state);
    await page.click("#list-editor-save");
    await page.locator("#list-editor").waitFor({ state: "hidden" });
    assert.equal(await archived(page), state);
    await quick(page, "Вода на дворі", "на дворі");
    await reload(page);
    await quick(page, "Вода надворі", "надворі");
    assert.deepEqual(await rules(page), original);
    assert.equal(await archived(page), state);
    await settings(page);
    assert.equal(await cards.count(), 3);
    assert.equal(await cards.locator("p").filter({ hasText: "Архів" }).count(), state ? 2 : 0);
    await trigger.click();
    assert.equal(await toggle.textContent(), "4");
    await reload(page);
  }
  const all = await tasks(page);
  assert.equal(all.length, 7);
  assert.ok(all.every(task => task.listId === "out"));
  await quick(page, "Зустріч біля парку завтра о 10", "біля парку", () =>
    page.evaluate(() => appDb.delete("sections", "park")));
  const fallback = (await tasks(page)).find(task => task.title === "Зустріч біля парку");
  assert.deepEqual([fallback.listId, fallback.dueDate, fallback.dueTime], ["system-list-inbox", "2026-09-04", "10:00"]);
  await quick(page, "Взяти ключі офіс", "офіс", () => page.evaluate(() => appDb.delete("lists", "work")));
  assert.ok((await tasks(page)).some(task => task.title === "Взяти ключі офіс" && task.listId === "system-list-inbox"));
}

(async () => {
  const manual = await scenario(page => compareMove(page, true));
  assert.deepEqual(await scenario(page => compareMove(page, false)), manual);
  await scenario(lifecycle);
  await scenario(async page => {
    const result = await page.evaluate(async () => {
      const project = createProject({ title: "Подорож", lastListId: "out", addNewTasksFirst: false });
      await projectDb.put(project);
      projects = await projectDb.all();
      activeProjectId = project.id;
      const text = "Звичайний крок\nВода надворі";
      const drafts = prepareTitleDateDrafts(text, matchListKeywords(text, [], []));
      await addProjectSteps(drafts.map(item => item.title), { drafts });
      return (await taskDb.all()).sort((a, b) => a.position - b.position)
        .map(task => [task.title, task.listId, task.position, task.projectPosition]);
    });
    assert.deepEqual(result, [["Вода", "out", 0, 1], ["Звичайний крок", "out", 1, 0]]);
  });
  await scenario(async page => {
    await quick(page, "Лист", "");
    await page.locator("#task-list .task-open").filter({ hasText: "Лист" }).click();
    await page.fill("#task-title", "Лист офіс завтра о 10");
    assert.equal(await page.inputValue("#task-list-select"), "work");
    await page.evaluate(() => appDb.delete("lists", "work"));
    await page.click("#task-editor-back");
    await page.locator("#task-editor").waitFor({ state: "hidden" });
    const [task] = await tasks(page);
    assert.deepEqual([task.title, task.listId, task.dueTime], ["Лист офіс", "system-list-inbox", "10:00"]);
  });
})().catch(error => { console.error(error); process.exitCode = 1; });
