import type { Bot } from 'grammy';

export function setupStatusCommand(bot: Bot): void {
  bot.command('status', async (ctx) => {
    // TODO: show current migration status
    await ctx.reply('У вас нет активных миграций.');
  });
}
