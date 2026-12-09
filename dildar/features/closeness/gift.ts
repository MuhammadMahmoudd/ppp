/** A "gift" is a locked letter whose title starts with 🎁, opened from a button on the partner's home screen. */
export const GIFT_PREFIX = '🎁';
export const isGiftTitle = (t: string | null | undefined): boolean => !!t && t.trim().startsWith(GIFT_PREFIX);
export const withGiftPrefix = (t: string): string => (isGiftTitle(t) ? t.trim() : `${GIFT_PREFIX} ${t.trim()}`);
