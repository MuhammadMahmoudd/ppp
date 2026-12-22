import { useSettings } from '@/lib/settings';
import type { Locale } from '@/lib/settings';

export type Localized = { ckb: string; en: string };

/** Picks the text for the active language. */
export const localized = (l: Localized, locale: Locale): string => (locale === 'en' ? l.en : l.ckb);

/**
 * For pack code: `const t = usePackText({ ckb: {...}, en: {...} })`.
 * Both languages must have the same shape (TypeScript enforces it).
 */
export function usePackText<T>(texts: { ckb: T; en: T }): T {
  const { locale } = useSettings();
  return locale === 'en' ? texts.en : texts.ckb;
}

/** Replaces {name} placeholders. */
export function tpl(text: string, vars: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? `{${k}}`));
}
