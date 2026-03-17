import { getOne, query } from './client.js';
import type {
  DbUser,
  DbMigration,
  DbPayment,
  DbBotChannel,
  DbPromoCode,
  DbAutopostSubscription,
  MigrationStatus,
  PaymentStatus,
} from '../types/index.js';

// --- Users ---

export async function upsertUser(
  telegramId: number,
  username: string | null,
  firstName: string | null,
): Promise<DbUser> {
  const result = await getOne<DbUser>(
    `INSERT INTO migrator.users (telegram_id, username, first_name)
     VALUES ($1, $2, $3)
     ON CONFLICT (telegram_id) DO UPDATE SET username = $2, first_name = $3
     RETURNING *`,
    [telegramId, username, firstName],
  );
  return result!;
}

export async function getUserByTelegramId(telegramId: number): Promise<DbUser | null> {
  return getOne<DbUser>(
    'SELECT * FROM migrator.users WHERE telegram_id = $1',
    [telegramId],
  );
}

export async function updateUserBalance(userId: number, amount: number): Promise<void> {
  await query(
    'UPDATE migrator.users SET balance_rub = balance_rub + $2 WHERE id = $1',
    [userId, amount],
  );
}

export async function incrementFreePostsUsed(userId: number, count: number): Promise<void> {
  await query(
    'UPDATE migrator.users SET free_posts_used = free_posts_used + $2 WHERE id = $1',
    [userId, count],
  );
}

// --- Bot Channels ---

export async function upsertBotChannel(
  telegramChannelId: number,
  title: string | null,
  username: string | null,
  hasProtectedContent: boolean,
  addedByUserId: number,
): Promise<DbBotChannel> {
  const result = await getOne<DbBotChannel>(
    `INSERT INTO migrator.bot_channels (telegram_channel_id, telegram_channel_title, telegram_channel_username, has_protected_content, added_by_user_id)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (telegram_channel_id) DO UPDATE SET
       telegram_channel_title = $2, telegram_channel_username = $3, has_protected_content = $4
     RETURNING *`,
    [telegramChannelId, title, username, hasProtectedContent, addedByUserId],
  );
  return result!;
}

export async function updateChannelPostCount(channelId: number, postCount: number): Promise<void> {
  await query(
    'UPDATE migrator.bot_channels SET post_count = $2, last_scanned_at = NOW() WHERE telegram_channel_id = $1',
    [channelId, postCount],
  );
}

// --- Migrations ---

export async function createMigration(params: {
  userId: number;
  tgChannelId: number;
  tgChannelTitle: string | null;
  maxChannelId: number;
  maxChannelTitle: string | null;
  totalPosts: number;
  selectedPosts: number;
  priceRub: number;
  promoCode: string | null;
  discountPercent: number;
}): Promise<DbMigration> {
  const result = await getOne<DbMigration>(
    `INSERT INTO migrator.migrations
     (user_id, tg_channel_id, tg_channel_title, max_channel_id, max_channel_title,
      total_posts, selected_posts, price_rub, promo_code, discount_percent)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING *`,
    [
      params.userId, params.tgChannelId, params.tgChannelTitle,
      params.maxChannelId, params.maxChannelTitle,
      params.totalPosts, params.selectedPosts, params.priceRub,
      params.promoCode, params.discountPercent,
    ],
  );
  return result!;
}

export async function getMigration(id: number): Promise<DbMigration | null> {
  return getOne<DbMigration>('SELECT * FROM migrator.migrations WHERE id = $1', [id]);
}

export async function getMigrationsByUser(userId: number): Promise<DbMigration[]> {
  const result = await query<DbMigration>(
    'SELECT * FROM migrator.migrations WHERE user_id = $1 ORDER BY created_at DESC',
    [userId],
  );
  return result.rows;
}

export async function updateMigrationStatus(
  id: number,
  status: MigrationStatus,
  extra?: Partial<Pick<DbMigration,
    'migrated_posts' | 'skipped_posts' | 'last_migrated_tg_message_id' |
    'error' | 'started_at' | 'completed_at' | 'paid_at' |
    'stats_text' | 'stats_photo' | 'stats_video' | 'stats_document' |
    'stats_audio' | 'stats_skipped_large'
  >>,
): Promise<void> {
  const sets = ['status = $2'];
  const params: unknown[] = [id, status];
  let idx = 3;

  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      if (value !== undefined) {
        sets.push(`${key} = $${idx}`);
        params.push(value);
        idx++;
      }
    }
  }

  await query(
    `UPDATE migrator.migrations SET ${sets.join(', ')} WHERE id = $1`,
    params,
  );
}

export async function updateMigrationCheckpoint(
  id: number,
  lastMessageId: number,
  migratedPosts: number,
  skippedPosts: number,
): Promise<void> {
  await query(
    `UPDATE migrator.migrations SET
      last_migrated_tg_message_id = $2, migrated_posts = $3, skipped_posts = $4
     WHERE id = $1`,
    [id, lastMessageId, migratedPosts, skippedPosts],
  );
}

export async function getStaleMigrations(minutes: number): Promise<DbMigration[]> {
  const result = await query<DbMigration>(
    `SELECT * FROM migrator.migrations
     WHERE status = 'in_progress' AND started_at < NOW() - INTERVAL '1 minute' * $1`,
    [minutes],
  );
  return result.rows;
}

// --- Payments ---

export async function createPayment(params: {
  userId: number;
  migrationId: number | null;
  type: 'migration' | 'balance_topup';
  amountRub: number;
}): Promise<DbPayment> {
  const result = await getOne<DbPayment>(
    `INSERT INTO migrator.payments (user_id, migration_id, type, amount_rub)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [params.userId, params.migrationId, params.type, params.amountRub],
  );
  return result!;
}

export async function getPayment(id: number): Promise<DbPayment | null> {
  return getOne<DbPayment>('SELECT * FROM migrator.payments WHERE id = $1', [id]);
}

export async function getPaymentByInvId(invId: number): Promise<DbPayment | null> {
  return getOne<DbPayment>(
    'SELECT * FROM migrator.payments WHERE robokassa_inv_id = $1',
    [invId],
  );
}

export async function updatePaymentStatus(
  id: number,
  status: PaymentStatus,
  robokassaInvId?: number,
): Promise<void> {
  if (robokassaInvId !== undefined) {
    await query(
      'UPDATE migrator.payments SET status = $2, robokassa_inv_id = $3 WHERE id = $1',
      [id, status, robokassaInvId],
    );
  } else {
    await query(
      'UPDATE migrator.payments SET status = $2 WHERE id = $1',
      [id, status],
    );
  }
}

// --- Promo Codes ---

export async function getPromoCode(code: string): Promise<DbPromoCode | null> {
  return getOne<DbPromoCode>(
    'SELECT * FROM migrator.promo_codes WHERE code = $1',
    [code.toUpperCase()],
  );
}

export async function incrementPromoUsage(code: string): Promise<void> {
  await query(
    'UPDATE migrator.promo_codes SET used_count = used_count + 1 WHERE code = $1',
    [code.toUpperCase()],
  );
}

// --- Autopost Subscriptions ---

export async function createAutopostSubscription(params: {
  userId: number;
  tgChannelId: number;
  maxChannelId: number;
}): Promise<DbAutopostSubscription> {
  const result = await getOne<DbAutopostSubscription>(
    `INSERT INTO migrator.autopost_subscriptions (user_id, tg_channel_id, max_channel_id)
     VALUES ($1, $2, $3)
     RETURNING *`,
    [params.userId, params.tgChannelId, params.maxChannelId],
  );
  return result!;
}

export async function getActiveAutopostByChannel(
  tgChannelId: number,
): Promise<DbAutopostSubscription[]> {
  const result = await query<DbAutopostSubscription>(
    'SELECT * FROM migrator.autopost_subscriptions WHERE tg_channel_id = $1 AND active = true',
    [tgChannelId],
  );
  return result.rows;
}

export async function toggleAutopost(id: number, active: boolean): Promise<void> {
  await query(
    'UPDATE migrator.autopost_subscriptions SET active = $2 WHERE id = $1',
    [id, active],
  );
}

export async function incrementAutopostCount(id: number): Promise<void> {
  await query(
    'UPDATE migrator.autopost_subscriptions SET posts_forwarded = posts_forwarded + 1 WHERE id = $1',
    [id],
  );
}
