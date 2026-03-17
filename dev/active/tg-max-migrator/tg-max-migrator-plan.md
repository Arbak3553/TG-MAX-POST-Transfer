# TG Max Migrator — Plan

**Last Updated: 2026-03-17** (v4 — после plan review: критические исправления)

---

## Executive Summary

Telegram-бот для миграции постов из Telegram-каналов в Max-каналы.
Бизнес-модель: pay-per-post (3 руб/пост, минимум 100₽). Оплата через Robokassa.

Продукт решает проблему пустых Max-каналов при миграции бизнесов из Telegram
(в связи с потенциальным блокированием Telegram в РФ).

**MVP Scope:** Бот в Telegram, миграция истории + опционально автопостинг.

### Конкурент: MAX Постер ПРО (@MAXPosterPro_Bot)

Анализ проведён 2026-03-17. Основные выводы:
- Цена: 3 руб/пост (мы ставим так же — рыночная цена)
- Оплата через YooKassa, промокоды, выбор количества постов
- 10 бесплатных постов за подписку на их канал (growth hack)
- UX: пользователь шлёт ссылку на канал, бот парсит и анализирует
- Автопостинг: бот добавляется read-only админом в TG-канал

**Наши преимущества (запланированные):**
- Более надёжный resume/checkpoint при сбоях
- Sentry мониторинг
- Прозрачный прогресс-бар
- Preview перед оплатой (2-3 поста как будут выглядеть в Max)
- 5 бесплатных постов без подписки (лучше UX чем у конкурента)
- Статистика после миграции (текст/фото/видео/пропущено)

---

## Продуктовый флоу

```
1. /start -> приветствие + описание возможностей
2. Главное меню: "Настроить перенос" / "Настроить автопостинг"
3. [Перенос] "Отправьте ссылку на ваш Telegram-канал (https://t.me/channelname)"
4. Бот парсит ссылку -> getChat(@username) -> проверяет что является админом
   -- Если бот НЕ админ -> инструкция + кнопка "Проверить"
   -- Если канал с "Restrict saving content" -> сообщение: "Отключите защиту контента"
5. "Канал проанализирован! «Бизнес Daily» -- 847 постов, 3 руб/пост = 2541 руб"
6. Выбор количества постов:
   -- Все (847 шт.)
   -- Последние 100
   -- Последние 50
   -- Своё количество (ввод числа)
7. Пользователь указывает Max-канал (ссылка)
   -- Бот проверяет что Max-бот является админом в Max-канале
8. Preview: 2-3 поста как будут выглядеть в Max (бесплатно)
9. Счёт: детали + цена. Кнопки: "Оплатить" / "Промокод" / "Изменить выбор" / "Назад"
10. "Оплатить" -> Robokassa payment link
11. Webhook от Robokassa -> подтверждение -> запуск миграции
12. Прогресс: "Мигрировано 120/847 постов..."
13. Завершение: "Готово! 847 постов перенесены. Текст: 600, Фото: 200, Видео: 40, Пропущено: 7"
14. Предложение: "Включить автопостинг новых постов?"
```

### UX привязки Max-канала

Бот **не может** создавать каналы в Max (API не поддерживает). Флоу:

1. Пользователь создаёт Max-канал вручную в приложении Max
2. Добавляет Max-бота админом в этот канал (с правом `write`)
3. В TG-боте выбирает "Указать Max-канал" -> вводит ссылку/ID
4. Бот проверяет доступ: `GET /chats/{chatId}/members/me`
5. Если ok — сохраняет привязку, если нет — инструкция по добавлению

---

## Архитектура

```
tg-max-migrator/
├── src/
│   ├── index.ts                 # Entry point
│   ├── config.ts                # Env vars, constants
│   ├── bot/
│   │   ├── bot.ts               # Telegram bot (grammY)
│   │   ├── commands/
│   │   │   ├── start.ts         # /start — приветствие
│   │   │   ├── channels.ts      # Список каналов
│   │   │   ├── migrate.ts       # Запуск миграции
│   │   │   ├── status.ts        # Статус миграции
│   │   │   └── balance.ts       # Баланс (для автопостинга)
│   │   └── callbacks/
│   │       ├── select-channel.ts
│   │       ├── link-max-channel.ts
│   │       ├── confirm-migrate.ts
│   │       └── toggle-autopost.ts
│   ├── telegram/
│   │   ├── channel-reader.ts    # forwardMessage + извлечение контента
│   │   └── media-downloader.ts  # Bot API getFile -> download (лимит 20MB!)
│   ├── max/
│   │   ├── client.ts            # Max HTTP client (raw fetch over API)
│   │   └── channel-poster.ts    # Постинг в Max-канал
│   ├── migration/
│   │   ├── migrator.ts          # Orchestrator миграции
│   │   ├── queue.ts             # Очередь миграций (max 2 concurrent)
│   │   ├── media-handler.ts     # TG download -> Max upload
│   │   ├── format-converter.ts  # TG entities -> Max markdown/HTML
│   │   └── checkpoint.ts        # Resume logic
│   ├── payment/
│   │   ├── robokassa.ts         # Robokassa интеграция (ОТДЕЛЬНЫЙ merchant!)
│   │   ├── promo.ts             # Промокоды
│   │   └── webhook.ts           # Express route для webhook
│   ├── autopost/
│   │   └── listener.ts          # Слушает новые посты в TG -> постит в Max
│   ├── db/
│   │   ├── client.ts            # PostgreSQL client
│   │   ├── schema.sql           # DDL
│   │   └── queries.ts           # SQL queries
│   └── types/
│       └── index.ts             # Shared types
├── package.json
├── tsconfig.json
├── .env.example
└── Dockerfile
```

---

## Технические решения

### Чтение постов из TG-канала

**Проблема:** Telegram Bot API не позволяет читать историю канала (`getChatHistory`).

**Варианты:**

| Вариант | Плюсы | Минусы |
|---------|-------|--------|
| A. `forwardMessage` в буфер-чат (Bot API) | Возвращает полный Message (текст, медиа, entities). Нет нативных зависимостей | Итерация ID 1..N, deleted = skip. Нужен буфер-чат. Лимит 20MB на файлы |
| B. TDLib + bot token | `getChatHistory` с пагинацией, bulk-чтение, `downloadFile` без лимита 20MB | Нативная зависимость, **не подтверждено для bot token** |
| C. TDLib + user session | Гарантировано работает | Сложная авторизация (2FA, коды), anti-abuse риски |

**ВАЖНО:** `copyMessage` НЕ подходит — возвращает только `{ message_id }` без контента. Нужен `forwardMessage`.

**Решение: Phase 0 — PoC для проверки.**

1. Сначала проверить **Вариант B** (TDLib + bot token + `getChatHistory`) — 30 мин
   - Если работает -> TDLib (снимает и лимит 20MB на файлы)
2. Если нет -> **Вариант A** (`forwardMessage` через Bot API):
   - Бот-админ канала
   - Создать служебный приватный чат (буфер)
   - `forwardMessage(chat_id=buffer, from_chat_id=channel, message_id=i)` для i от 1 до last_message_id
   - Из возвращённого Message извлечь текст, entities, медиа file_id
   - Deleted messages -> error -> skip
   - Удалять пересланные из буфера после обработки
   - Скорость: ~30 msg/sec (Bot API limit)
   - **Ограничение: файлы >20MB пропускаются** (getFile лимит)

**Определение last_message_id:**
- `getChat(channelId)` не возвращает напрямую
- Стратегия: попробовать большое число (999999), при ошибке уменьшать экспоненциально
- Учесть: 30-70% ID могут быть "дырами" (удалённые + служебные сообщения)

**Protected content:**
- Каналы с "Restrict saving content" блокируют forward/copy
- Детектировать через `chat.has_protected_content`
- Сообщить пользователю: "Отключите защиту контента в настройках канала"

### Постинг в Max-канал

**Max Bot API:**
- Base URL: `https://platform-api.max.ru`
- Auth: `Authorization: <token>` header
- `POST /messages?chat_id={chatId}` — отправка сообщений
- `POST /uploads?type={image|video|audio|file}` — загрузка медиа
- Rate limit: **30 RPS** (ставим лимит 20 RPS с запасом)

**SDK:** Thin custom HTTP client поверх raw `fetch`. Причины:
- `@maxhub/max-bot-api` имеет баг с upload token при Buffer uploads
- `@dementevdev/maxbot-ts` — не подтверждено наличие на npm
- API простой (5-6 endpoints), кастомный клиент = 100-150 строк

**Медиа upload (3-step):**
1. `POST /uploads?type=image` -> получить upload `url`
2. PUT binary на полученный URL (multipart, max 2GB)
3. Получить token -> прикрепить к сообщению в `attachments`
4. **Audio/video:** retry attachment до завершения processing на стороне Max

### Ценообразование

- **3 руб за пост** (рыночная цена — конкурент ставит столько же)
- **Минимальный платёж: 100 руб** (каналы <34 постов -> всё равно 100 руб)
- **5 бесплатных постов** для первой миграции (preview + trial)
- Примеры: 50 постов = 150 руб, 100 постов = 300 руб, 500 = 1500 руб, 1000 = 3000 руб

### Промокоды

- Таблица `migrator.promo_codes` (code, discount_percent, max_uses, used_count, expires_at)
- Применяется к сумме заказа перед оплатой
- UX: кнопка "Ввести промокод" на экране счёта

### Оплата

- **Robokassa — ОТДЕЛЬНЫЙ merchant account** (не тот же что admin-ai, иначе конфликт InvId)
- **Минимальный платёж: 100 руб**
- Комиссия Robokassa: 3.9-10% в зависимости от способа оплаты
- `InvId` = `payments.id` в базе
- Success URL -> deep link обратно в бота (`t.me/TgMaxMigratorBot?start=paid_{paymentId}`)
- Webhook -> проверка SignatureValue -> обновление статуса -> запуск миграции
- `/check-payment` command — ручная проверка если webhook задержался
- Обработка race condition: webhook first vs user return first

### База данных

PostgreSQL (та же БД что у admin-ai, отдельная схема `migrator`).

**Безопасность:** Отдельный PG user `migrator_app` с правами ТОЛЬКО на `migrator` schema.

```sql
-- User setup
CREATE USER migrator_app WITH PASSWORD '...';
CREATE SCHEMA migrator;
GRANT USAGE, CREATE ON SCHEMA migrator TO migrator_app;

-- Tables
CREATE TABLE migrator.users (
  id SERIAL PRIMARY KEY,
  telegram_id BIGINT UNIQUE NOT NULL,
  username TEXT,
  first_name TEXT,
  balance_rub NUMERIC(10,2) DEFAULT 0, -- для автопостинга
  free_posts_used INT DEFAULT 0,       -- использовано бесплатных постов (лимит 5)
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE migrator.bot_channels (
  id SERIAL PRIMARY KEY,
  telegram_channel_id BIGINT UNIQUE NOT NULL,
  telegram_channel_title TEXT,
  telegram_channel_username TEXT,
  has_protected_content BOOLEAN DEFAULT false,
  added_by_user_id INT REFERENCES migrator.users(id),
  post_count INT,
  last_scanned_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE migrator.migrations (
  id SERIAL PRIMARY KEY,
  user_id INT REFERENCES migrator.users(id),
  tg_channel_id BIGINT NOT NULL,
  tg_channel_title TEXT,
  max_channel_id BIGINT NOT NULL,
  max_channel_title TEXT,
  total_posts INT NOT NULL,           -- всего постов в канале
  selected_posts INT NOT NULL,        -- сколько выбрал пользователь (все/100/50/N)
  migrated_posts INT DEFAULT 0,
  skipped_posts INT DEFAULT 0,        -- пропущенные (>20MB, ошибки)
  last_migrated_tg_message_id BIGINT, -- checkpoint для resume
  status TEXT DEFAULT 'pending',      -- pending, paid, queued, in_progress, completed, failed, stale
  price_rub NUMERIC(10,2) NOT NULL,
  promo_code TEXT,                    -- применённый промокод (NULL если без)
  discount_percent INT DEFAULT 0,
  paid_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  error TEXT,
  -- Статистика
  stats_text INT DEFAULT 0,
  stats_photo INT DEFAULT 0,
  stats_video INT DEFAULT 0,
  stats_document INT DEFAULT 0,
  stats_audio INT DEFAULT 0,
  stats_skipped_large INT DEFAULT 0,  -- пропущено из-за >20MB
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Защита от дублирования активных миграций
CREATE UNIQUE INDEX idx_unique_active_migration
  ON migrator.migrations(user_id, tg_channel_id, max_channel_id)
  WHERE status NOT IN ('completed', 'failed');

CREATE TABLE migrator.payments (
  id SERIAL PRIMARY KEY,
  user_id INT REFERENCES migrator.users(id),
  migration_id INT REFERENCES migrator.migrations(id),
  type TEXT DEFAULT 'migration', -- migration, balance_topup
  amount_rub NUMERIC(10,2) NOT NULL,
  robokassa_inv_id INT UNIQUE,   -- UNIQUE для защиты от дублей
  status TEXT DEFAULT 'pending', -- pending, completed, failed
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE migrator.autopost_subscriptions (
  id SERIAL PRIMARY KEY,
  user_id INT REFERENCES migrator.users(id),
  tg_channel_id BIGINT NOT NULL,
  max_channel_id BIGINT NOT NULL,
  active BOOLEAN DEFAULT true,
  posts_forwarded INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE migrator.promo_codes (
  id SERIAL PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  discount_percent INT NOT NULL,  -- 10, 20, 50, 100
  max_uses INT,                   -- NULL = безлимитный
  used_count INT DEFAULT 0,
  expires_at TIMESTAMPTZ,         -- NULL = бессрочный
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes
CREATE INDEX idx_migrations_user_id ON migrator.migrations(user_id);
CREATE INDEX idx_migrations_status ON migrator.migrations(status);
CREATE INDEX idx_payments_migration_id ON migrator.payments(migration_id);
CREATE INDEX idx_payments_robokassa_inv_id ON migrator.payments(robokassa_inv_id);
CREATE INDEX idx_autopost_active ON migrator.autopost_subscriptions(tg_channel_id) WHERE active = true;

-- Grant permissions
GRANT ALL ON ALL TABLES IN SCHEMA migrator TO migrator_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA migrator TO migrator_app;
```

### Очередь миграций

Несколько пользователей делят один rate limit (20 RPS к Max API).
- In-memory queue (для MVP), max **2 concurrent** миграции
- Статус `queued` пока миграция ожидает в очереди
- Уведомление: "Ваша миграция в очереди. Позиция: N"

### Migration Resume (идемпотентность)

- `last_migrated_tg_message_id` в `migrations` — checkpoint
- При сбое: `status = 'failed'`, сохраняем checkpoint
- Пользователь нажимает "Продолжить" -> миграция стартует с checkpoint
- **Stale detection:** Периодическая проверка: если `status = 'in_progress'` более 30 мин — пометить `stale`, уведомить пользователя

### Media Groups (альбомы)

TG возвращает media group как отдельные messages с общим `media_album_id`.
Max поддерживает multiple attachments в одном message.

Стратегия: буферизовать messages с одинаковым `media_album_id`, объединить в один Max-пост.

### Лимит 20MB на скачивание файлов (Bot API)

**Проблема:** `getFile` через Bot API ограничен 20MB. Видео часто больше.

**Решение по подходу:**
- **TDLib (Вариант B):** `downloadFile` без лимита — проблема снимается
- **Bot API (Вариант A):** Skip >20MB с сообщением: "N файлов пропущено (размер >20 МБ)"
- **Будущее:** Local Bot API Server снимает лимит (до 2GB)

### Конвертация TG entities -> Max format

- TG entities используют offset/length в **UTF-16 code units** (не символах!)
- Использовать `@grammyjs/entity` для корректного парсинга
- Max принимает Markdown или HTML через `format` property
- Вложенные entities (bold внутри italic) требуют корректной обработки

### Автопостинг — модель оплаты

**Prepaid баланс:**
- Минимальное пополнение: 100 руб (~33 поста)
- Списание: 3 руб за каждый автопост
- При балансе <10 руб: уведомление "Пополните баланс"
- При балансе 0 руб: автопостинг приостановлен, уведомление
- `/balance` — проверить баланс
- `/topup` — пополнить через Robokassa

---

## Rate Limiting и Throttling

| Ограничение | Значение | Наш лимит |
|-------------|----------|-----------|
| Max API | 30 RPS | 20 RPS |
| TG Bot API (forwardMessage) | ~30 msg/sec | 20 msg/sec |
| Media download (TG) | Параллельно | 3 concurrent |
| Media upload (Max) | 30 RPS shared | Включено в 20 RPS |
| Concurrent migrations | - | Max 2 одновременных |

Миграция 1000 постов при 20 RPS ~ 50 секунд (текст).
С медиа (скачать + загрузить) ~ 5-10 минут.

---

## Implementation Phases

### Phase -1: Юридическая подготовка (до начала разработки)
- Регистрация отдельного Robokassa merchant account (или проверка что текущий подходит)
- Верификация юрлица в MAX для публикации бота (если требуется)
- Подготовка: пользовательское соглашение, политика конфиденциальности

### Phase 0: PoC — проверка чтения истории (S)
- PoC: TDLib + bot token + `getChatHistory` на тестовом канале
- PoC: `forwardMessage` в буфер-чат + извлечение контента (fallback)
- Тест скачивания файла >20MB через Bot API (подтвердить лимит)
- Тест protected content (канал с "Restrict saving content")
- Результат: выбранный подход зафиксирован

### Phase 1: Скелет проекта + БД (S)
- Инициализация репо, TypeScript, eslint, структура
- Конфигурация (env vars)
- **PostgreSQL schema + client + queries** (с индексами и constraints)
- `npm run build` проходит

### Phase 2: Telegram Bot (M)
- grammY bot с /start, inline keyboards
- UX ввода канала: пользователь шлёт ссылку `t.me/channelname` -> бот парсит и проверяет
- Детекция protected content (`has_protected_content`)
- Определение каналов: `my_chat_member` updates при добавлении в канал + парсинг ссылок
- Хранение каналов в `bot_channels`
- Подсчёт постов + анализ канала
- **Выбор количества постов:** Все / Последние 100 / Последние 50 / Своё количество
- UX привязки Max-канала (ввод ссылки -> проверка доступа)
- Экран счёта с кнопками: Оплатить / Промокод / Изменить выбор / Назад

### Phase 3: Max Client (M)
- Custom HTTP client (raw fetch over `platform-api.max.ru`)
- Постинг текста + медиа в Max-канал
- Rate limiter (20 RPS, p-limit + token bucket)
- Retry с exponential backoff (429 -> wait -> retry)

### Phase 4: Migration Engine (L)
- Чтение постов из TG (выбранный в Phase 0 подход)
- **forwardMessage в буфер-чат** (если Bot API) или getChatHistory (если TDLib)
- Конвертация форматов (TG entities -> Max markdown, `@grammyjs/entity`)
- Media handler (TG download -> Max upload с retry для processing delay)
- **Skip >20MB файлов** с уведомлением (если Bot API)
- Checkpoint/resume механизм
- Media groups буферизация
- Прогресс-бар через edit_message
- **Очередь миграций** (max 2 concurrent)
- **Статистика** (текст/фото/видео/документы/пропущено)
- Stale migration detection (30 мин watchdog)

### Phase 5: Оплата + Промокоды (M)
- Robokassa интеграция (**отдельный merchant**, минимум 100 руб)
- `InvId` = `payments.id` (не `migrations.id`)
- Express webhook endpoint
- Генерация payment links
- **Промокоды:** ввод кода -> проверка валидности -> применение скидки к сумме
- `/check-payment` command
- Deep link после оплаты -> запуск миграции
- Обработка race condition: webhook vs user return

### Phase 6: Автопостинг (M)
- Listener на новые посты в TG-канале
- Prepaid баланс: пополнение, списание, уведомления
- `/autopost`, `/balance`, `/topup` commands
- Приостановка при нулевом балансе

### Phase 7: Deploy и Launch (S)
- Systemd service: `migrator.service`
- Отдельный PG user `migrator_app`
- Sentry project
- TDLib native binary в Docker (если выбран TDLib)
- Тестирование полного цикла
- Запуск в продакшен

---

## Риски

| Риск | Вероятность | Mitigation |
|------|-------------|------------|
| TDLib + bot token не читает историю | Низкая | Phase 0 PoC. Fallback: `forwardMessage` через Bot API |
| Файлы >20MB через Bot API | Высокая | Skip + уведомление. Будущее: Local Bot API Server |
| Protected content в TG-каналах | Высокая | Детекция + сообщение пользователю отключить |
| Max API upload bug (processing delay) | Высокая | Retry с backoff до 60s перед attach |
| Max API rate limit при массовой миграции | Средняя | 20 RPS лимит + очередь миграций (max 2 concurrent) |
| Robokassa InvId конфликт с admin-ai | Высокая | **Отдельный merchant account** |
| Конкурентные миграции перегрузка | Средняя | Очередь с max 2 concurrent + статус `queued` |
| Большие каналы (50K+ постов), 30-70% дыр | Средняя | Checkpoint/resume + stale detection + прогресс |
| Перегрузка сервера (медиа через RAM) | Средняя | Streaming, лимит конкурентных миграций |
| Верификация юрлица в MAX отклонена | Средняя | Подготовить документы заранее |
| Миграция прерывается на середине | Средняя | `last_migrated_tg_message_id` checkpoint, resume |

---

## Success Metrics

- Phase 0 PoC за 1 день
- MVP (Phases 1-5) за 3-4 недели (реалистичная оценка)
- Первая оплаченная миграция
- <5% failed migrations
- Resume работает без дублирования постов
