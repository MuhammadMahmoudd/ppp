import React from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { colors, radius, space } from '@/lib/theme';

/** these describe the content, so they belong to the inner view that holds it */
const INNER = [
  'flexDirection', 'flexWrap', 'alignItems', 'alignContent', 'justifyContent', 'gap', 'rowGap', 'columnGap',
  'padding', 'paddingHorizontal', 'paddingVertical', 'paddingTop', 'paddingBottom', 'paddingStart', 'paddingEnd', 'paddingLeft', 'paddingRight',
] as const;

/** Soft glass card: blur, faint fill, hairline border and a top highlight. */
export function Glass({ children, style, padded = true, intensity = 30 }: { children?: React.ReactNode; style?: StyleProp<ViewStyle>; padded?: boolean; intensity?: number }) {
  const outer = { ...(StyleSheet.flatten(style) ?? {}) } as Record<string, unknown>;
  const inner: Record<string, unknown> = {};
  for (const k of INNER) {
    if (outer[k] === undefined) continue;
    inner[k] = outer[k];
    delete outer[k];
  }
  return (
    <View style={[styles.wrap, outer as ViewStyle]}>
      <BlurView intensity={intensity} tint="dark" style={StyleSheet.absoluteFill} />
      <View style={[styles.content, padded && styles.pad, inner as ViewStyle]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: radius.xl,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    borderTopColor: 'rgba(255,255,255,0.16)',
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 10px 30px rgba(0,0,0,0.28)' } as object) : {}),
  },
  content: { flexGrow: 1, backgroundColor: colors.surface },
  pad: { padding: space.lg },
});
