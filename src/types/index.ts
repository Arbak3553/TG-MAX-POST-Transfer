// Migration statuses
export type MigrationStatus =
  | 'pending'
  | 'paid'
  | 'queued'
  | 'in_progress'
  | 'completed'
  | 'failed'
  | 'stale';

export type PaymentStatus = 'pending' | 'completed' | 'failed';
export type PaymentType = 'migration' | 'balance_topup';

// Database row types
export interface DbUser {
  id: number;
  telegram_id: number;
  username: string | null;
  first_name: string | null;
  balance_rub: number;
  free_posts_used: number;
  created_at: Date;
}

export interface DbBotChannel {
  id: number;
  telegram_channel_id: number;
  telegram_channel_title: string | null;
  telegram_channel_username: string | null;
  has_protected_content: boolean;
  added_by_user_id: number;
  post_count: number | null;
  last_scanned_at: Date | null;
  created_at: Date;
}

export interface DbMigration {
  id: number;
  user_id: number;
  tg_channel_id: number;
  tg_channel_title: string | null;
  max_channel_id: number;
  max_channel_title: string | null;
  total_posts: number;
  selected_posts: number;
  migrated_posts: number;
  skipped_posts: number;
  last_migrated_tg_message_id: number | null;
  status: MigrationStatus;
  price_rub: number;
  promo_code: string | null;
  discount_percent: number;
  paid_at: Date | null;
  started_at: Date | null;
  completed_at: Date | null;
  error: string | null;
  stats_text: number;
  stats_photo: number;
  stats_video: number;
  stats_document: number;
  stats_audio: number;
  stats_skipped_large: number;
  created_at: Date;
}

export interface DbPayment {
  id: number;
  user_id: number;
  migration_id: number | null;
  type: PaymentType;
  amount_rub: number;
  robokassa_inv_id: number | null;
  status: PaymentStatus;
  created_at: Date;
}

export interface DbAutopostSubscription {
  id: number;
  user_id: number;
  tg_channel_id: number;
  max_channel_id: number;
  active: boolean;
  posts_forwarded: number;
  created_at: Date;
}

export interface DbPromoCode {
  id: number;
  code: string;
  discount_percent: number;
  max_uses: number | null;
  used_count: number;
  expires_at: Date | null;
  created_at: Date;
}

// Migration stats for final report
export interface MigrationStats {
  text: number;
  photo: number;
  video: number;
  document: number;
  audio: number;
  skippedLarge: number;
  total: number;
  skipped: number;
}

// Max API types
export interface MaxMessage {
  body?: {
    text: string;
    format?: 'markdown' | 'html';
  };
  attachments?: MaxAttachment[];
  link?: {
    type: 'forward';
    mid: string;
  };
}

export interface MaxAttachment {
  type: 'image' | 'video' | 'audio' | 'file';
  payload: {
    token: string;
  };
}

export interface MaxUploadResponse {
  url: string;
}

export interface MaxUploadResult {
  token: string;
}
