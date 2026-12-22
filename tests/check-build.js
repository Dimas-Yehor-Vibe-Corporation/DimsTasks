// Перевіряє, що браузер зможе розібрати зібраний застосунок. Запуск після scripts/build.py:
//   node tests/check-build.js
// scripts/build.py лише склеює файли, тому синтаксичну помилку чи повторне оголошення
// в спільній області видимості видно тільки тут.
const { readFileSync, readdirSync } = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const failures = [];

function compile(code, filename, lineOffset = 0) {
  try {
    new vm.Script(code, { filename, lineOffset });
    return true;
  } catch (error) {
    // Перші рядки стека: файл, номер рядка, сам рядок і текст помилки.
    failures.push(error.stack.split("\n    at ")[0]);
    return false;
  }
}

const sources = readdirSync(path.join(root, "src/js")).filter(name => name.endsWith(".js"));
const sourcesValid = sources
  .map(name => compile(readFileSync(path.join(root, "src/js", name), "utf8"), `src/js/${name}`))
  .every(Boolean);

// All files share one scope, so a second top-level function with the same name silently
// replaces the first one instead of failing. Duplicate let/const fail in compile() below.
const functionFiles = new Map();
for (const name of sources) {
  const code = readFileSync(path.join(root, "src/js", name), "utf8");
  for (const match of code.matchAll(/^(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/gm)) {
    functionFiles.set(match[1], [...(functionFiles.get(match[1]) || []), `src/js/${name}`]);
  }
}
for (const [name, files] of functionFiles) {
  if (files.length > 1) failures.push(`Duplicate top-level function ${name}: ${files.join(", ")}`);
}
// app-start.js starts the app, so every other file must be evaluated before it.
const jsFiles = [...readFileSync(path.join(root, "scripts/build.py"), "utf8").matchAll(/ROOT \/ "src\/js\/([^"]+)"/g)].map(match => match[1]);
if (jsFiles.at(-1) !== "app-start.js") failures.push(`scripts/build.py: JS_FILES must end with src/js/app-start.js, got ${jsFiles.at(-1)}`);

// page.waitForFunction does not await an async predicate and resolves at once. Use waitInPage from tests/e2e-helper.js.
for (const name of readdirSync(path.join(root, "tests")).filter(name => name.endsWith(".js") && name !== "check-build.js")) {
  readFileSync(path.join(root, "tests", name), "utf8").split("\n").forEach((line, index) => {
    if (/\.waitForFunction\(\s*async\b/.test(line)) failures.push(`tests/${name}:${index + 1}: waitForFunction with an async predicate never waits; use waitInPage`);
  });
}

const html = readFileSync(path.join(root, "dist/index.html"), "utf8");
const open = html.lastIndexOf("\n<script>\n");
const close = html.lastIndexOf("\n</script>");
if (open < 0 || close < open) {
  failures.push("dist/index.html: не знайдено вбудований скрипт");
} else if (sourcesValid) {
  const start = open + "\n<script>\n".length;
  compile(html.slice(start, close), "dist/index.html", html.slice(0, start).split("\n").length - 1);
}

if (failures.length) {
  console.error(`Збірка зламана:\n\n${failures.join("\n\n")}`);
  process.exit(1);
}
console.log(`Збірка розбирається: ${sources.length} файлів src/js і dist/index.html`);
