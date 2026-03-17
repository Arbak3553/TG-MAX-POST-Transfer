# TG Max Migrator — Tasks

**Last Updated: 2026-03-17** (v4 -- после plan review: критические исправления)

---

## Phase -1: Юридическая подготовка [S]

- [ ] Проверить требования верификации юрлица в MAX для публикации бота
- [ ] Зарегистрировать отдельный Robokassa merchant account (или подтвердить что текущий подходит с offset InvId)
- [ ] Подготовить пользовательское соглашение и политику конфиденциальности (если требует MAX)

## Phase 0: PoC -- проверка чтения истории [S]

- [ ] Создать тестовый TG-канал с 10-20 постами (текст + фото + видео >20MB + альбом)
- [ ] Добавить бота админом в канал
- [ ] PoC скрипт: TDLib + bot token -> `getChatHistory` на тестовом канале
- [ ] Если TDLib работает -> тест `downloadFile` для файла >20MB
- [ ] Если TDLib не работает -> PoC: `forwardMessage` в буфер-чат + извлечение контента из Message
  - [ ] Подтвердить что `forwardMessage` возвращает полный Message (text, entities, photo, etc.)
  - [ ] Подтвердить лимит 20MB на `getFile` (попробовать скачать файл >20MB)
- [ ] Тест protected content: канал с "Restrict saving content" -> что возвращает API?
- [ ] Тест определения last_message_id (стратегия: 999999 -> уменьшать экспоненциально)
- [ ] **Результат:** зафиксировать выбранный подход в context.md

## Phase 1: Скелет проекта + БД [S]

- [ ] Создать директорию `/Users/arbakvoskanyan/Documents/GitHub/tg-max-migrator`
- [ ] `npm init`, `package.json` с scripts (dev, build, start)
- [ ] `tsconfig.json` (strict mode, ESM)
- [ ] Структура директорий (`src/bot`, `src/telegram`, `src/max`, `src/migration`, `src/payment`, `src/db`)
- [ ] `src/config.ts` -- env vars (BOT_TOKEN, MAX_BOT_TOKEN, DB_URL, ROBOKASSA_*, SENTRY_DSN)
- [ ] `.env.example`
- [ ] `src/index.ts` -- entry point (запуск бота + express)
- [ ] Установка зависимостей (grammy, @grammyjs/entity, express, pg, pino, @sentry/node, p-limit, p-retry)
  - TDLib deps (tdl, tdlib-addon) -- только если Phase 0 подтвердил
- [ ] `src/db/schema.sql` -- DDL (users, bot_channels, migrations, payments, autopost_subscriptions, promo_codes + индексы + constraints)
- [ ] `src/db/client.ts` -- pg pool (user: `migrator_app`, schema: `migrator`)
- [ ] `src/db/queries.ts` -- базовые CRUD
- [ ] Создать PG user `migrator_app` с правами только на `migrator` schema
- [ ] `npm run build` проходит

## Phase 2: Telegram Bot [M]

- [ ] `src/bot/bot.ts` -- grammY bot instance
- [ ] `/start` command -- приветствие + описание возможностей
- [ ] Главное меню: "Настроить перенос" / "Настроить автопостинг"
- [ ] Обработка `my_chat_member` updates -- бот узнаёт когда его добавили в канал
- [ ] Сохранение каналов в `migrator.bot_channels`
- [ ] **UX ввода TG-канала через ссылку:**
  - [ ] Пользователь отправляет ссылку `https://t.me/channelname`
  - [ ] Бот парсит ссылку -> извлекает username -> `getChat(@username)`
  - [ ] Если приватный канал / ошибка -> "Добавьте @BotName админом и нажмите Проверить"
  - [ ] Проверка `has_protected_content` -> сообщение: "Отключите защиту контента в настройках канала"
  - [ ] Если бот НЕ админ -> инструкция + кнопка "Проверить" -> `getChatMember(chatId, botId)`
  - [ ] Если бот админ -> анализ канала, подсчёт постов
- [ ] **Выбор количества постов:**
  - [ ] Inline keyboard: "Все (N шт.)" / "Последние 100" / "Последние 50" / "Своё количество"
  - [ ] "Своё количество" -> пользователь вводит число -> валидация (1..totalPosts)
  - [ ] Кнопка "Назад" для возврата к выбору
- [ ] UX привязки Max-канала:
  - [ ] Inline button "Указать Max-канал"
  - [ ] Пользователь вводит ссылку/ID Max-канала
  - [ ] Проверка доступа: `GET /chats/{chatId}/members/me` на Max API
  - [ ] Если нет доступа -> инструкция "Добавьте @BotName админом в Max-канал" + кнопка "Проверить"
- [ ] Расчёт цены: `max(selectedPosts * 3, 100)` руб (минус 5 бесплатных для первой миграции)
- [ ] **Экран счёта:**
  - [ ] Детали: канал, кол-во постов, цена за пост, бесплатные посты, итого
  - [ ] Inline keyboard: "Перейти к оплате" / "Ввести промокод" / "Изменить выбор" / "Назад"

## Phase 3: Max Client [M]

- [ ] `src/max/client.ts` -- custom HTTP client поверх `fetch`
  - [ ] Auth: `Authorization: <token>` header
  - [ ] Base URL: `https://platform-api.max.ru`
- [ ] Метод: `sendMessage(chatId, text, format?, attachments?)` с rate limiting
- [ ] Метод: `getUploadUrl(type)` -> url
- [ ] Метод: `uploadMedia(url, buffer, filename)` -> token
- [ ] Метод: `checkBotAccess(chatId)` -> boolean (GET /chats/{chatId}/members/me)
- [ ] Метод: `getChatInfo(chatId)` -> title, type
- [ ] Rate limiter: 20 RPS (p-limit + token bucket)
- [ ] Retry logic с exponential backoff (429 -> wait с `retryAfter` -> retry)
- [ ] Retry для media processing delay (attach -> error -> wait -> retry до 60s)
- [ ] Тест: отправка текста + фото в тестовый Max-канал

## Phase 4: Migration Engine [L]

### Чтение постов
- [ ] `src/telegram/channel-reader.ts`
  - [ ] **Если TDLib:** итератор `getChatHistory` с пагинацией (newest-first -> reverse для хронологии)
  - [ ] **Если Bot API:** `forwardMessage` в буфер-чат, извлечение контента из возвращённого Message
  - [ ] Определение last valid message_id (999999 -> экспоненциальное уменьшение)
  - [ ] Учёт "дыр" в message_id (30-70% могут быть удалёнными/служебными)
  - [ ] Удаление пересланных из буфер-чата после обработки (если Bot API)

### Конвертация
- [ ] `src/migration/format-converter.ts` -- TG entities -> Max markdown
  - [ ] Использовать `@grammyjs/entity` для корректного парсинга (UTF-16 offsets!)
  - [ ] Bold, italic, code, pre, links, mentions, hashtags
  - [ ] Вложенные entities (bold внутри italic)
  - [ ] Max text limit: 4000 chars -> split если длиннее
  - [ ] Тесты на конвертацию

### Медиа
- [ ] `src/migration/media-handler.ts`
  - [ ] TG: Bot API `getFile` -> download URL -> fetch buffer
  - [ ] **Лимит 20MB:** проверка file_size перед скачиванием, skip >20MB с логом
  - [ ] Max: `getUploadUrl(type)` -> upload buffer -> get token
  - [ ] Фото (лучшее качество -- last element in `photo` array)
  - [ ] Видео (часто >20MB -- skip в Bot API, ok в TDLib)
  - [ ] Документы
  - [ ] Аудио/голосовые
  - [ ] Retry для Max processing delay (audio/video)
  - [ ] Concurrency: p-limit(3) для параллельных скачиваний

### Media Groups (альбомы)
- [ ] Буферизация messages с одинаковым `media_album_id`
- [ ] Объединение в один Max-пост с multiple attachments

### Очередь миграций
- [ ] `src/migration/queue.ts` -- in-memory queue
  - [ ] Max 2 concurrent миграции
  - [ ] Статус `queued` пока ожидает
  - [ ] Уведомление: "Ваша миграция в очереди. Позиция: N"

### Оркестрация
- [ ] `src/migration/migrator.ts`
  - [ ] Чтение постов в хронологическом порядке (старые -> новые)
  - [ ] Конвертация + отправка в Max
  - [ ] Прогресс: обновление сообщения в боте каждые 10%
  - [ ] Обработка ошибок: retry individual posts (3 attempts), skip on permanent failure
  - [ ] Обновление `migrated_posts`, `skipped_posts` и `last_migrated_tg_message_id` в БД
  - [ ] **Статистика:** подсчёт stats_text/photo/video/document/audio/skipped_large
  - [ ] Финальное сообщение: "Миграция завершена. Текст: N, Фото: N, Видео: N, Пропущено: N"

### Checkpoint/Resume
- [ ] `src/migration/checkpoint.ts`
  - [ ] Сохранение `last_migrated_tg_message_id` после каждого успешного поста (или batch)
  - [ ] Resume: при старте проверить checkpoint -> начать с него
  - [ ] Не создавать дублей в Max-канале при resume

### Edge cases
- [ ] Посты-опросы -> текст "Опрос: {question}" + варианты списком
- [ ] Стикеры -> skip (с логом)
- [ ] Пересланные посты -> текст с пометкой источника
- [ ] Посты только с медиа (без текста)
- [ ] Файлы >20MB -> skip + счётчик `stats_skipped_large`
- [ ] Protected content канал -> блокировать миграцию с сообщением

### Watchdog
- [ ] Stale migration detection: если `in_progress` > 30 мин -> status `stale` -> уведомить пользователя

## Phase 5: Оплата + Промокоды [M]

- [ ] `src/payment/robokassa.ts` -- генерация payment URL
  - [ ] **Отдельный merchant account** (не admin-ai!)
  - [ ] Минимальная сумма: 100 руб
  - [ ] `InvId` = `payments.id` (не `migrations.id`)
  - [ ] `SignatureValue` = MD5(`MerchantLogin:OutSum:InvId:Password1`)
- [ ] `src/payment/webhook.ts` -- Express POST `/webhook/robokassa`
  - [ ] Проверка `SignatureValue` = MD5(`OutSum:InvId:Password2`)
  - [ ] Обновление payment status -> migration status `paid`
  - [ ] Запуск миграции (async, через очередь)
  - [ ] Обработка race condition: webhook first vs user return first
- [ ] **Промокоды:**
  - [ ] `src/payment/promo.ts` -- валидация и применение промокодов
  - [ ] Проверка: код существует, не просрочен, не исчерпан лимит
  - [ ] Применение: пересчёт суммы с учётом скидки
  - [ ] Обновление `used_count` при успешной оплате
  - [ ] Bot callback: "Ввести промокод" -> ожидание текста -> валидация -> пересчёт счёта
- [ ] **5 бесплатных постов:**
  - [ ] Проверка `users.free_posts_used` при первой миграции
  - [ ] Вычет из суммы: `max((selectedPosts - freeRemaining) * 3, 0)` руб
- [ ] Bot callback: "Оплатить" -> генерирует ссылку -> inline button с URL
- [ ] Deep link после оплаты: `t.me/BotName?start=paid_{paymentId}`
- [ ] `/check-payment` command -- ручная проверка Robokassa API если webhook задержался
- [ ] Поддержка type `balance_topup` для автопостинга

## Phase 6: Автопостинг [M]

- [ ] `src/autopost/listener.ts`
  - [ ] **Если TDLib:** подписка на новые посты через updates
  - [ ] **Если Bot API:** webhook/long polling для `channel_post` updates
- [ ] При новом посте: конвертация + отправка в Max (тот же pipeline)
- [ ] Проверка баланса: если >=3 руб -> списать и отправить, если <3 руб -> skip + уведомление
- [ ] Бот: inline button "Включить автопостинг" после завершённой миграции
- [ ] `/autopost` command -- список подписок (вкл/выкл)
- [ ] `/balance` command -- текущий баланс
- [ ] `/topup` command -- пополнение через Robokassa (минимум 100 руб)
- [ ] Уведомление при балансе <10 руб: "Пополните баланс для продолжения автопостинга"
- [ ] При балансе 0 руб: приостановка + уведомление

## Phase 7: Deploy и Launch [S]

- [ ] Systemd service: `migrator.service`
- [ ] Деплой на сервер (72.56.99.107, отдельный service)
- [ ] Sentry project `tg-max-migrator`
- [ ] TDLib native binary (если выбран TDLib) -- Dockerfile с prebuilt-tdlib
- [ ] Тестирование: миграция тестового канала (10-20 постов)
- [ ] Тестирование: полный цикл с оплатой (тестовый режим Robokassa)
- [ ] Тестирование: resume после прерывания
- [ ] Тестирование: автопостинг с балансом
- [ ] Тестирование: файл >20MB -> корректный skip
- [ ] Тестирование: protected content -> корректное сообщение
- [ ] Тестирование: конкурентные миграции (2 одновременных)
- [ ] Запуск бота в продакшен
