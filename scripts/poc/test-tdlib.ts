/**
 * Phase 0 PoC: Test TDLib + bot token for reading channel history.
 *
 * Usage:
 *   BOT_TOKEN=xxx CHANNEL_ID=xxx npx tsx scripts/poc/test-tdlib.ts
 *
 * Prerequisites:
 *   npm install tdl tdlib-addon
 *   TDLib binary must be available (brew install tdlib on macOS)
 *
 * Tests:
 * 1. Can TDLib authenticate with bot token?
 * 2. Can getChatHistory read channel posts?
 * 3. Can downloadFile handle >20MB files?
 */

async function main(): Promise<void> {
  console.log('Phase 0 PoC: TDLib + bot token approach');
  console.log('');

  // Check if tdl is available
  let tdl: any;
  try {
    tdl = await import('tdl');
  } catch {
    console.error('tdl package not installed.');
    console.error('Run: npm install tdl tdlib-addon');
    console.error('Also need TDLib binary: brew install tdlib');
    console.error('');
    console.error('Falling back to forwardMessage approach.');
    console.error('Run: npx tsx scripts/poc/test-forward-message.ts');
    process.exit(1);
  }

  const BOT_TOKEN = process.env.BOT_TOKEN;
  const CHANNEL_ID = Number(process.env.CHANNEL_ID);

  if (!BOT_TOKEN || !CHANNEL_ID) {
    console.error('Usage: BOT_TOKEN=xxx CHANNEL_ID=xxx npx tsx scripts/poc/test-tdlib.ts');
    process.exit(1);
  }

  console.log(`Channel ID: ${CHANNEL_ID}`);

  try {
    // Configure TDLib
    tdl.configure({
      verbosityLevel: 0,
    });

    const client = tdl.createClient({
      apiId: 0, // Not needed for bot auth
      apiHash: '', // Not needed for bot auth
      databaseDirectory: '_td_database_poc',
      filesDirectory: '_td_files_poc',
    });

    // Authenticate as bot
    console.log('\n=== Test 1: Bot Authentication ===');
    await client.login(() => ({
      type: 'bot',
      token: BOT_TOKEN,
    }));
    console.log('Bot authentication: SUCCESS');

    // Get chat history
    console.log('\n=== Test 2: getChatHistory ===');
    try {
      const history = await client.invoke({
        _: 'getChatHistory',
        chat_id: CHANNEL_ID,
        from_message_id: 0,
        offset: 0,
        limit: 10,
        only_local: false,
      });

      console.log(`Messages received: ${history.messages?.length || 0}`);

      if (history.messages && history.messages.length > 0) {
        console.log('getChatHistory: SUCCESS');
        console.log('\nSample messages:');
        for (const msg of history.messages.slice(0, 5)) {
          const content = msg.content;
          console.log(`  [${msg.id}] Type: ${content._}`);
          if (content._ === 'messageText') {
            console.log(`    Text: "${content.text?.text?.substring(0, 60)}..."`);
          }
          if (content._ === 'messagePhoto') {
            console.log(`    Photo with caption: "${content.caption?.text?.substring(0, 60) || ''}"`);
          }
          if (content._ === 'messageVideo') {
            const video = content.video;
            const sizeMB = ((video?.size || 0) / 1024 / 1024).toFixed(1);
            console.log(`    Video: ${video?.duration}s, ${sizeMB}MB`);
          }
        }

        // Test downloadFile for large files
        console.log('\n=== Test 3: downloadFile (>20MB) ===');
        const videoMsg = history.messages.find(
          (m: any) => m.content._ === 'messageVideo',
        );
        if (videoMsg) {
          const fileId = videoMsg.content.video.video.id;
          const fileSize = videoMsg.content.video.video.size;
          console.log(`Testing download of video (${(fileSize / 1024 / 1024).toFixed(1)}MB)...`);

          const result = await client.invoke({
            _: 'downloadFile',
            file_id: fileId,
            priority: 32,
            offset: 0,
            limit: 0,
            synchronous: true,
          });

          console.log(`Downloaded to: ${result.local?.path}`);
          console.log(`Download size: ${(result.local?.downloaded_size / 1024 / 1024).toFixed(1)}MB`);
          console.log('downloadFile: SUCCESS (no 20MB limit!)');
        } else {
          console.log('No video messages found to test download.');
        }
      } else {
        console.log('getChatHistory: FAILED (no messages returned)');
        console.log('Bot token may not have access to channel history via TDLib.');
        console.log('Falling back to forwardMessage approach.');
      }
    } catch (err: any) {
      console.error(`getChatHistory failed: ${err.message}`);
      console.log('TDLib approach does not work with bot token for this channel.');
      console.log('Use forwardMessage approach instead.');
    }

    await client.close();
  } catch (err: any) {
    console.error(`TDLib error: ${err.message}`);
    console.log('\nTDLib approach failed. Use forwardMessage approach.');
  }

  console.log('\n=== Phase 0 TDLib PoC Complete ===');
  process.exit(0);
}

main().catch((err) => {
  console.error('PoC failed:', err);
  process.exit(1);
});
