import type { Bot } from 'grammy';
import { logger } from '../logger.js';

const MAX_FILE_SIZE = 20 * 1024 * 1024; // 20MB Bot API limit

export interface DownloadedMedia {
  buffer: Buffer;
  filename: string;
  mimeType: string;
  type: 'photo' | 'video' | 'document' | 'audio' | 'voice';
}

export async function downloadMedia(
  bot: Bot,
  fileId: string,
  type: DownloadedMedia['type'],
  fileSize?: number,
): Promise<DownloadedMedia | null> {
  // Check size limit before downloading
  if (fileSize && fileSize > MAX_FILE_SIZE) {
    logger.warn({ fileId, fileSize, type }, 'File exceeds 20MB limit, skipping');
    return null;
  }

  try {
    const file = await bot.api.getFile(fileId);

    if (!file.file_path) {
      logger.warn({ fileId }, 'No file_path returned');
      return null;
    }

    // Check actual file size
    if (file.file_size && file.file_size > MAX_FILE_SIZE) {
      logger.warn({ fileId, fileSize: file.file_size, type }, 'File exceeds 20MB limit, skipping');
      return null;
    }

    const url = `https://api.telegram.org/file/bot${bot.token}/${file.file_path}`;
    const response = await fetch(url);

    if (!response.ok) {
      logger.error({ fileId, status: response.status }, 'Failed to download file');
      return null;
    }

    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const filename = file.file_path.split('/').pop() || 'file';
    const mimeType = response.headers.get('content-type') || 'application/octet-stream';

    return { buffer, filename, mimeType, type };
  } catch (err) {
    logger.error({ err, fileId }, 'Error downloading media');
    return null;
  }
}
