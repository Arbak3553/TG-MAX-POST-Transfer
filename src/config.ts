import 'dotenv/config';

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required env var: ${name}`);
  return value;
}

function optional(name: string, fallback: string): string {
  return process.env[name] || fallback;
}

export const config = {
  // Telegram
  botToken: required('BOT_TOKEN'),

  // Max
  maxBotToken: required('MAX_BOT_TOKEN'),
  maxApiUrl: 'https://platform-api.max.ru',
  maxRateLimit: 20, // RPS (actual limit 30, keep margin)

  // PostgreSQL
  databaseUrl: required('DATABASE_URL'),

  // Robokassa (SEPARATE merchant from admin-ai!)
  robokassa: {
    merchantLogin: required('ROBOKASSA_MERCHANT_LOGIN'),
    password1: required('ROBOKASSA_PASSWORD1'),
    password2: required('ROBOKASSA_PASSWORD2'),
    testMode: optional('ROBOKASSA_TEST_MODE', 'false') === 'true',
  },

  // Sentry
  sentryDsn: process.env.SENTRY_DSN || '',

  // Server
  port: parseInt(optional('PORT', '3020'), 10),
  webhookUrl: process.env.WEBHOOK_URL || '',

  // Pricing
  pricePerPost: parseInt(optional('PRICE_PER_POST', '3'), 10),
  minPaymentRub: parseInt(optional('MIN_PAYMENT_RUB', '100'), 10),
  freePostsLimit: parseInt(optional('FREE_POSTS_LIMIT', '5'), 10),

  // Migration
  maxConcurrentMigrations: 2,
  tgRateLimit: 20, // msg/sec for forwardMessage
  mediaDownloadConcurrency: 3,
  staleMigrationMinutes: 30,
} as const;
