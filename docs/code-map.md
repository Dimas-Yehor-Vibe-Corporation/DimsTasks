# Мапа JavaScript-коду

- `src/js/diagnostics.js` — окремий локальний журнал структурних подій і звіт у НаГ.
- `src/js/db.js` — IndexedDB, сховище та оновлення схеми.
- `src/js/model.js` — моделі завдань, списків і проєктів, обчислення та правила порядку.
- `src/js/title-parser.js` — розпізнавання українських календарних дат.
- `src/js/title-date-field.js` — спільна взаємодія поля назви з розпізнаними датами.
- `src/js/import-export.js` — резервні копії, експорт та імпорт.
- `src/js/search.js` — нормалізація запитів, зіставлення слів, ранжування й позиції збігів.
- `src/js/search-dialog.js` — спільний діалог пошуку, його стан, рендер результатів, дії та повернення з відкритого результату.
- `src/js/ui.js` — спільні елементи інтерфейсу (`els`), відображення завдань і списків, форматування дат.
- `src/js/rich-description.js` — розбір, відображення й редагування форматованих описів, посилання та чеклісти. Підключає редактори завдання й проєкту після ініціалізації `els` у `ui.js`.
- `src/js/gestures.js` — свайпи й перетягування завдань, списків і карток проєктів.
- `src/js/date-picker.js` — стан і відображення календаря та діалогу вибору часу.
- `src/js/projects.js` — екрани проєктів, редактор і дії з проєктами.
- `src/js/upcoming.js` — стан екрана «Скоро», стрічка, календар, виділення й жести. Використовує функції дат із `ui.js` і `date-picker.js`, а в обробниках подій звертається до спільного стану завдань, виділення й дій із `app.js`.
- `src/js/app.js` — запуск застосунку, обробники подій, дії із завданнями та списками; застосування вибраної дати до завдань і проєктів.

Для роботи із завданнями й списками шукайте правила в `model.js`, відображення в `ui.js`, а обробники дій в `app.js`. Для проєктів дивіться `projects.js`; для жестів — `gestures.js`; для календаря й часу — `date-picker.js` (їхні обробники подій залишаються в `app.js`).

Порядок об’єднання файлів задає `JS_FILES` у `scripts/build.py`. Файли поки не є ES-модулями: їхній код виконується в одному вбудованому скрипті та використовує спільну область видимості.

## Adding code

New screens, dialogs, and features go into their own file in `src/js` and into `JS_FILES`. `app.js` is being split into topic files (`app-*.js`); do not add new code to it.

## Де шукати код за назвою екрана або елемента

| Скорочення або фраза з запиту | Екран або контекст | Де почати в коді | Пов’язаний тест |
| --- | --- | --- | --- |
| ГПо | Глобальний пошук із ГМ | `src/js/search-dialog.js` — `showGlobalSearch` (режим `global`), `openGlobalSearchResult` | `tests/e2e-global-search.js` — відкриття з ГМ, перехід до результату й повернення |
| МоПо | Швидкий пошук завдань зі «Сьогодні» | `src/js/search-dialog.js` — `showGlobalSearch` (режим `today`), `renderSearchResult` | `tests/e2e-global-search.js` — додавання знайденого завдання до «Сьогодні» |
| КоГр | Кольорові групи у «Сьогодні» й «Завтра» | `src/js/ui.js` — `renderTasks` (відображення), `src/js/app.js` — `changeTodayLayout` (застосування змін до груп) | `tests/e2e-today-groups-ui.js` — створення та згортання групи у «Сьогодні», `tests/e2e-day-plans.js` — створення групи у «Завтра» та її збереження |
| ПаВи | КП, видимі дії з вибраними завданнями | `src/js/projects.js` — `projectEls.dateSelected.addEventListener` і `projectEls.listSelected.addEventListener` | `tests/e2e-projects.js` — зміна дати з панелі виділення |
| ПаВи | Список задач, видимі дії з вибраними завданнями | `src/js/app.js` — `els.dateSelected.addEventListener` і `els.listSelected.addEventListener` | `tests/e2e-list-search.js` — пошук списку через дію перенесення |
| МеДО | КП, меню за трьома крапками для вибраних завдань | `src/js/projects.js` — `projectEls.selectionMoreTrigger.addEventListener` і `closeProjectSelectionMore` | `tests/e2e-project-bulk-detach.js` — відкріплення вибраних завдань через меню |
| МеДО | Список задач, меню за трьома крапками для вибраних завдань | `src/js/app.js` — `taskSelectionMoreTrigger.addEventListener` і `closeTaskSelectionMore` | `tests/e2e-duplicate-task.js` — дублювання завдання через меню |
| Кошик | НаГ → «Кошик» | `src/js/app.js` — `openTrash`, підтвердження й дії, `src/js/model.js` — `planTrashRestore` і `trashExpiresAt`, `src/js/db.js` — `moveToTrash` і `trashDb` | [Модель](../tests/model-trash.test.js) · [Браузерний сценарій](../tests/e2e-trash.js) |

Пріоритет активних списків застосовується до результатів завдань у спільному пошуку. [Ранжування](../src/js/search.js) · [Сценарій трьох режимів](../tests/e2e-search-list-priority.js).

Пошук зі «Скоро» відкриває той самий діалог через `showGlobalSearch` у `src/js/search-dialog.js` у режимі `upcoming`. Застосування вибраної дати покриває `tests/e2e-upcoming-search.js`.

## Agent handoffs

Use the [DimsTasks agent log](https://docs.google.com/document/d/1sN5kuQKRuEUP7LLrSEseK_q6hS9HL-PuLHZ79fl2mwQ/edit) for cross-agent handoffs. Read the current status and latest messages before work. After work, update the status and prepend a dated note with the branch or commit, what was verified, and what is pending. The repo is authoritative. The log is public and informational. Keep private data out and get authorization in chat.
