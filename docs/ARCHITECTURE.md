# Architecture

## Overview

TG-MAX-POST-Transfer — Telegram bot (grammY) + Express server (webhooks).

```
┌─────────────────────────────────────────────┐
│              Telegram User                  │
│     /start, /migrate, /status, /balance     │
└──────────────┬──────────────────────────────┘
               │
┌──────────────▼──────────────────────────────┐
│         grammY Bot (long polling)           │
│  Commands + Callbacks + Channel Listener    │
└──────┬──────────────────┬───────────────────┘
       │                  │
┌──────▼──────┐   ┌──────▼──────────────────┐
│  Migration  │   │  Autopost Listener      │
│  Queue      │   │  (channel_post updates) │
│  (max 2)    │   └──────┬──────────────────┘
└──────┬──────┘          │
       │                 │
┌──────▼─────────────────▼────────────────────┐
│            Migration Engine                  │
│  TG Reader -> Format Convert -> Max Poster   │
│  Checkpoint -> Resume                        │
└──────┬──────────────────┬───────────────────┘
       │                  │
┌──────▼──────┐   ┌──────▼──────┐
│  TG Bot API │   │  Max API    │
│  forward +  │   │  upload +   │
│  download   │   │  post       │
└─────────────┘   └─────────────┘

┌─────────────────────────────────────────────┐
│         Express Server (:3020)              │
│  POST /webhook/robokassa                    │
│  GET /health                                │
└──────────────┬──────────────────────────────┘
               │
┌──────────────▼──────────────────────────────┐
│         PostgreSQL (schema: migrator)        │
│  users, migrations, payments, promo_codes   │
│  bot_channels, autopost_subscriptions       │
└─────────────────────────────────────────────┘
```

## Key Decisions

1. **grammY** over telegraf — better typing, active maintenance
2. **Custom Max HTTP client** — existing SDKs have bugs
3. **forwardMessage** over copyMessage — returns full Message content
4. **Separate PG schema** — `migrator.*` with dedicated user
5. **Separate Robokassa merchant** — avoids InvId conflict with admin-ai
6. **In-memory migration queue** — sufficient for MVP (max 2 concurrent)

## Database

See `src/db/schema.sql` for full DDL.

Schema: `migrator` | User: `migrator_app` (restricted permissions)

## Infrastructure

Same server as admin-ai (72.56.99.107), separate systemd service `migrator`.
Port 3020. Database on 10.200.200.2 via WireGuard.
