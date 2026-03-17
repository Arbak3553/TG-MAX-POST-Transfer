# TG Max Migrator — Context

**Last Updated: 2026-03-17** (v4 — после plan review: критические исправления)

---

## Проект

Отдельный проект, не часть AI Admin.
Путь: `/Users/arbakvoskanyan/Documents/GitHub/tg-max-migrator`
Репо: создать новый GitHub repo `tg-max-migrator`

---

## Max Bot API

- **Base URL:** `https://platform-api.max.ru` (legacy: `botapi.tamtam.chat` -- ещё работает)
- **Auth:** `Authorization: <token>` header (query params больше НЕ поддерживаются!)
- **Rate limit:** 30 RPS (HTTP 429 при превышении)
- **Docs:** https://dev.max.ru/docs-api
- **OpenAPI schema:** https://github.com/tamtam-chat/tamtam-bot-api-schema
- **Верификация юрлица:** С августа 2025 MAX может требовать верификацию для публикации ботов

### SDK — решение: custom HTTP client

Ревьюер не подтвердил наличие `@dementevdev/maxbot-ts` на npm.
`@maxhub/max-bot-api` имеет баг с upload token при Buffer uploads.

**Итог:** Custom HTTP client поверх raw `fetch` (~100-150 строк).
API простой: 5-6 endpoints. Полный контроль над upload flow.

### Key Endpoints
| Method | Endpoint | Purpose |
|--------|----------|---------|
| POST | /messages?chat_id={id} | Отправить сообщение в канал |
| POST | /uploads?type={type} | Получить URL для загрузки медиа (image/video/audio/file) |
| GET | /chats | Список чатов бота |
| GET | /chats/{chatId} | Инфо о канале |
| GET | /chats/{chatId}/members/me | Проверить права бота в канале |
| PATCH | /chats/{chatId} | Редактировать канал |

### Media Upload Flow
1. `POST /uploads?type=image` -> получить `url`
2. Upload binary to URL (multipart, max 2GB; resumable -- без лимита)
3. Получить token
4. Прикрепить token в `attachments` при отправке сообщения
5. **ВАЖНО:** Audio/video may not be immediately attachable -- retry до 60s

### Каналы
- Channels = chat type `channel` (отличие от `dialog` и `chat`)
- **Каналы нельзя создать через API** -- только вручную в приложении Max
- Бот добавляется в канал как админ вручную
- `POST /messages?chat_id={channelChatId}` -- постинг идентичен постингу в чат
- `GET /chats/{chatId}/members/me` -- проверка доступа бота

### Bot Permissions (для канала)
`read_all_messages`, `write`, `pin_message`, `change_chat_info`, `add_remove_members`, `add_admins`

### Message Format
- Max text limit: **4000 chars**
- Поддерживает **Markdown** и **HTML** через `format` property
- Inline keyboards: до 210 кнопок, 30 рядов, 7 кнопок/ряд

---

## Telegram -- Чтение Канала

### ВАЖНО: copyMessage НЕ подходит!

`copyMessage` возвращает только `{ message_id }` -- без текста, медиа, entities.
**Нужен `forwardMessage`** -- возвращает полный объект Message.

### Подход 1: TDLib + bot token (нужен PoC)
- `tdl` + `tdlib-addon` npm packages
- `getChatHistory(chatId, fromMessageId=0, limit=100)` -- пагинация
- `downloadFile(fileId)` -- скачивание медиа **без лимита 20MB**
- **Не подтверждено** что работает с bot token для каналов (но вероятность высокая)
- Нативная зависимость (TDLib binary)

### Подход 2: Bot API `forwardMessage` (гарантированный fallback)
- Бот-админ канала
- Создать служебный приватный чат (буфер)
- `forwardMessage(chat_id=buffer, from_chat_id=channel, message_id=i)` для i=1..N
- Возвращает **полный Message** с text, photo, entities, caption
- Из Message извлечь контент -> скачать медиа через `getFile` -> опубликовать в Max
- Channel message_id последовательные, но с "дырами" (удалённые + служебные)
- Deleted messages -> API error -> skip
- Скорость: ~30 msg/sec
- **Лимит: файлы >20MB пропускаются** (Bot API getFile ограничение)
- Удалять пересланные из буфера после обработки
- `getChatHistory` возвращает newest-first -> при TDLib нужна реверсия

### Protected content
- Каналы с "Restrict saving content" блокируют forward/copy
- Детектировать через `chat.has_protected_content`
- Уведомить пользователя: "Отключите защиту контента"

### Определение last_message_id
- `getChat(channelId)` не возвращает напрямую
- Стратегия: попробовать 999999, при ошибке уменьшать экспоненциально
- 30-70% ID могут быть "дырами"

### Phase 0 решит какой подход

### Типы постов для миграции
| TG тип | Max эквивалент | Примечание |
|--------|----------------|------------|
| Текст | text | @grammyjs/entity для entities |
| Фото | PhotoAttachment (upload -> token) | last element in photo array = лучшее качество |
| Видео | VideoAttachment (upload -> token, processing delay) | **>20MB skip в Bot API** |
| Документ | FileAttachment (upload -> token) | **>20MB skip в Bot API** |
| Аудио | AudioAttachment (upload -> token, processing delay) | |
| Голосовое | AudioAttachment | |
| Media group | Один Max-пост с multiple attachments | буферизация по media_album_id |
| Пересланное | Текст с пометкой источника | |
| Опрос | Текст-заглушка | |
| Стикер | Skip | |

### Конвертация TG entities -> Max
- TG entities: offset/length в **UTF-16 code units** (не символах!)
- Библиотека `@grammyjs/entity` для корректного парсинга
- Max: Markdown или HTML через `format` property
- Вложенные entities (bold внутри italic) требуют корректной обработки

---

## Robokassa

**ВАЖНО: Отдельный merchant account** (не тот же что admin-ai, иначе конфликт InvId!)

Паттерн из admin-ai:
- Формируем URL с `MerchantLogin`, `OutSum`, `InvId`, `SignatureValue`
- **Минимальная сумма: 100 руб** (комиссия 3.9-10%)
- `InvId` = `payments.id` (не `migrations.id`)
- User переходит -> оплачивает -> Robokassa POST webhook
- Проверяем `SignatureValue` = MD5(`OutSum:InvId:Password2`)
- Обновляем статус -> запускаем миграцию
- Fallback: `/check-payment` command
- **Race condition:** webhook может прийти раньше чем user вернётся по Success URL

### Ценообразование
- **3 руб за пост** (рыночная цена, конкурент MAX Постер ПРО ставит столько же)
- Минимум **100 руб** (каналы <34 постов -> 100 руб)
- **5 бесплатных постов** для первой миграции
- Примеры: 50 постов = 150 руб, 100 = 300 руб, 500 = 1500 руб, 1000 = 3000 руб
- **Промокоды:** скидка в % от суммы, ограничение по кол-ву использований и сроку

---

## Зависимости

### Runtime
- `grammy` -- Telegram Bot framework
- `@grammyjs/entity` -- парсинг TG entities (UTF-16 -> text)
- `express` -- webhook для Robokassa
- `pg` -- PostgreSQL
- `pino` -- логирование
- `@sentry/node` -- мониторинг ошибок
- `p-limit` -- concurrency limiter
- `p-retry` -- retry with backoff
- `tdl` + `tdlib-addon` -- **только если Phase 0 подтвердит TDLib подход**

### Dev
- `typescript`, `tsx`, `@types/*`
- `eslint`
- `vitest`

---

## Конкурент: MAX Постер ПРО (@MAXPosterPro_Bot)

Анализ: 2026-03-17. Бот в Max с аналогичным функционалом.

| Аспект | Конкурент | Мы |
|--------|-----------|-----|
| Цена | 3 руб/пост | 3 руб/пост (паритет) |
| Оплата | YooKassa | Robokassa |
| Бесплатные посты | 10 за подписку | 5 без подписки (лучше UX) |
| Выбор количества | Все / 100 / 50 / своё | Все / 100 / 50 / своё |
| Промокоды | Есть | Есть |
| Preview | Нет | 2-3 поста перед оплатой |
| Статистика | Нет | Отчёт после миграции |
| Ввод канала | Ссылка t.me/... | Ссылка t.me/... |
| Автопостинг | Бот read-only админ | Бот read-only админ |

---

## Ключевые решения

1. **grammY вместо telegraf** -- лучше типизация, активная поддержка
2. **Phase 0 PoC** -- проверить TDLib перед стартом, fallback на forwardMessage (НЕ copyMessage!)
3. **Custom HTTP client для Max** -- SDK не надёжны, API простой
4. **Отдельная схема PostgreSQL** -- `migrator.*` в той же БД, отдельный PG user
5. **Отдельный Robokassa merchant** -- во избежание конфликта InvId с admin-ai
6. **3 руб/пост, минимум 100 руб** -- рыночная цена (паритет с конкурентом)
7. **5 бесплатных постов** -- лучший UX чем "подпишись на канал" у конкурента
8. **Prepaid баланс для автопостинга** -- пополнение от 100 руб, списание по 3 руб
9. **Промокоды** -- скидки для маркетинга
10. **Выбор количества постов** -- Все / 100 / 50 / своё число
11. **Очередь миграций** -- max 2 concurrent, статус `queued`
12. **@grammyjs/entity** -- корректный парсинг TG entities (UTF-16)

---

## Из admin-ai можно переиспользовать

| Что | Откуда |
|-----|--------|
| Max API call patterns | `src/v3/max/max-service.ts` |
| Media download/upload flow | `src/services/media/max-media-handler.ts` |
| Robokassa URL generation | `src/api/routes/` (payment routes) |
| TDLib patterns (если нужен) | `src/v3/telegram/` |
| Logger setup | `src/v3/logger.ts` |
| Sentry init | `src/v3/index.ts` |

---

## Решённые вопросы (из review v2 + v4)

| Вопрос | Решение |
|--------|---------|
| Max-канал создание | Пользователь создаёт вручную, добавляет бота, вводит ссылку |
| Порядок постов | Хронологический (старые -> новые). При TDLib нужна реверсия |
| Минимальный платёж | 100 руб (Robokassa ограничение) |
| Автопостинг оплата | Prepaid баланс, пополнение от 100 руб |
| DB setup фаза | Phase 1 (перенесено из Phase 5) |
| DB security | Отдельный PG user `migrator_app` |
| Resume при сбое | `last_migrated_tg_message_id` checkpoint |
| Stale detection | Watchdog: >30 мин in_progress -> stale |
| Media groups | Буферизация по `media_album_id` -> один Max-пост |
| copyMessage vs forwardMessage | **forwardMessage** -- copyMessage не возвращает контент |
| Файлы >20MB | TDLib: без лимита. Bot API: skip + уведомление |
| Protected content | Детекция `has_protected_content` + сообщение пользователю |
| Robokassa InvId конфликт | Отдельный merchant account |
| Конкурентные миграции | Очередь, max 2 concurrent |
| DB индексы | Добавлены в schema.sql |
| Уникальность миграций | Partial unique index на активные миграции |
