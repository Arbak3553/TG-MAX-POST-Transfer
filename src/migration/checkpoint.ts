import { updateMigrationCheckpoint } from '../db/queries.js';
import { logger } from '../logger.js';

/**
 * Saves migration progress checkpoint to database.
 * Allows resume from last successful point after crashes.
 */
export async function saveCheckpoint(
  migrationId: number,
  lastMessageId: number,
  migratedPosts: number,
  skippedPosts: number,
): Promise<void> {
  await updateMigrationCheckpoint(migrationId, lastMessageId, migratedPosts, skippedPosts);
  logger.debug({ migrationId, lastMessageId, migratedPosts }, 'Checkpoint saved');
}
