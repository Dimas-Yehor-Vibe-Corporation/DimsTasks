const assert = require("node:assert/strict");
const { openTestApp } = require("./e2e-helper");

(async () => {
  const { browser, page, errors } = await openTestApp();
  try {
    const phrases = ["надворі", "на дворі", "на вулиці"];
    await page.evaluate(async () => {
      const outdoor = createList({ id: "outside", title: "Надворі", position: 0 });
      outdoor.customFields.accentColor = "blue";
      await listDb.putMany([outdoor, createList({ id: "work", title: "Робота", position: 1 }),
        createList({ id: "old", title: "Архів", isListArchived: true, position: 0 })]);
      for (const [position, id] of ["Ранок", "Вечір"].entries()) {
        await sectionDb.put(createSection({ id, title: id, listId: "work", position }));
      }
      const now = nowIso();
      await appDb.put("settings", { id: "list-keywords", entityVersion: 1, createdAt: now, updatedAt: now,
        rules: [
          { phrase: "давно", listId: "old", sectionId: null },
          { phrase: "пізно", listId: "work", sectionId: "Вечір" },
          { phrase: "рано", listId: "work", sectionId: "Ранок" },
          { phrase: "надворі", listId: "outside", sectionId: null }
        ] });
    });
    async function open() {
      await page.reload({ waitUntil: "networkidle" });
      await page.click("#main-menu-open");
      await page.click("#settings-open");
      if (!await page.isVisible("#list-keywords-open")) await page.click("#settings-tasks-heading");
      await page.click("#list-keywords-open");
    }
    const cards = page.locator("#keyword-rules article");
    const outdoor = cards.filter({ hasText: "Надворі" });
    const form = page.locator("#list-keywords form");
    const input = form.locator("input");
    const submit = async phrase => {
      await input.fill(phrase);
      await form.locator("[type=submit]").click();
    };
    const add = () => outdoor.getByText("+ Додати синонім").click();
    const row = text => page.locator(".keyword-phrase").filter({ has: page.getByText(text, { exact: true }) });
    const dot = outdoor.locator(".list-color-dot");
    const color = () => dot.evaluate(el => el.style.backgroundColor);
    await open();
    assert.deepEqual(await cards.locator("h3").allTextContents(), ["Надворі", "Робота", "Робота", "Архів"]);
    assert.deepEqual(await cards.locator("p").allTextContents(), ["Без секції", "Ранок", "Вечір", "Без секції · Архів"]);
    assert.equal(await cards.locator(".list-color-dot").count(), 1);
    const blue = await color();
    for (const phrase of phrases.slice(1)) {
      await add();
      await submit(phrase);
      await row(phrase).waitFor();
    }
    assert.deepEqual(await outdoor.locator("strong").allTextContents(), phrases);
    await add();
    for (const [value, location] of [["  НА   дворі ", "Надворі"], ["ДАВНО", "Архів"], ["рано", "Робота · Ранок"]]) {
      await submit(value);
      assert.ok((await page.innerText("#list-keywords [role=alert]")).includes(location));
    }
    await form.locator("[type=reset]").click();
    await row("пізно").getByText("Редагувати").click();
    await submit("РАНО");
    assert.match(await page.innerText("#list-keywords [role=alert]"), /Ранок/);
    await submit("пізно");
    await form.locator("[type=reset]").waitFor({ state: "hidden" });

    await page.reload({ waitUntil: "networkidle" });
    await page.click("#nav-inbox");
    for (const phrase of phrases) {
      await page.click("#add-task-btn");
      await page.fill("#quick-task-title", "Купити воду " + phrase);
      assert.deepEqual(await page.locator("#quick-task-title-mirror mark").allTextContents(), [phrase]);
      await page.press("#quick-task-title", "Enter");
      await page.locator("#quick-task-backdrop").waitFor({ state: "hidden" });
    }
    const tasks = await page.evaluate(() => taskDb.all());
    assert.equal(tasks.length, 3);
    for (const task of tasks) assert.deepEqual([task.title, task.listId, task.sectionId], ["Купити воду", "outside", null]);
    await open();
    await row("на дворі").getByText("Редагувати").click();
    const long = "на свіжому повітрі біля будинку поруч із великим парком";
    await submit(long);
    await row(long).waitFor();
    assert.deepEqual(await outdoor.locator("strong").allTextContents(), ["надворі", long, "на вулиці"]);
    for (const [width, theme] of [[390, "light"], [320, "dark"]]) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate(theme => document.documentElement.dataset.theme = theme, theme);
      await outdoor.evaluate(el => el.scrollIntoView({ block: "start" }));
      assert.ok(await page.locator("#list-keywords").evaluate(el => el.scrollWidth <= el.clientWidth));
      if (process.env.KEYWORD_SCREENSHOTS) {
        await page.screenshot({ animations: "disabled", path: process.env.KEYWORD_SCREENSHOTS + "/" + theme + ".png" });
      }
    }
    await page.evaluate(async () => {
      const list = await appDb.get("lists", "outside");
      list.position = 5;
      list.customFields.accentColor = "red";
      await listDb.put(list);
    });
    await open();
    assert.notEqual(await color(), blue);
    assert.deepEqual(await cards.locator("h3").allTextContents(), ["Робота", "Робота", "Надворі", "Архів"]);
    await row(long).getByText("Редагувати").click();
    await page.click("#keyword-trigger");
    await page.locator(`#keyword-picker [data-list-id="work"]`).click();
    await form.locator("[name=sectionId]").selectOption("Ранок");
    await submit("парк");
    await row("парк").waitFor();
    assert.deepEqual(await cards.first().locator("strong").allTextContents(), ["рано", "парк"]);
    for (const phrase of ["надворі", "на вулиці"]) {
      await row(phrase).getByText("Видалити").click();
      await page.click("#trash-confirm-yes");
      await row(phrase).waitFor({ state: "detached" });
    }
    await open();
    assert.equal(await outdoor.count(), 0);
    assert.deepEqual(await cards.locator("strong").allTextContents(), ["рано", "парк", "пізно", "давно"]);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
