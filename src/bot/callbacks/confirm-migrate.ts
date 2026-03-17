import type { Bot } from 'grammy';

export function setupConfirmMigrateCallback(_bot: Bot): void {
  // TODO: handle migration confirmation
  // 1. Show invoice: channel name, post count, price, promo discount
  // 2. Buttons: Pay / Enter promo / Change selection / Back
  // 3. On "Pay" -> generate Robokassa link
}
