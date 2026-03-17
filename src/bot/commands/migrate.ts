import type { Bot } from 'grammy';

export function setupMigrateCommand(bot: Bot): void {
  bot.command('migrate', async (ctx) => {
    // TODO: start migration flow
    await ctx.reply(
      'Отправьте ссылку на ваш Telegram-канал (например, https://t.me/channelname)',
    );
  });
}
