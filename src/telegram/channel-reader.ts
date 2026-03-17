import type { Bot } from 'grammy';
import { logger } from '../logger.js';

/**
 * Reads posts from a Telegram channel using forwardMessage to a buffer chat.
 *
 * Strategy (Bot API):
 * 1. forwardMessage(chat_id=buffer, from_chat_id=channel, message_id=i)
 * 2. Extract content from returned Message object
 * 3. Delete forwarded message from buffer
 * 4. Handle "holes" (deleted/service messages) by catching errors
 *
 * If TDLib approach is confirmed in Phase 0, this will use getChatHistory instead.
 */

export interface ChannelPost {
  messageId: number;
  text: string | null;
  entities: unknown[] | null;
  caption: string | null;
  captionEntities: unknown[] | null;
  photo: unknown[] | null;
  video: unknown | null;
  document: unknown | null;
  audio: unknown | null;
  voice: unknown | null;
  mediaGroupId: string | null;
  poll: unknown | null;
  sticker: unknown | null;
  forwardOrigin: unknown | null;
}

export async function findLastMessageId(
  bot: Bot,
  channelId: number,
  bufferChatId: number,
): Promise<number> {
  // Strategy: try large number, decrease exponentially on error
  let high = 999999;
  let low = 1;
  let lastValid = 0;

  while (high >= low) {
    const mid = Math.floor((low + high) / 2);
    try {
      const msg = await bot.api.forwardMessage(bufferChatId, channelId, mid);
      lastValid = mid;
      low = mid + 1;
      // Clean up forwarded message
      await bot.api.deleteMessage(bufferChatId, msg.message_id).catch(() => {});
    } catch {
      high = mid - 1;
    }
  }

  logger.info({ channelId, lastMessageId: lastValid }, 'Found last message ID');
  return lastValid;
}

export async function readChannelPost(
  bot: Bot,
  channelId: number,
  bufferChatId: number,
  messageId: number,
): Promise<ChannelPost | null> {
  try {
    const msg = await bot.api.forwardMessage(bufferChatId, channelId, messageId);

    const post: ChannelPost = {
      messageId,
      text: msg.text ?? null,
      entities: msg.entities ?? null,
      caption: msg.caption ?? null,
      captionEntities: msg.caption_entities ?? null,
      photo: msg.photo ?? null,
      video: msg.video ?? null,
      document: msg.document ?? null,
      audio: msg.audio ?? null,
      voice: msg.voice ?? null,
      mediaGroupId: msg.media_group_id ?? null,
      poll: msg.poll ?? null,
      sticker: msg.sticker ?? null,
      forwardOrigin: msg.forward_origin ?? null,
    };

    // Clean up forwarded message from buffer
    await bot.api.deleteMessage(bufferChatId, msg.message_id).catch(() => {});

    return post;
  } catch {
    // Deleted or service message — skip
    return null;
  }
}
