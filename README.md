# TG-MAX-POST-Transfer

Telegram-бот для миграции постов из Telegram-каналов в Max-каналы.

## Возможности

- Перенос истории постов (текст, фото, видео, документы, аудио)
- Автопостинг новых постов из TG в Max
- Сохранение форматирования (entities -> markdown)
- Оплата через Robokassa (3 руб/пост, мин. 100 руб)
- 5 бесплатных постов для первой миграции
- Промокоды
- Checkpoint/resume при сбоях
- Очередь миграций (max 2 concurrent)

## Stack

- TypeScript, Node.js 20+
- grammY (Telegram Bot)
- Custom HTTP client (Max Bot API)
- PostgreSQL (schema `migrator`)
- Express (webhooks)
- Pino (logging), Sentry (monitoring)

## Quick Start

```bash
cp .env.example .env
# Fill in your tokens and credentials

npm install
npm run build
npm start
```

## Development

```bash
npm run dev    # tsx watch mode
npm run build  # TypeScript compile
npm run lint   # ESLint
npm test       # Vitest
```

## Architecture

```
src/
├── index.ts                 # Entry point
├── config.ts                # Environment variables
├── logger.ts                # Pino logger
├── bot/                     # Telegram bot (grammY)
│   ├── commands/            # /start, /migrate, /status, /balance
│   └── callbacks/           # Inline keyboard handlers
├── telegram/                # TG channel reading & media download
├── max/                     # Max API client & channel posting
├── migration/               # Migration engine, queue, checkpoint
├── payment/                 # Robokassa integration & promo codes
├── autopost/                # Auto-forwarding new posts
├── db/                      # PostgreSQL schema & queries
└── types/                   # Shared TypeScript types
```
