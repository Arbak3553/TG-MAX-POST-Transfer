import type { Bot } from 'grammy';

export function setupSelectChannelCallback(bot: Bot): void {
  bot.callbackQuery('setup_migration', async (ctx) => {
    await ctx.answerCallbackQuery();
    await ctx.editMessageText(
      'Отправьте ссылку на ваш Telegram-канал:\n\n' +
      'Например: https://t.me/channelname\n\n' +
      'Убедитесь, что бот добавлен администратором в канал.',
    );
    // TODO: set conversation state to await channel link
  });
}
