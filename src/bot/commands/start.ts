import type { Bot } from 'grammy';
import { upsertUser } from '../../db/queries.js';

export function setupStartCommand(bot: Bot): void {
  bot.command('start', async (ctx) => {
    const from = ctx.from;
    if (!from) return;

    await upsertUser(from.id, from.username ?? null, from.first_name ?? null);

    // Handle deep links (e.g. paid_{paymentId})
    const payload = ctx.match;
    if (payload?.startsWith('paid_')) {
      // TODO: handle payment return
      await ctx.reply('Проверяем оплату...');
      return;
    }

    await ctx.reply(
      'Добро пожаловать в TG Max Post Transfer!\n\n' +
      'Я помогу перенести посты из вашего Telegram-канала в Max-канал.\n\n' +
      'Что я умею:\n' +
      '- Перенос истории постов (текст, фото, видео, документы)\n' +
      '- Автопостинг новых постов из TG в Max\n' +
      '- Сохранение форматирования и медиа\n\n' +
      'Выберите действие:',
      {
        reply_markup: {
          inline_keyboard: [
            [{ text: 'Настроить перенос', callback_data: 'setup_migration' }],
            [{ text: 'Настроить автопостинг', callback_data: 'setup_autopost' }],
          ],
        },
      },
    );
  });
}
