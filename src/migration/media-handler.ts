import type { Bot } from 'grammy';
import pLimit from 'p-limit';
import { config } from '../config.js';
import { downloadMedia, type DownloadedMedia } from '../telegram/media-downloader.js';
import type { ChannelPost } from '../telegram/channel-reader.js';

const downloadLimiter = pLimit(config.mediaDownloadConcurrency);

/**
 * Extracts and downloads all media from a Telegram channel post.
 * Returns null for items that exceed 20MB limit.
 */
export async function handlePostMedia(
  bot: Bot,
  post: ChannelPost,
): Promise<{ media: DownloadedMedia[]; skippedLarge: number }> {
  const tasks: Array<Promise<DownloadedMedia | null>> = [];
  let skippedLarge = 0;

  // Photo (best quality = last element)
  if (post.photo && Array.isArray(post.photo) && post.photo.length > 0) {
    const best = post.photo[post.photo.length - 1] as { file_id: string; file_size?: number };
    tasks.push(
      downloadLimiter(() => downloadMedia(bot, best.file_id, 'photo', best.file_size)),
    );
  }

  // Video
  if (post.video) {
    const v = post.video as { file_id: string; file_size?: number };
    tasks.push(
      downloadLimiter(() => downloadMedia(bot, v.file_id, 'video', v.file_size)),
    );
  }

  // Document
  if (post.document) {
    const d = post.document as { file_id: string; file_size?: number };
    tasks.push(
      downloadLimiter(() => downloadMedia(bot, d.file_id, 'document', d.file_size)),
    );
  }

  // Audio
  if (post.audio) {
    const a = post.audio as { file_id: string; file_size?: number };
    tasks.push(
      downloadLimiter(() => downloadMedia(bot, a.file_id, 'audio', a.file_size)),
    );
  }

  // Voice
  if (post.voice) {
    const v = post.voice as { file_id: string; file_size?: number };
    tasks.push(
      downloadLimiter(() => downloadMedia(bot, v.file_id, 'voice', v.file_size)),
    );
  }

  const results = await Promise.all(tasks);
  const media: DownloadedMedia[] = [];

  for (const result of results) {
    if (result) {
      media.push(result);
    } else {
      skippedLarge++;
    }
  }

  return { media, skippedLarge };
}
