const assert = require("node:assert/strict");
const { openTestApp } = require("./e2e-helper");

const darkPalette = [
  null, "255, 135, 135", "255, 169, 77", "255, 212, 59", "197, 162, 133", "174, 165, 140",
  "169, 227, 75", "105, 219, 124", "56, 217, 169", "59, 201, 219", "116, 143, 252",
  "151, 117, 250", "218, 119, 242", "247, 131, 172", "209, 214, 216"
];

const palette = [
  ["", "Без кольору"],
  ["red", "Червоний", "250, 82, 82"],
  ["#E05A3A", "Помаранчевий", "253, 126, 20"],
  ["#D4A017", "Жовтий", "250, 176, 5"],
  ["brown", "Коричневий", "168, 124, 86"],
  ["sand", "Піщаний", "134, 124, 101"],
  ["lime", "Салатовий", "130, 201, 30"],
  ["#2D9E6B", "Зелений", "64, 192, 87"],
  ["teal", "Бірюзовий", "18, 184, 134"],
  ["cyan", "Блакитний", "21, 170, 191"],
  ["indigo", "Індиго", "76, 110, 245"],
  ["#9B59B6", "Фіолетовий", "121, 80, 242"],
  ["purple-tw", "Пурпурний", "190, 75, 219"],
  ["#E05E87", "Рожевий", "230, 73, 128"],
  ["stone", "Кам’яний", "151, 155, 157"]
];

(async () => {
  const { browser, page, errors } = await openTestApp();
  page.setDefaultTimeout(5000);
  const editor = page.locator("#list-editor");
  const picker = page.locator("#list-color-options");
  const menuItem = id => page.locator(`#main-menu [data-list-id="${id}"]`);
  const stored = id => page.evaluate(async id => (await listDb.all())
    .find(list => list.id === id).customFields.accentColor, id);
  const selected = () => picker.locator("input:checked").inputValue();
  const save = async () => {
    await page.click("#list-editor-save");
    await editor.waitFor({ state: "hidden" });
  };
  const openEditor = async id => {
    await page.click("#main-menu-open");
    await menuItem(id).click();
    await page.click("#list-editor-open");
    await picker.waitFor();
  };
  const values = () => picker.locator("input").evaluateAll(inputs => inputs.map(input => input.value));
  const marker = async id => {
    await page.click("#main-menu-open");
    const color = await menuItem(id).locator(".list-color-dot").evaluate(dot => getComputedStyle(dot).backgroundColor);
    await page.click('#main-menu-open[aria-expanded="true"]');
    return color;
  };
  try {
    await page.locator("html[data-appearance-ready]").waitFor({ state: "attached" });
    await page.evaluate(async () => {
      await listDb.putMany([
        createList({ id: "brown-list", title: "Перший список" }),
        createList({ id: "sand-list", title: "Другий список" }),
        createList({ id: "old-list", title: "Старий список", customFields: { accentColor: "blue" } })
      ]);
    });
    await page.reload();
    const oldMarker = await marker("old-list");
    assert.equal(await page.evaluate(() => todayGroupPickerColors().length), 9);
    await openEditor("brown-list");
    assert.equal(await selected(), "");
    for (const scheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.locator(`html[data-theme="${scheme}"]`).waitFor({ state: "attached" });
      const actual = await picker.locator("input").evaluateAll(inputs => inputs.map(input => {
        const { width, height, left, right } = input.parentElement.getBoundingClientRect();
        return {
          id: input.value, name: input.getAttribute("aria-label"),
          fill: getComputedStyle(input.nextElementSibling).backgroundColor,
          fits: width >= 44 && height >= 44 && left >= 0 && right <= innerWidth
        };
      }));
      assert.deepEqual(actual, palette.map(([id, name, light], index) => {
        const rgb = scheme === "dark" ? darkPalette[index] : light;
        return { id, name, fill: rgb ? `rgb(${rgb})` : "rgba(0, 0, 0, 0)", fits: true };
      }));
      for (const name of ["Жовтий", "Фіолетовий", "Кам’яний"]) {
        const radio = picker.getByRole("radio", { name, exact: true });
        await radio.check();
        assert.equal(await radio.evaluate(input => getComputedStyle(input.nextElementSibling).outlineWidth), "2px");
      }
    }
    await page.emulateMedia({ colorScheme: "light" });
    await page.locator('html[data-theme="light"]').waitFor({ state: "attached" });
    await page.fill("#list-editor-name", "");
    await page.click("#list-editor-close");
    await page.locator("#list-editor-error").waitFor();
    assert.equal(await stored("brown-list"), undefined);
    await page.fill("#list-editor-name", "Перший список");
    await picker.getByRole("radio", { name: "Коричневий" }).check();
    await save();
    assert.equal(await stored("brown-list"), "brown");
    assert.equal(await marker("brown-list"), "rgb(168, 124, 86)");
    await openEditor("sand-list");
    await picker.getByRole("radio", { name: "Піщаний" }).check();
    await save();
    assert.equal(await stored("sand-list"), "sand");
    await openEditor("old-list");
    assert.equal(await selected(), "blue");
    assert.equal((await values()).length, 16);
    assert.equal(await picker.locator("input:checked + span").evaluate(dot => getComputedStyle(dot).backgroundColor), oldMarker);
    await save();
    assert.equal(await stored("old-list"), "blue");

    await page.reload();
    await openEditor("sand-list");
    assert.equal(await selected(), "sand");
    await save();
    assert.equal(await marker("sand-list"), "rgb(134, 124, 101)");

    const restored = await page.evaluate(async () => {
      const { blob } = await prepareBackup();
      const data = await parseBackup(blob);
      await appDb.replaceAll(data);
      return Object.fromEntries((await listDb.all())
        .filter(list => list.kind === "regular")
        .map(list => [list.id, list.customFields.accentColor]));
    });
    assert.deepEqual(restored, { "brown-list": "brown", "sand-list": "sand", "old-list": "blue" });
    await page.reload();
    await openEditor("brown-list");
    assert.equal(await selected(), "brown");
    await picker.getByRole("radio", { name: "Без кольору" }).check();
    await save();
    assert.equal(await stored("brown-list"), undefined);
    await openEditor("brown-list");
    assert.equal(await selected(), "");
    assert.deepEqual(errors, []);
    console.log("Open Props list palette OK");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
