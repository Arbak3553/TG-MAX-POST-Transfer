import express from 'express';
import * as Sentry from '@sentry/node';
import { config } from './config.js';
import { createBot } from './bot/bot.js';
import { setupAutopostListener } from './autopost/listener.js';
import { paymentRouter } from './payment/webhook.js';
import { testConnection } from './db/client.js';
import { logger } from './logger.js';

async function main(): Promise<void> {
  // Sentry
  if (config.sentryDsn) {
    Sentry.init({ dsn: config.sentryDsn });
    logger.info('Sentry initialized');
  }

  // Database
  await testConnection();

  // Express (for Robokassa webhooks)
  const app = express();
  app.use(express.urlencoded({ extended: true }));
  app.use(express.json());
  app.use(paymentRouter);

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  app.listen(config.port, () => {
    logger.info({ port: config.port }, 'Express server started');
  });

  // Telegram Bot
  const bot = createBot();
  setupAutopostListener(bot);

  await bot.start({
    onStart: () => {
      logger.info('Telegram bot started');
    },
  });
}

main().catch((err) => {
  logger.fatal({ err }, 'Fatal error');
  process.exit(1);
});
