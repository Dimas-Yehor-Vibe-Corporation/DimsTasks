# DimsTasks

Персональний local-first таск-менеджер: швидкий, офлайн-доступний і без акаунтів.

## Локальний запуск

```bash
python scripts/build.py
python -m http.server 8000 --directory dist
```

У власному терміналі запустіть наведені команди й відкрийте `http://localhost:8000`. У Codex для браузерних сценаріїв відкривають `dist/index.html` через `file://` за правилами [AGENTS.md](AGENTS.md).

Дані зберігаються в IndexedDB поточного браузера. У НаГ → «Резервна копія» доступні експорт та імпорт JSON. [Імпорт і експорт даних](docs/import-export.md).

Архітектура та правила розширення схеми описані в [`docs/data-model.md`](docs/data-model.md).


