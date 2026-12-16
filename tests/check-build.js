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
