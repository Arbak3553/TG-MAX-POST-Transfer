import { config } from '../config.js';
import { logger } from '../logger.js';
import type { MaxUploadResponse } from '../types/index.js';

const BASE_URL = config.maxApiUrl;

interface RequestOptions {
  method: string;
  path: string;
  body?: unknown;
  query?: Record<string, string>;
}

async function request<T>(options: RequestOptions): Promise<T> {
  const url = new URL(options.path, BASE_URL);
  if (options.query) {
    for (const [key, value] of Object.entries(options.query)) {
      url.searchParams.set(key, value);
    }
  }

  const response = await fetch(url.toString(), {
    method: options.method,
    headers: {
      'Authorization': config.maxBotToken,
      'Content-Type': 'application/json',
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  if (response.status === 429) {
    const retryAfter = parseInt(response.headers.get('retry-after') || '1', 10);
    logger.warn({ retryAfter }, 'Max API rate limited, waiting');
    await new Promise((r) => setTimeout(r, retryAfter * 1000));
    return request(options); // retry
  }

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Max API error ${response.status}: ${text}`);
  }

  return response.json() as Promise<T>;
}

// Send message to a Max channel
export async function sendMessage(
  chatId: number,
  text: string,
  format?: 'markdown' | 'html',
  attachments?: Array<{ type: string; payload: { token: string } }>,
): Promise<unknown> {
  const body: Record<string, unknown> = {
    text,
  };
  if (format) body.format = format;
  if (attachments?.length) body.attachments = attachments;

  return request({
    method: 'POST',
    path: '/messages',
    query: { chat_id: chatId.toString() },
    body,
  });
}

// Get upload URL for media
export async function getUploadUrl(
  type: 'image' | 'video' | 'audio' | 'file',
): Promise<string> {
  const result = await request<MaxUploadResponse>({
    method: 'POST',
    path: '/uploads',
    query: { type },
  });
  return result.url;
}

// Upload binary data to the received URL
export async function uploadMedia(
  uploadUrl: string,
  buffer: Buffer,
  filename: string,
): Promise<string> {
  const formData = new FormData();
  const blob = new Blob([new Uint8Array(buffer)]);
  formData.append('data', blob, filename);

  const response = await fetch(uploadUrl, {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Max upload error ${response.status}: ${text}`);
  }

  const result = await response.json() as Record<string, unknown>;

  // Extract token from response (varies by media type)
  const token =
    (result as { token?: string }).token ||
    ((result as { photos?: Record<string, unknown> }).photos &&
      Object.values((result as { photos: Record<string, { token: string }> }).photos)[0]?.token);

  if (!token) {
    throw new Error('No token in upload response');
  }

  return token as string;
}

// Check if bot has access to a Max channel
export async function checkBotAccess(chatId: number): Promise<boolean> {
  try {
    await request({
      method: 'GET',
      path: `/chats/${chatId}/members/me`,
    });
    return true;
  } catch {
    return false;
  }
}

// Get chat info
export async function getChatInfo(
  chatId: number,
): Promise<{ title: string; type: string } | null> {
  try {
    return await request({
      method: 'GET',
      path: `/chats/${chatId}`,
    });
  } catch {
    return null;
  }
}
