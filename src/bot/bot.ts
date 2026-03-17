import { Bot } from 'grammy';
import { config } from '../config.js';
import { setupStartCommand } from './commands/start.js';
import { setupChannelsCommand } from './commands/channels.js';
import { setupMigrateCommand } from './commands/migrate.js';
import { setupStatusCommand } from './commands/status.js';
import { setupBalanceCommand } from './commands/balance.js';
import { logger } from '../logger.js';

export function createBot(): Bot {
  const bot = new Bot(config.botToken);

  // Commands
  setupStartCommand(bot);
  setupChannelsCommand(bot);
  setupMigrateCommand(bot);
  setupStatusCommand(bot);
  setupBalanceCommand(bot);

  // Error handler
  bot.catch((err) => {
    logger.error({ err: err.error, update: err.ctx?.update }, 'Bot error');
  });

  return bot;
}
