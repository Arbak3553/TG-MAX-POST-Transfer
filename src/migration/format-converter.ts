/**
 * Converts Telegram entities to Max-compatible markdown/HTML.
 *
 * IMPORTANT: TG entities use offset/length in UTF-16 code units (not characters!).
 * Use @grammyjs/entity for correct parsing.
 */

// TODO: implement with @grammyjs/entity after Phase 0
// For now, a basic pass-through

export function convertTgToMaxFormat(
  text: string,
  _entities: unknown[] | null,
): { text: string; format: 'markdown' | undefined } {
  // TODO: proper entity conversion using @grammyjs/entity
  // - Bold, italic, code, pre, links, mentions, hashtags
  // - Nested entities (bold inside italic)
  // - Max text limit: 4000 chars -> split if longer
  return { text, format: undefined };
}

export function splitLongText(text: string, maxLength = 4000): string[] {
  if (text.length <= maxLength) return [text];

  const parts: string[] = [];
  let remaining = text;

  while (remaining.length > 0) {
    if (remaining.length <= maxLength) {
      parts.push(remaining);
      break;
    }

    // Try to split at newline
    let splitAt = remaining.lastIndexOf('\n', maxLength);
    if (splitAt < maxLength * 0.5) {
      // No good newline, split at space
      splitAt = remaining.lastIndexOf(' ', maxLength);
    }
    if (splitAt < maxLength * 0.5) {
      // No good split point, force split
      splitAt = maxLength;
    }

    parts.push(remaining.slice(0, splitAt));
    remaining = remaining.slice(splitAt).trimStart();
  }

  return parts;
}
