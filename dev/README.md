# Dev — Task Management

## Structure

```
dev/
├── active/          # Текущие задачи (plan.md, context.md, tasks.md)
├── completed/       # Завершённые задачи
└── archive/         # Архивированные задачи
```

## Convention

Каждая задача > 30 мин получает папку с тремя файлами:
- `plan.md` — архитектура, решения, фазы
- `context.md` — контекст (API, зависимости, ограничения)
- `tasks.md` — чеклист задач по фазам

При завершении задачи перемещаем из `active/` в `completed/`.
