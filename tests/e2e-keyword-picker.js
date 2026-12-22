const assert = require("node:assert/strict");
const { openTestApp } = require("./e2e-helper");

(async () => {
  const { browser, page, errors } = await openTestApp();
  try {
    await page.evaluate(async () => {
      const names = ["Надворі", "Робота", "За ноутом", "Планування подорожі з родиною на наступне літо"];
      const records = Array.from({ length: 24 }, (_, position) => createList({
        id: "list" + position, position, title: names[position] || "Список " + position
      }));
      records[0].customFields.accentColor = "blue";
      records[1].customFields.accentColor = "green";
      await listDb.putMany(records);
      await sectionDb.put(createSection({ id: "calls", title: "Дзвінки", listId: "list1" }));
      const rules = [];
      function add(listId, phrases, sectionId = null) {
        for (const phrase of phrases) rules.push({ listId, phrase, sectionId });
      }
      add("list0", ["надворі", "на дворі", "на вулиці"]);
      add("list1", ["офіс", "на роботі"]);
      add("list1", ["подзвонити", "передзвонити", "робочі дзвінки"], "calls");
      add("list3", ["спланувати довгоочікувану літню подорож до моря всією родиною",
        ...Array.from({ length: 10 }, (_, index) => "маршрут " + index)]);
      const now = nowIso();
      await appDb.put("settings", { id: "list-keywords", entityVersion: 1, createdAt: now, updatedAt: now, rules });
    });
    await page.reload({ waitUntil: "networkidle" });
    await page.click("#main-menu-open");
    await page.click("#settings-open");
    if (!await page.isVisible("#list-keywords-open")) await page.click("#settings-tasks-heading");
    await page.click("#list-keywords-open");
    const picker = page.locator("#keyword-picker");
    const trigger = page.locator("#keyword-trigger");
    const option = id => picker.locator(`[data-list-id="list${id}"]`);
    const toggle = id => option(id).locator("+ .keyword-disclosure");
    const preview = id => toggle(id).locator("+ ul");
    const open = async () => {
      await trigger.click();
      await picker.waitFor();
      assert.equal(await picker.locator('[aria-expanded=true]').count(), 0);
    };
    const shot = async name => {
      if (process.env.KEYWORD_PICKER_SHOTS) {
        await page.screenshot({ animations: "disabled", path: process.env.KEYWORD_PICKER_SHOTS + "/" + name + ".png" });
      }
    };
    await open();
    assert.equal(await picker.locator(".list-archive-group").count(), 0);
    const initial = await trigger.evaluate(button => button.value);
    assert.deepEqual(await picker.locator(".keyword-disclosure").allTextContents(), ["3", "5", "11"]);
    assert.equal(await toggle(2).count(), 0);
    assert.equal(await picker.locator("button button").count(), 0);
    await shot("collapsed");
    await toggle(0).click();
    assert.deepEqual(await preview(0).locator("li").allTextContents(), ["надворі", "на дворі", "на вулиці"]);
    await shot("expanded");
    await toggle(1).click();
    assert.equal(await preview(1).locator("li").count(), 5);
    assert.match(await preview(1).innerText(), /робочі дзвінки · Дзвінки/);
    assert.equal(await preview(0).isVisible(), true);
    assert.equal(await trigger.evaluate(button => button.value), initial);
    assert.equal(await picker.locator(".is-selected").getAttribute("data-list-id"), initial);
    await shot("multiple");
    await toggle(0).click();
    assert.equal(await preview(0).isVisible(), false);
    await page.setViewportSize({ width: 320, height: 700 });
    await page.evaluate(() => document.documentElement.dataset.theme = "dark");
    await toggle(3).click();
    assert.ok(await picker.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight > el.clientHeight));
    await shot("narrow");
    await option(23).scrollIntoViewIfNeeded();
    assert.ok(await picker.evaluate(el => el.scrollTop > 0));
    await page.keyboard.press("Escape");
    await picker.waitFor({ state: "hidden" });
    await page.locator("#keyword-trigger:focus").waitFor();
    await open();
    await picker.locator("input").fill("ноутом");
    assert.equal(await picker.locator(".keyword-disclosure:visible").count(), 0);
    await option(2).click();
    assert.equal(await trigger.evaluate(button => button.value), "list2");
    const form = page.locator("#list-keywords form");
    const phrases = ["ноут", "за ноутом", "за комп’ютером"];
    async function check(count) {
      await open();
      if (count) assert.equal(await toggle(2).textContent(), String(count));
      else assert.equal(await toggle(2).count(), 0);
      await picker.locator(".list-dropdown-search-back").click();
    }
    for (const [index, phrase] of phrases.entries()) {
      if (index) {
        await open();
        await option(2).click();
      }
      await form.locator("[name=phrase]").fill(phrase);
      await form.locator("[type=submit]").click();
      await page.locator("#keyword-rules").getByText(phrase, { exact: true }).waitFor();
      await check(index + 1);
    }
    await page.locator(".keyword-phrase").filter({ hasText: "за ноутом" }).getByText("Редагувати").click();
    await form.locator("[name=phrase]").fill("на ноутбуці");
    await form.locator("[type=submit]").click();
    await page.locator("#keyword-rules").getByText("на ноутбуці").waitFor();
    phrases[1] = "на ноутбуці";
    await open();
    await toggle(2).click();
    assert.deepEqual(await preview(2).locator("li").allTextContents(), phrases);
    await picker.locator(".list-dropdown-search-back").click();
    for (const [index, phrase] of phrases.entries()) {
      const row = page.locator(".keyword-phrase").filter({ has: page.getByText(phrase, { exact: true }) });
      await row.getByText("Видалити").click();
      await page.click("#trash-confirm-yes");
      await row.waitFor({ state: "detached" });
      await check(2 - index);
    }
    await page.reload({ waitUntil: "networkidle" });
    await page.click("#nav-inbox");
    const taskId = await page.evaluate(async () => {
      const task = createTask({ title: "Перенести", listId: INBOX_LIST_ID });
      await taskDb.put(task);
      await refresh();
      return task.id;
    });
    const card = page.locator("#task-list .swipe-row").filter({ hasText: "Перенести" });
    await card.hover();
    await page.mouse.down();
    await page.waitForFunction(id => selectedTaskIds.has(id), taskId);
    await page.mouse.up();
    await page.click("#list-selected");
    const move = page.locator("#selected-list-options");
    await move.waitFor();
    assert.equal(await move.locator(".keyword-disclosure").count(), 0);
    await move.locator('[data-list-id="list0"]').click();
    await move.waitFor({ state: "hidden" });
    assert.equal(await page.evaluate(async id => (await appDb.get("tasks", id)).listId, taskId), "list0");
    await page.openFullTaskEditor();
    await page.click("#task-list-trigger");
    const manual = page.locator("#task-list-options");
    assert.equal(await manual.locator(".keyword-disclosure").count(), 0);
    await manual.locator('[data-list-id="list0"]').click();
    assert.equal(await page.inputValue("#task-list-select"), "list0");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
