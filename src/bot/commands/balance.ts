import type { Bot } from 'grammy';
import { getUserByTelegramId } from '../../db/queries.js';

export function setupBalanceCommand(bot: Bot): void {
  bot.command('balance', async (ctx) => {
    const from = ctx.from;
    if (!from) return;

    const user = await getUserByTelegramId(from.id);
    if (!user) {
      await ctx.reply('Используйте /start для начала работы.');
      return;
    }

    await ctx.reply(
      `Ваш баланс: ${Number(user.balance_rub).toFixed(2)} руб.\n\n` +
      'Баланс используется для автопостинга (3 руб/пост).\n' +
      'Для пополнения используйте /topup',
    );
  });
}
