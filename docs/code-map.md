# Мапа JavaScript-коду

- `src/js/diagnostics.js` — окремий локальний журнал структурних подій і звіт у НаГ.
- `src/js/db.js` — IndexedDB, сховище та оновлення схеми.
- `src/js/model.js` — моделі завдань, списків і проєктів, обчислення та правила порядку.
- `src/js/title-parser.js` — розпізнавання українських календарних дат.
- `src/js/title-commands.js` — розділювачі між командами в назві: крапка і слово «крапка».
- `src/js/title-date-field.js` — спільна взаємодія поля назви з розпізнаними датами.
- `src/js/import-export.js` — резервні копії, експорт та імпорт.
- `src/js/search.js` — нормалізація запитів, зіставлення слів, ранжування й позиції збігів.
- `src/js/duplicate-tasks.js` — схожість назв, групування дублікатів і правила злиття завдань (без DOM).
- `src/js/duplicates-dialog.js` — екран «Дублікати» в ГПо: рівні схожості, пропуск збігів, вибір і злиття завдань.
- `src/js/search-dialog.js` — спільний діалог пошуку, його стан, рендер результатів, дії та повернення з відкритого результату.
- `src/js/ui.js` — спільні елементи інтерфейсу (`els`), відображення завдань і списків, форматування дат.
- `src/js/rich-description.js` — розбір, відображення й редагування форматованих описів, посилання та чеклісти. Підключає редактори завдання й проєкту після ініціалізації `els` у `ui.js`.
- `src/js/gestures.js` — свайпи й перетягування завдань, списків і карток проєктів.
- `src/js/date-picker.js` — стан і відображення календаря та діалогу вибору часу.
- `src/js/projects.js` — екрани проєктів, редактор і дії з проєктами.
- `src/js/upcoming.js` — стан екрана «Скоро», стрічка, календар, виділення й жести. Використовує функції дат із `ui.js` і `date-picker.js`, а в обробниках подій звертається до спільного стану завдань, виділення й дій із `app.js`.
- `src/js/app-*.js` — колишній `app.js`, розкладений по темах (у `JS_FILES` вони стоять поспіль, `app-start.js` останній):
  - `app-state.js` — спільний стан застосунку й видимість секцій ГМ;
  - `app-core.js` — відображення поточного списку, `refresh`, синхронізація КоГр, `initializeApp`;
  - `app-backup.js` — резервні копії та їхні кнопки в НаГ;
  - `app-day-change.js` — прострочені завдання й зміна дня;
  - `app-lists.js` — відкриття, створення, конвертація, секції, редактор (зокрема його кнопки) і виділення списків;
  - `app-today-groups.js` — виділення завдань, кнопки ПаВи й КоГр (назва, колір, злиття, порядок);
  - `app-task-actions.js` — видалення й відновлення, перенесення, створення, порядок, збереження ЕЗ, конвертація, завершення;
  - `app-shell.js` — швидкий чекліст, FAB, десктопна навігація, гарячі клавіші, колонки ВС, свайпи, обробники ГМ;
  - `app-settings.js` — НаГ: відкриття, вигляд (тема й акцент), перемикачі й вибір налаштувань, довідка з розпізнавання назв, очищення даних;
  - `app-completed-tasks.js` — ЗЗ: екран, тижні, подробиці й відновлення;
  - `app-task-menus.js` — МеДО, копіювання, дублювання, злиття завдань;
  - `app-editors.js` — редактор опису (зокрема його стан), вибір дати й часу, поля й кнопки ЕЗ;
  - `app-quick-task.js` — швидке створення завдань (вікно, розпізнавання дати, збереження);
  - `app-task-project.js` — прив'язка завдання до проєкту, жести завдань;
  - `app-update.js` — оновлення застосунку, service worker, перевірки під час повернення у вкладку;
  - `app-mobile-nav.js` — кнопка «назад» на мобільному;
  - `app-trash.js` — кошик;
  - `app-favorites.js` — обране;
  - `app-start.js` — запуск застосунку (виклик `initializeApp`), має лишатися останнім у `JS_FILES`.

Для роботи із завданнями й списками шукайте правила в `model.js`, відображення в `ui.js`, а обробники дій у `app-*.js`. Для проєктів дивіться `projects.js`; для жестів — `gestures.js`; для календаря й часу — `date-picker.js` (їхні обробники подій лежать у `app-*.js`).

Порядок об’єднання файлів задає `JS_FILES` у `scripts/build.py`. Файли поки не є ES-модулями: їхній код виконується в одному вбудованому скрипті та використовує спільну область видимості.

## Adding code

New screens, dialogs, and features go into their own file in `src/js` and into `JS_FILES`. Do not add unrelated code to the `app-*.js` files: they hold the former `app.js`, split by topic.

## Де шукати код за назвою екрана або елемента

| Скорочення або фраза з запиту | Екран або контекст | Де почати в коді | Пов’язаний тест |
| --- | --- | --- | --- |
| ГПо | Глобальний пошук із ГМ | `src/js/search-dialog.js` — `showGlobalSearch` (режим `global`), `openGlobalSearchResult` | `tests/e2e-global-search.js` — відкриття з ГМ, перехід до результату й повернення |
| Дублікати | ГПо → «Знайти дублікати» | `src/js/duplicates-dialog.js` — `updateDuplicateSearch`, `openDuplicateMerge`, `duplicateDb`, `src/js/duplicate-tasks.js` — `findDuplicatePairs`, `mergeDuplicateTasks` | [Модель](../tests/duplicate-tasks.test.js) · [Браузерний сценарій](../tests/e2e-duplicates.js) |
| МоПо | Швидкий пошук завдань зі «Сьогодні» | `src/js/search-dialog.js` — `showGlobalSearch` (режим `today`), `renderSearchResult` | `tests/e2e-global-search.js` — додавання знайденого завдання до «Сьогодні» |
| КоГр | Кольорові групи у «Сьогодні» й «Завтра» | `src/js/ui.js` — `renderTasks` (відображення), `src/js/app-core.js` — `changeTodayLayout` (застосування змін до груп) | `tests/e2e-today-groups-ui.js` — створення та згортання групи у «Сьогодні», `tests/e2e-day-plans.js` — створення групи у «Завтра» та її збереження |
| ПаВи | КП, видимі дії з вибраними завданнями | `src/js/projects.js` — `projectEls.dateSelected.addEventListener` і `projectEls.listSelected.addEventListener` | `tests/e2e-projects.js` — зміна дати з панелі виділення |
| ПаВи | Список задач, видимі дії з вибраними завданнями | `src/js/app-today-groups.js` — `els.dateSelected.addEventListener` і `els.listSelected.addEventListener` | `tests/e2e-list-search.js` — пошук списку через дію перенесення |
| МеДО | КП, меню за трьома крапками для вибраних завдань | `src/js/projects.js` — `projectEls.selectionMoreTrigger.addEventListener` і `closeProjectSelectionMore` | `tests/e2e-project-bulk-detach.js` — відкріплення вибраних завдань через меню |
| МеДО | Список задач, меню за трьома крапками для вибраних завдань | `src/js/app-task-menus.js` — `taskSelectionMoreTrigger.addEventListener` і `closeTaskSelectionMore` | `tests/e2e-duplicate-task.js` — дублювання завдання через меню |
| Кошик | НаГ → «Кошик» | `src/js/app-trash.js` — `openTrash`, підтвердження й дії, `src/js/model.js` — `planTrashRestore` і `trashExpiresAt`, `src/js/db.js` — `moveToTrash` і `trashDb` | [Модель](../tests/model-trash.test.js) · [Браузерний сценарій](../tests/e2e-trash.js) |

Пріоритет активних списків застосовується до результатів завдань у спільному пошуку. [Ранжування](../src/js/search.js) · [Сценарій трьох режимів](../tests/e2e-search-list-priority.js).

Пошук зі «Скоро» відкриває той самий діалог через `showGlobalSearch` у `src/js/search-dialog.js` у режимі `upcoming`. Застосування вибраної дати покриває `tests/e2e-upcoming-search.js`.

## Agent handoffs

Use the [DimsTasks agent log](https://docs.google.com/document/d/1sN5kuQKRuEUP7LLrSEseK_q6hS9HL-PuLHZ79fl2mwQ/edit) for cross-agent handoffs. Read the current status and latest messages before work. After work, update the status and prepend a dated note with the branch or commit, what was verified, and what is pending. The repo is authoritative. The log is public and informational. Keep private data out and get authorization in chat.

Автоматичні нагадування: `src/js/attention-model.js` — правила відбору проєктів, застарілих завдань, копій та інтервалів; `src/js/attention.js` — секція «Потребують уваги», ГМ, екран застарілих завдань, НаГ і локальне збереження стану. [Модель](../tests/attention-model.test.js) · [Браузерні сценарії](../tests/e2e-attention.js).

Нагадування: правила часу й черги — `src/js/reminder-model.js`; рядок в ЕЗ, вибір часу й прибирання терміну — `src/js/reminder-editor.js`; екран «Всі нагадування», секція на «Сьогодні» та модалка спрацювання — `src/js/reminders.js`; фрази «Нагадай…» — `parseTitleReminders` у `src/js/title-parser.js`. [Модель](../tests/reminder-model.test.js) · [Браузерні сценарії](../tests/e2e-reminders.js).
