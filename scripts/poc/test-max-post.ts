/**
 * Phase 0 PoC: Test posting to Max channel.
 *
 * Usage:
 *   MAX_BOT_TOKEN=xxx MAX_CHANNEL_ID=xxx npx tsx scripts/poc/test-max-post.ts
 *
 * Tests:
 * 1. Bot access to Max channel
 * 2. Send text message
 * 3. Upload and send photo
 */

const MAX_BOT_TOKEN = process.env.MAX_BOT_TOKEN;
const MAX_CHANNEL_ID = Number(process.env.MAX_CHANNEL_ID);
const BASE_URL = 'https://platform-api.max.ru';

if (!MAX_BOT_TOKEN || !MAX_CHANNEL_ID) {
  console.error('Usage: MAX_BOT_TOKEN=xxx MAX_CHANNEL_ID=xxx npx tsx scripts/poc/test-max-post.ts');
  process.exit(1);
}

async function maxRequest(method: string, path: string, query?: Record<string, string>, body?: unknown): Promise<any> {
  const url = new URL(path, BASE_URL);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      url.searchParams.set(k, v);
    }
  }

  const resp = await fetch(url.toString(), {
    method,
    headers: {
      'Authorization': MAX_BOT_TOKEN!,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const text = await resp.text();
  console.log(`  ${method} ${path} -> ${resp.status}`);

  if (!resp.ok) {
    console.error(`  Error: ${text}`);
    return null;
  }

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function main(): Promise<void> {
  console.log('Phase 0 PoC: Max API');
  console.log(`Channel ID: ${MAX_CHANNEL_ID}`);

  // Test 1: Check bot access
  console.log('\n=== Test 1: Bot Access ===');
  const me = await maxRequest('GET', `/chats/${MAX_CHANNEL_ID}/members/me`);
  if (me) {
    console.log(`Bot has access. Permissions: ${JSON.stringify(me.permissions || [])}`);
  } else {
    console.error('Bot does NOT have access to this channel.');
    console.error('Add the bot as admin in the Max channel.');
    process.exit(1);
  }

  // Test 2: Get channel info
  console.log('\n=== Test 2: Channel Info ===');
  const chatInfo = await maxRequest('GET', `/chats/${MAX_CHANNEL_ID}`);
  if (chatInfo) {
    console.log(`Title: ${chatInfo.title}`);
    console.log(`Type: ${chatInfo.type}`);
  }

  // Test 3: Send text message
  console.log('\n=== Test 3: Send Text ===');
  const textResult = await maxRequest('POST', '/messages', { chat_id: MAX_CHANNEL_ID.toString() }, {
    text: 'Test message from TG-MAX-POST-Transfer PoC',
  });
  if (textResult) {
    console.log('Text message sent successfully');
  }

  // Test 4: Upload image
  console.log('\n=== Test 4: Upload Image ===');
  const uploadUrl = await maxRequest('POST', '/uploads', { type: 'image' });
  if (uploadUrl?.url) {
    console.log(`Upload URL: ${uploadUrl.url}`);

    // Create a small test image (1x1 red pixel PNG)
    const pngBytes = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==',
      'base64',
    );

    const formData = new FormData();
    formData.append('data', new Blob([new Uint8Array(pngBytes)]), 'test.png');

    const uploadResp = await fetch(uploadUrl.url, { method: 'POST', body: formData });
    const uploadResult = await uploadResp.json() as Record<string, any>;
    console.log(`Upload response: ${JSON.stringify(uploadResult)}`);

    // Extract token
    let token: string | undefined;
    if (uploadResult.token) {
      token = uploadResult.token;
    } else if (uploadResult.photos) {
      token = Object.values(uploadResult.photos as Record<string, { token: string }>)[0]?.token;
    }

    if (token) {
      console.log(`Token: ${token}`);

      // Test 5: Send message with image
      console.log('\n=== Test 5: Send Image Message ===');
      const imgResult = await maxRequest('POST', '/messages', { chat_id: MAX_CHANNEL_ID.toString() }, {
        text: 'Test image from PoC',
        attachments: [{ type: 'image', payload: { token } }],
      });
      if (imgResult) {
        console.log('Image message sent successfully');
      }
    } else {
      console.error('No token in upload response');
    }
  }

  console.log('\n=== Phase 0 Max PoC Complete ===');
  process.exit(0);
}

main().catch((err) => {
  console.error('PoC failed:', err);
  process.exit(1);
});
