import { sendMessage, getUploadUrl, uploadMedia } from './client.js';
import type { DownloadedMedia } from '../telegram/media-downloader.js';
import { logger } from '../logger.js';
import pRetry from 'p-retry';

const MEDIA_TYPE_MAP: Record<string, 'image' | 'video' | 'audio' | 'file'> = {
  photo: 'image',
  video: 'video',
  audio: 'audio',
  voice: 'audio',
  document: 'file',
};

export async function postToMaxChannel(
  chatId: number,
  text: string,
  format: 'markdown' | 'html' | undefined,
  media: DownloadedMedia[],
): Promise<void> {
  const attachments: Array<{ type: string; payload: { token: string } }> = [];

  for (const file of media) {
    try {
      const maxType = MEDIA_TYPE_MAP[file.type] || 'file';
      const uploadUrl = await getUploadUrl(maxType);
      const token = await pRetry(
        () => uploadMedia(uploadUrl, file.buffer, file.filename),
        {
          retries: 3,
          minTimeout: 2000,
          onFailedAttempt: (err) => {
            logger.warn(
              { attempt: err.attemptNumber, type: file.type },
              'Media upload retry',
            );
          },
        },
      );

      attachments.push({
        type: maxType,
        payload: { token },
      });
    } catch (err) {
      logger.error({ err, type: file.type, filename: file.filename }, 'Failed to upload media to Max');
    }
  }

  await sendMessage(chatId, text || '', format, attachments.length ? attachments : undefined);
}
