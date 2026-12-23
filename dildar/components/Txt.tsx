import React from 'react';
import { Text, type TextProps, StyleSheet } from 'react-native';
import { colors, type as typo } from '@/lib/theme';
import { localizeDigits } from '@/lib/i18n';
import { useSettings } from '@/lib/settings';

type Variant = keyof typeof typo;
export type TxtProps = TextProps & { variant?: Variant; color?: string; center?: boolean; muted?: boolean };

const ARABIC = /[\u0600-\u06FF]/g;
const LATIN = /[A-Za-z]/g;
/** "Sima هەڵدەبژێرێت…" is a Kurdish sentence even though it starts with a Latin name: mark it right-to-left */
function direct(t: string): string {
  if (!/^[^\u0600-\u06FFA-Za-z]*[A-Za-z]/.test(t)) return t;
  return (t.match(ARABIC)?.length ?? 0) > (t.match(LATIN)?.length ?? 0) ? `\u200F${t}` : t;
}

/** Text with the Kurdish font, direction-aware alignment and localized digits. */
export function Txt({ variant = 'body', color, center, muted, style, children, ...rest }: TxtProps) {
  const { kurdishNumerals } = useSettings();
  const content = typeof children === 'string' ? direct(localizeDigits(children, kurdishNumerals)) : children;
  return (
    <Text
      maxFontSizeMultiplier={1.4}
      {...rest}
      style={[
        typo[variant],
        styles.base,
        { color: color ?? (muted ? colors.textMuted : colors.text) },
        center && styles.center,
        style,
      ]}
    >
      {content}
    </Text>
  );
}

const styles = StyleSheet.create({
  base: { writingDirection: 'auto', textAlign: 'auto' },
  center: { textAlign: 'center' },
});
