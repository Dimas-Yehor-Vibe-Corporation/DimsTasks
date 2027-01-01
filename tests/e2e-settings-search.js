const assert = require("node:assert/strict");
const { openTestApp } = require("./e2e-helper");

(async () => {
  const { browser, page, errors } = await openTestApp();
  try {
    await page.click("#main-menu-open");
    await page.click("#settings-open");
    const settings = page.locator("#settings-screen");
    await settings.and(page.locator(".is-open")).waitFor();
    const search = settings.getByRole("searchbox", { name: "Пошук налаштувань" });
    const results = settings.locator("#settings-search-results");
    const fullSettings = settings.locator(".settings-list");
    const release = settings.locator("#settings-release");
    await release.waitFor();
    const version = await release.textContent();
    assert.match(version, /^(?:\d+(?:\.\d+)+(?:\+\d+)? від \d{1,2} [а-яіїєґ]{3}|Версія розробки · [a-f0-9]{12})$/);
    assert.equal(await settings.locator(".settings-version .release-label").textContent(), version);
    const releaseBox = await release.boundingBox();
    assert.ok(releaseBox && releaseBox.y >= 0 && releaseBox.y + releaseBox.height <= 844);
    const appearance = settings.locator(".settings-group").filter({ has: page.locator("#settings-appearance-heading") });
    const theme = appearance.locator("#theme-toggle");
    const systemTheme = appearance.locator("#system-theme-toggle");
    const nightTheme = results.getByRole("button", { name: "Нічна тема Вигляд і запуск", exact: true });
    const themeValues = [await theme.isChecked(), await systemTheme.isChecked()];
    await appearance.locator("summary").click();

    await search.fill("  НІЧНА ТЕМА  ");
    await nightTheme.waitFor();
    assert.match(await results.locator("li").first().innerText(), /^Нічна тема/);
    await fullSettings.waitFor({ state: "hidden" });
    await release.waitFor();
    assert.equal(await release.textContent(), version);

    await search.fill("старт екран");
    await results.getByRole("button", { name: "Стартовий екран Вигляд і запуск", exact: true }).waitFor();

    await search.fill("залишати вікно відкритим");
    await results.getByRole("button", { name: /Додавати завдання одне за одним.*Завдання/ }).waitFor();

    await search.fill("резервна копія");
    await results.getByRole("button", { name: "Експортувати копію Резервна копія", exact: true }).waitFor();

    await search.fill("фіолетовий слон");
    await settings.getByRole("status").getByText("Налаштувань не знайдено").waitFor();
    await results.waitFor({ state: "hidden" });
    await settings.getByRole("button", { name: "Очистити пошук" }).click();
    await fullSettings.waitFor();
    assert.equal(await search.inputValue(), "");
    assert.equal(await appearance.getAttribute("open"), null);

    await search.fill("темний режим");
    await nightTheme.click();
    await fullSettings.waitFor();
    const themeRow = appearance.locator('label[for="theme-toggle"]');
    await themeRow.waitFor();
    await page.waitForFunction(() => document.activeElement === document.querySelector('label[for="theme-toggle"]'));
    const viewport = await themeRow.boundingBox();
    assert.ok(viewport.y >= 0 && viewport.y + viewport.height <= 844);
    assert.deepEqual([await theme.isChecked(), await systemTheme.isChecked()], themeValues);
    assert.equal(await search.inputValue(), "");

    await search.fill("період зберігання журналу");
    await results.getByRole("button", { name: "Період зберігання журналу Діагностика", exact: true }).click();
    await settings.locator("#diagnostics-retention").waitFor();

    await search.fill("нова версія");
    await results.getByRole("button", { name: /Перевірити оновлення/ }).click();
    await settings.locator("#check-app-update").waitFor();
    assert.equal(await search.inputValue(), "");
    assert.equal(await release.textContent(), version);

    await page.click("#settings-close");
    await settings.waitFor({ state: "hidden" });
    await page.click("#settings-open");
    await fullSettings.waitFor();
    assert.equal(await search.inputValue(), "");
    assert.deepEqual(errors, []);
    console.log("Settings search: PASS");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
