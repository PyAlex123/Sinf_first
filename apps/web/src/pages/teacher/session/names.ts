/** Small text helpers of the lesson panel (STAGE7 R5). */

/** The author writes stage titles in lower case ("теоретическая часть"); a heading starts with a capital. */
export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "Алиев Тимур" → "Алиев Т.": a two-column list of twenty names fits the side panel. */
export function shortName(full: string): string {
  const [last, first] = full.trim().split(/\s+/, 2);
  if (!last) return full;
  return first ? `${last} ${first.charAt(0)}.` : last;
}

/**
 * "Каримова Мадина" → "Мадина Каримова": the circle with initials reads "МК", as the child sees it
 * on their own screen (Join, NamePicker) — the lists here keep the register's "surname first".
 */
export function faceName(full: string): string {
  const [last, first] = full.trim().split(/\s+/, 2);
  return last && first ? `${first} ${last}` : full;
}
