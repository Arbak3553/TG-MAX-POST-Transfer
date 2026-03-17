import { config } from '../config.js';
import { logger } from '../logger.js';

interface QueueItem {
  migrationId: number;
  execute: () => Promise<void>;
  resolve: () => void;
  reject: (err: Error) => void;
}

const queue: QueueItem[] = [];
let running = 0;

export function getQueuePosition(migrationId: number): number {
  const idx = queue.findIndex((item) => item.migrationId === migrationId);
  return idx === -1 ? 0 : idx + 1;
}

export function getQueueLength(): number {
  return queue.length;
}

export function getRunningCount(): number {
  return running;
}

export async function enqueue(migrationId: number, execute: () => Promise<void>): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    queue.push({ migrationId, execute, resolve, reject });
    logger.info({ migrationId, position: queue.length, running }, 'Migration enqueued');
    processQueue();
  });
}

async function processQueue(): Promise<void> {
  if (running >= config.maxConcurrentMigrations || queue.length === 0) return;

  const item = queue.shift()!;
  running++;

  logger.info({ migrationId: item.migrationId, running }, 'Migration started from queue');

  try {
    await item.execute();
    item.resolve();
  } catch (err) {
    item.reject(err as Error);
  } finally {
    running--;
    processQueue();
  }
}
