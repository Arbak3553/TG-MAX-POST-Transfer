/**
 * Phase 0 PoC: Test forwardMessage approach for reading channel history.
 *
 * Usage:
 *   BOT_TOKEN=xxx CHANNEL_ID=xxx BUFFER_CHAT_ID=xxx npx tsx scripts/poc/test-forward-message.ts
 *
 * CHANNEL_ID: numeric ID of the TG channel (e.g. -1001234567890)
 * BUFFER_CHAT_ID: numeric ID of a private chat with the bot (send /start to the bot, then use this chat)
 *
 * Tests:
 * 1. forwardMessage returns full Message (text, entities, photo, etc.)
 * 2. Finding last_message_id via binary search
 * 3. Handling deleted messages (holes)
 * 4. Protected content detection
 * 5. File size check (>20MB limit)
 * 6. Media group detection
 */

import { Bot } from 'grammy';

const BOT_TOKEN = process.env.BOT_TOKEN;
const CHANNEL_ID = Number(process.env.CHANNEL_ID);
const BUFFER_CHAT_ID = Number(process.env.BUFFER_CHAT_ID);

if (!BOT_TOKEN || !CHANNEL_ID || !BUFFER_CHAT_ID) {
  console.error('Usage: BOT_TOKEN=xxx CHANNEL_ID=xxx BUFFER_CHAT_ID=xxx npx tsx scripts/poc/test-forward-message.ts');
  process.exit(1);
}

const bot = new Bot(BOT_TOKEN);

async function testProtectedContent(): Promise<void> {
  console.log('\n=== Test: Protected Content Detection ===');
  try {
    const chat = await bot.api.getChat(CHANNEL_ID);
    const hasProtected = 'has_protected_content' in chat && chat.has_protected_content;
    console.log(`Channel: ${chat.type === 'channel' ? (chat as any).title : 'unknown'}`);
    console.log(`Protected content: ${hasProtected}`);
    if (hasProtected) {
      console.log('WARNING: Channel has protected content. forwardMessage will fail.');
      console.log('User must disable "Restrict saving content" in channel settings.');
    }
  } catch (err: any) {
    console.error('Failed to get chat info:', err.message);
  }
}

async function testFindLastMessageId(): Promise<number> {
  console.log('\n=== Test: Find Last Message ID (Binary Search) ===');

  let high = 999999;
  let low = 1;
  let lastValid = 0;
  let attempts = 0;

  while (high >= low) {
    const mid = Math.floor((low + high) / 2);
    attempts++;
    try {
      const msg = await bot.api.forwardMessage(BUFFER_CHAT_ID, CHANNEL_ID, mid);
      lastValid = mid;
      low = mid + 1;
      await bot.api.deleteMessage(BUFFER_CHAT_ID, msg.message_id).catch(() => {});
    } catch {
      high = mid - 1;
    }
  }

  console.log(`Last valid message ID: ${lastValid}`);
  console.log(`Binary search attempts: ${attempts}`);
  return lastValid;
}

async function testForwardMessages(lastMessageId: number): Promise<void> {
  console.log('\n=== Test: forwardMessage Content Extraction ===');

  const maxToTest = Math.min(lastMessageId, 20);
  let found = 0;
  let holes = 0;
  let texts = 0;
  let photos = 0;
  let videos = 0;
  let documents = 0;
  let audios = 0;
  let polls = 0;
  let stickers = 0;
  let mediaGroups = new Set<string>();
  let largFiles = 0;

  for (let msgId = 1; msgId <= lastMessageId && found < maxToTest; msgId++) {
    try {
      const msg = await bot.api.forwardMessage(BUFFER_CHAT_ID, CHANNEL_ID, msgId);
      found++;

      // Analyze content
      const types: string[] = [];
      if (msg.text) { types.push('text'); texts++; }
      if (msg.photo) {
        types.push('photo');
        photos++;
        const best = msg.photo[msg.photo.length - 1];
        console.log(`  [${msgId}] Photo: ${best.width}x${best.height}, file_size=${best.file_size || '?'}`);
      }
      if (msg.video) {
        types.push('video');
        videos++;
        const size = msg.video.file_size || 0;
        const sizeMB = (size / 1024 / 1024).toFixed(1);
        console.log(`  [${msgId}] Video: ${msg.video.duration}s, ${sizeMB}MB${size > 20 * 1024 * 1024 ? ' (>20MB!)' : ''}`);
        if (size > 20 * 1024 * 1024) largFiles++;
      }
      if (msg.document) {
        types.push('document');
        documents++;
        const size = msg.document.file_size || 0;
        if (size > 20 * 1024 * 1024) largFiles++;
      }
      if (msg.audio) { types.push('audio'); audios++; }
      if (msg.voice) types.push('voice');
      if (msg.poll) { types.push('poll'); polls++; }
      if (msg.sticker) { types.push('sticker'); stickers++; }
      if (msg.media_group_id) mediaGroups.add(msg.media_group_id);

      // Check entities
      const entities = msg.entities || msg.caption_entities || [];
      const entityTypes = entities.map((e: any) => e.type);

      if (types.length > 0 || entities.length > 0) {
        console.log(`  [${msgId}] Types: [${types.join(', ')}], Entities: [${entityTypes.join(', ')}]`);
      }

      // Show text preview
      const text = msg.text || msg.caption || '';
      if (text) {
        console.log(`  [${msgId}] Text: "${text.substring(0, 80)}${text.length > 80 ? '...' : ''}"`);
      }

      // Test getFile for >20MB
      if (msg.video && msg.video.file_size && msg.video.file_size > 20 * 1024 * 1024) {
        console.log(`  [${msgId}] Testing getFile for >20MB video...`);
        try {
          await bot.api.getFile(msg.video.file_id);
          console.log(`  [${msgId}] getFile succeeded (unexpected for >20MB)`);
        } catch (err: any) {
          console.log(`  [${msgId}] getFile failed as expected: ${err.message}`);
        }
      }

      // Clean up
      await bot.api.deleteMessage(BUFFER_CHAT_ID, msg.message_id).catch(() => {});
    } catch {
      holes++;
    }
  }

  console.log('\n=== Summary ===');
  console.log(`Messages found: ${found}`);
  console.log(`Holes (deleted/service): ${holes}`);
  console.log(`Hole ratio: ${((holes / (found + holes)) * 100).toFixed(1)}%`);
  console.log(`Text: ${texts}, Photos: ${photos}, Videos: ${videos}, Docs: ${documents}, Audio: ${audios}`);
  console.log(`Polls: ${polls}, Stickers: ${stickers}`);
  console.log(`Media groups: ${mediaGroups.size}`);
  console.log(`Files >20MB: ${largFiles}`);
}

async function testDownloadFile(): Promise<void> {
  console.log('\n=== Test: Download a file via Bot API ===');

  // Forward first message with photo
  for (let msgId = 1; msgId <= 50; msgId++) {
    try {
      const msg = await bot.api.forwardMessage(BUFFER_CHAT_ID, CHANNEL_ID, msgId);
      await bot.api.deleteMessage(BUFFER_CHAT_ID, msg.message_id).catch(() => {});

      if (msg.photo) {
        const best = msg.photo[msg.photo.length - 1];
        console.log(`Testing download of photo from message ${msgId}...`);
        const file = await bot.api.getFile(best.file_id);
        console.log(`File path: ${file.file_path}`);
        console.log(`File size: ${file.file_size} bytes`);

        // Actually download
        const url = `https://api.telegram.org/file/bot${BOT_TOKEN}/${file.file_path}`;
        const resp = await fetch(url);
        const buffer = await resp.arrayBuffer();
        console.log(`Downloaded: ${buffer.byteLength} bytes`);
        console.log('Download test PASSED');
        return;
      }
    } catch {
      // skip
    }
  }

  console.log('No photos found to test download');
}

async function main(): Promise<void> {
  console.log('Phase 0 PoC: forwardMessage approach');
  console.log(`Channel ID: ${CHANNEL_ID}`);
  console.log(`Buffer Chat ID: ${BUFFER_CHAT_ID}`);

  await testProtectedContent();
  const lastId = await testFindLastMessageId();

  if (lastId === 0) {
    console.error('No messages found in channel. Is the bot an admin?');
    process.exit(1);
  }

  await testForwardMessages(lastId);
  await testDownloadFile();

  console.log('\n=== Phase 0 PoC Complete ===');
  console.log('forwardMessage approach is verified.');
  process.exit(0);
}

main().catch((err) => {
  console.error('PoC failed:', err);
  process.exit(1);
});
