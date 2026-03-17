import type { Bot } from 'grammy';

export function setupChannelsCommand(bot: Bot): void {
  bot.command('channels', async (ctx) => {
    // TODO: list user's linked channels
    await ctx.reply('Список каналов будет доступен после настройки.');
  });
}
