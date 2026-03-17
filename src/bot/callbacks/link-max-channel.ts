import type { Bot } from 'grammy';

export function setupLinkMaxChannelCallback(_bot: Bot): void {
  // TODO: handle Max channel linking flow
  // 1. User sends Max channel link/ID
  // 2. Bot checks access via GET /chats/{chatId}/members/me
  // 3. If no access -> instruction to add bot as admin
  // 4. If access ok -> save link
}
