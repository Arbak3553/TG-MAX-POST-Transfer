import type { Bot } from 'grammy';
import { readChannelPost, findLastMessageId } from '../telegram/channel-reader.js';
import { handlePostMedia } from './media-handler.js';
import { postToMaxChannel } from '../max/channel-poster.js';
import { convertTgToMaxFormat } from './format-converter.js';
import { saveCheckpoint } from './checkpoint.js';
import { getMigration, updateMigrationStatus } from '../db/queries.js';
import { enqueue } from './queue.js';
import { logger } from '../logger.js';
import type { MigrationStats } from '../types/index.js';

/**
 * Orchestrates the full migration of posts from a TG channel to a Max channel.
 */
export async function startMigration(
  bot: Bot,
  migrationId: number,
  bufferChatId: number,
  onProgress?: (migrated: number, total: number) => Promise<void>,
): Promise<MigrationStats> {
  const migration = await getMigration(migrationId);
  if (!migration) throw new Error(`Migration ${migrationId} not found`);

  const stats: MigrationStats = {
    text: 0, photo: 0, video: 0, document: 0, audio: 0,
    skippedLarge: 0, total: 0, skipped: 0,
  };

  await enqueue(migrationId, async () => {
    await updateMigrationStatus(migrationId, 'in_progress', {
      started_at: new Date(),
    });

    const startFromId = migration.last_migrated_tg_message_id || 0;
    const lastMessageId = await findLastMessageId(bot, migration.tg_channel_id, bufferChatId);

    let migratedCount = migration.migrated_posts;
    let skippedCount = migration.skipped_posts;

    // Media group buffer
    const mediaGroupBuffer = new Map<string, {
      posts: Awaited<ReturnType<typeof readChannelPost>>[];
      firstMessageId: number;
    }>();

    for (let msgId = startFromId + 1; msgId <= lastMessageId; msgId++) {
      // Check if we've migrated enough posts
      if (migratedCount >= migration.selected_posts) break;

      const post = await readChannelPost(bot, migration.tg_channel_id, bufferChatId, msgId);

      if (!post) {
        skippedCount++;
        continue;
      }

      // Skip stickers
      if (post.sticker) {
        skippedCount++;
        continue;
      }

      // Handle media groups (albums)
      if (post.mediaGroupId) {
        const existing = mediaGroupBuffer.get(post.mediaGroupId);
        if (existing) {
          existing.posts.push(post);
        } else {
          mediaGroupBuffer.set(post.mediaGroupId, {
            posts: [post],
            firstMessageId: msgId,
          });
        }
        // Will be flushed when next non-group message arrives
        continue;
      }

      // Flush pending media groups
      for (const [groupId, group] of mediaGroupBuffer) {
        await processMediaGroup(bot, migration.max_channel_id, group.posts, stats);
        migratedCount++;
        mediaGroupBuffer.delete(groupId);
      }

      // Process single post
      await processSinglePost(bot, migration.max_channel_id, post, stats);
      migratedCount++;

      // Save checkpoint every 10 posts
      if (migratedCount % 10 === 0) {
        await saveCheckpoint(migrationId, msgId, migratedCount, skippedCount);
        if (onProgress) {
          await onProgress(migratedCount, migration.selected_posts);
        }
      }
    }

    // Flush remaining media groups
    for (const [, group] of mediaGroupBuffer) {
      await processMediaGroup(bot, migration.max_channel_id, group.posts, stats);
      migratedCount++;
    }

    stats.total = migratedCount;
    stats.skipped = skippedCount;

    await updateMigrationStatus(migrationId, 'completed', {
      migrated_posts: migratedCount,
      skipped_posts: skippedCount,
      completed_at: new Date(),
      stats_text: stats.text,
      stats_photo: stats.photo,
      stats_video: stats.video,
      stats_document: stats.document,
      stats_audio: stats.audio,
      stats_skipped_large: stats.skippedLarge,
    });

    logger.info({ migrationId, stats }, 'Migration completed');
  });

  return stats;
}

async function processSinglePost(
  bot: Bot,
  maxChannelId: number,
  post: NonNullable<Awaited<ReturnType<typeof readChannelPost>>>,
  stats: MigrationStats,
): Promise<void> {
  const text = post.text || post.caption || '';
  const entities = post.entities || post.captionEntities;
  const { text: convertedText, format } = convertTgToMaxFormat(text, entities);

  // Handle poll as text
  if (post.poll) {
    const poll = post.poll as { question: string; options: Array<{ text: string }> };
    const pollText = `Опрос: ${poll.question}\n\n${poll.options.map((o, i) => `${i + 1}. ${o.text}`).join('\n')}`;
    await postToMaxChannel(maxChannelId, pollText, undefined, []);
    stats.text++;
    return;
  }

  const { media, skippedLarge } = await handlePostMedia(bot, post);
  stats.skippedLarge += skippedLarge;

  if (media.length > 0) {
    for (const m of media) {
      if (m.type === 'photo') stats.photo++;
      else if (m.type === 'video') stats.video++;
      else if (m.type === 'document') stats.document++;
      else if (m.type === 'audio' || m.type === 'voice') stats.audio++;
    }
  }

  if (!text && media.length === 0) {
    return; // Nothing to post
  }

  await postToMaxChannel(maxChannelId, convertedText, format, media);
  if (!media.length) stats.text++;
}

async function processMediaGroup(
  bot: Bot,
  maxChannelId: number,
  posts: Array<Awaited<ReturnType<typeof readChannelPost>>>,
  stats: MigrationStats,
): Promise<void> {
  const allMedia = [];
  let groupText = '';
  let groupFormat: 'markdown' | undefined;

  for (const post of posts) {
    if (!post) continue;

    if (!groupText && (post.text || post.caption)) {
      const { text, format } = convertTgToMaxFormat(
        post.text || post.caption || '',
        post.entities || post.captionEntities,
      );
      groupText = text;
      groupFormat = format;
    }

    const { media, skippedLarge } = await handlePostMedia(bot, post);
    allMedia.push(...media);
    stats.skippedLarge += skippedLarge;
  }

  for (const m of allMedia) {
    if (m.type === 'photo') stats.photo++;
    else if (m.type === 'video') stats.video++;
    else if (m.type === 'document') stats.document++;
    else if (m.type === 'audio' || m.type === 'voice') stats.audio++;
  }

  if (allMedia.length > 0 || groupText) {
    await postToMaxChannel(maxChannelId, groupText, groupFormat, allMedia);
  }
}
