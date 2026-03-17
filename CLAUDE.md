# CLAUDE.md

TG-MAX-POST-Transfer — Telegram-бот для миграции постов из Telegram-каналов в Max-каналы.
Пользователи отправляют ссылку на TG-канал, выбирают количество постов, оплачивают через Robokassa,
и бот переносит посты (текст, фото, видео, документы) в указанный Max-канал.

**Цель:** коммерческий продукт для бизнесов, мигрирующих из Telegram в Max.

**Бизнес-модель:** pay-per-post (3 руб/пост, мин. 100 руб). 5 бесплатных постов для первой миграции.
**Stack:** Node.js + TypeScript, grammY (TG bot), Custom HTTP client (Max API), PostgreSQL, Express, Robokassa.

---

## Golden Rules

| Rule | How |
|------|-----|
| **Phase by Phase** | Implement -> Test -> Next Phase. Не делай всё сразу |
| **Check Context** | Читай `dev/active/` перед началом работы |
| **Verify Always** | `npm run build` после каждого изменения |
| **Test Coverage** | Новый код = новый тест |
| **Separate Concerns** | Этот проект НЕ часть admin-ai. Отдельный repo, merchant, PG user |

---

## Prohibited Practices

| Нельзя | Правильно |
|--------|-----------|
| `as any` / `as unknown` | Исправить типы в `src/types/` |
| `// @ts-ignore` | Понять и исправить ошибку |
| Stub методы `async () => []` | Реализовать полностью |
| Catch без обработки | `logger.error({ err }, ...)` + Sentry |
| Hardcoded values | `src/config.ts` или env vars |
| Emojis в коде/UI | Никогда |
| `copyMessage` для чтения | **`forwardMessage`** — copyMessage не возвращает контент |
| Общий Robokassa merchant | **Отдельный** merchant account (конфликт InvId с admin-ai!) |
| Прямые SDK для Max | Custom HTTP client (SDK ненадёжны) |

**Если не знаешь как решить — спроси, не делай костыли.**

---

## Architecture

```
src/
├── index.ts                 # Entry point (bot + express)
├── config.ts                # All env vars and constants
├── logger.ts                # Pino logger
├── bot/
│   ├── bot.ts               # grammY bot instance
│   ├── commands/
│   │   ├── start.ts         # /start — приветствие + меню
│   │   ├── channels.ts      # Список каналов
│   │   ├── migrate.ts       # Запуск миграции
│   │   ├── status.ts        # Статус миграции
│   │   └── balance.ts       # Баланс (для автопостинга)
│   └── callbacks/
│       ├── select-channel.ts
│       ├── link-max-channel.ts
│       ├── confirm-migrate.ts
│       └── toggle-autopost.ts
├── telegram/
│   ├── channel-reader.ts    # forwardMessage + извлечение контента
│   └── media-downloader.ts  # Bot API getFile -> download (лимит 20MB!)
├── max/
│   ├── client.ts            # Custom HTTP client (raw fetch)
│   └── channel-poster.ts    # Постинг в Max-канал
├── migration/
│   ├── migrator.ts          # Orchestrator миграции
│   ├── queue.ts             # In-memory queue (max 2 concurrent)
│   ├── media-handler.ts     # TG download -> Max upload
│   ├── format-converter.ts  # TG entities -> Max markdown
│   └── checkpoint.ts        # Resume logic
├── payment/
│   ├── robokassa.ts         # URL generation + signature
│   ├── promo.ts             # Промокоды
│   └── webhook.ts           # Express route для Robokassa
├── autopost/
│   └── listener.ts          # Новые посты TG -> Max
├── db/
│   ├── client.ts            # PostgreSQL pool
│   ├── schema.sql           # DDL (schema migrator)
│   └── queries.ts           # SQL queries
└── types/
    └── index.ts             # Shared TypeScript types
```

### Key Patterns

- **Custom Max client** — SDK ненадёжны (`@maxhub/max-bot-api` баг с upload token). Пишем поверх `fetch`, ~100-150 строк.
- **forwardMessage (НЕ copyMessage)** — `copyMessage` возвращает только `{ message_id }`. `forwardMessage` возвращает полный Message с контентом.
- **Checkpoint/resume** — `last_migrated_tg_message_id` в БД. При сбое продолжаем с последней точки.
- **Migration queue** — max 2 concurrent, статус `queued`, позиция в очереди.
- **Separate schema** — `migrator.*` в PostgreSQL, отдельный PG user `migrator_app`.
- **Rate limiting** — 20 RPS к Max API (запас от лимита 30), 20 msg/sec к TG Bot API.
- **Media groups** — буферизация по `media_album_id`, объединение в один Max-пост.

---

## Git Workflow

```bash
# Новая задача
git checkout main && git pull
git checkout -b feature/task-name   # или fix/, refactor/, docs/

# Работа
git add -A && git commit -m "feat: description"  # Conventional Commits

# Push
git push origin feature/task-name
```

**Commit format:** `type: description` — feat|fix|docs|refactor|test|chore
**Правила:** коммит после каждого значимого изменения. Нет force push в main.

### Deploy

```bash
ssh -p 47822 -i ~/.ssh/id_ed25519_arsen_2026 arsen@72.56.99.107 \
  "cd /opt/tg-max-transfer && sudo git pull && sudo npm install && \
   sudo npm run build && sudo systemctl restart migrator"
```

---

## Environment

| Item | Value |
|------|-------|
| Server | `ssh -p 47822 -i ~/.ssh/id_ed25519_arsen_2026 arsen@72.56.99.107` |
| Server path | `/opt/tg-max-transfer` |
| Production port | 3020 |
| DB schema | `migrator` (PostgreSQL, same server as admin-ai) |
| DB user | `migrator_app` (rights only on `migrator` schema) |

---

## Max Bot API

| Method | Endpoint | Purpose |
|--------|----------|---------|
| POST | /messages?chat_id={id} | Отправить сообщение |
| POST | /uploads?type={type} | URL для загрузки медиа |
| GET | /chats/{chatId}/members/me | Проверить права бота |
| GET | /chats/{chatId} | Инфо о канале |

- **Base URL:** `https://platform-api.max.ru`
- **Auth:** `Authorization: <token>` header (НЕ query params!)
- **Rate limit:** 30 RPS (наш лимит 20 RPS)
- **Text limit:** 4000 chars
- **Upload:** POST -> get URL -> upload binary -> get token -> attach to message

---

## Pricing

| Параметр | Значение |
|----------|----------|
| Цена за пост | 3 руб |
| Минимальный платёж | 100 руб |
| Бесплатные посты | 5 (первая миграция) |
| Автопостинг | 3 руб/пост, prepaid баланс |
| Промокоды | % скидка от суммы |

---

## Implementation Phases

| Phase | Description | Size |
|-------|-------------|------|
| -1 | Юридическая подготовка (Robokassa merchant, верификация Max) | - |
| 0 | PoC: TDLib vs forwardMessage | S |
| 1 | Скелет проекта + БД | S |
| 2 | Telegram Bot (grammY, UX) | M |
| 3 | Max Client (custom HTTP) | M |
| 4 | Migration Engine | L |
| 5 | Оплата + Промокоды | M |
| 6 | Автопостинг | M |
| 7 | Deploy и Launch | S |

**Detail:** `dev/active/tg-max-migrator/` (plan.md, context.md, tasks.md)

---

## Competitors

| Аспект | MAX Постер ПРО | Мы |
|--------|----------------|-----|
| Цена | 3 руб/пост | 3 руб/пост |
| Бесплатно | 10 за подписку | 5 без подписки |
| Preview | Нет | 2-3 поста |
| Resume | Нет | Checkpoint |
| Статистика | Нет | Отчёт |

---

## Quick Commands

| Command | Purpose |
|---------|---------|
| `npm run dev` | Development (tsx watch) |
| `npm run build` | TypeScript compile |
| `npm run lint` | ESLint |
| `npm test` | Vitest |
| `npm start` | Production |

---

## Key Limitations

| Ограничение | Решение |
|-------------|---------|
| Bot API getFile: 20MB лимит | Skip + уведомление (или TDLib) |
| Max каналы: нельзя создать через API | Пользователь создаёт вручную |
| Protected content в TG | Детекция + сообщение отключить |
| Robokassa мин. 100 руб | Устанавливаем минимум 100 руб |

---

## Language Rules

- Планы и документы — **русский**
- Названия файлов — английский
- Коммиты — английский (conventional commits)
- Код и комментарии — английский
