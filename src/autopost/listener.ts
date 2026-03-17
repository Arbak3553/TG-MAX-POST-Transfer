import type { Bot } from 'grammy';
import { getActiveAutopostByChannel, getUserByTelegramId, updateUserBalance, incrementAutopostCount } from '../db/queries.js';
import { handlePostMedia } from '../migration/media-handler.js';
import { postToMaxChannel } from '../max/channel-poster.js';
import { convertTgToMaxFormat } from '../migration/format-converter.js';
import { logger } from '../logger.js';

const COST_PER_POST = 3;
const LOW_BALANCE_THRESHOLD = 10;

/**
 * Sets up autopost listener for channel_post updates.
 * When a new post appears in a subscribed TG channel, it's forwarded to Max.
 */
export function setupAutopostListener(bot: Bot): void {
  bot.on('channel_post', async (ctx) => {
    const channelId = ctx.chat.id;
    const subscriptions = await getActiveAutopostByChannel(channelId);

    if (subscriptions.length === 0) return;

    for (const sub of subscriptions) {
      try {
        const user = await getUserByTelegramId(sub.user_id);
        if (!user) continue;

        // Check balance
        if (Number(user.balance_rub) < COST_PER_POST) {
          logger.warn({ userId: user.id, balance: user.balance_rub }, 'Insufficient balance for autopost');
          // TODO: notify user
          continue;
        }

        const post = ctx.channelPost;
        const text = post.text || post.caption || '';
        const entities = post.entities || post.caption_entities;
        const { text: convertedText, format } = convertTgToMaxFormat(text, entities ?? null);

        // Download and upload media
        const mockPost = {
          messageId: post.message_id,
          text: post.text ?? null,
          entities: post.entities ?? null,
          caption: post.caption ?? null,
          captionEntities: post.caption_entities ?? null,
          photo: post.photo ?? null,
          video: post.video ?? null,
          document: post.document ?? null,
          audio: post.audio ?? null,
          voice: post.voice ?? null,
          mediaGroupId: post.media_group_id ?? null,
          poll: post.poll ?? null,
          sticker: post.sticker ?? null,
          forwardOrigin: null,
        };

        const { media } = await handlePostMedia(bot, mockPost);
        await postToMaxChannel(sub.max_channel_id, convertedText, format, media);

        // Deduct balance
        await updateUserBalance(user.id, -COST_PER_POST);
        await incrementAutopostCount(sub.id);

        // Low balance warning
        const newBalance = Number(user.balance_rub) - COST_PER_POST;
        if (newBalance < LOW_BALANCE_THRESHOLD && newBalance >= 0) {
          // TODO: send low balance notification to user
          logger.info({ userId: user.id, balance: newBalance }, 'Low autopost balance');
        }

        logger.info({ subscriptionId: sub.id, channelId, maxChannelId: sub.max_channel_id }, 'Autopost sent');
      } catch (err) {
        logger.error({ err, subscriptionId: sub.id }, 'Autopost error');
      }
    }
  });
}
