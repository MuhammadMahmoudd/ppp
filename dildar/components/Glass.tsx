import React from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { colors, radius, space } from '@/lib/theme';

/** Soft glass card: blur, faint fill, hairline border and a top highlight. */
export function Glass({ children, style, padded = true, intensity = 30 }: { children?: React.ReactNode; style?: StyleProp<ViewStyle>; padded?: boolean; intensity?: number }) {
  return (
    <View style={[styles.wrap, style]}>
      <BlurView intensity={intensity} tint="dark" style={StyleSheet.absoluteFill} />
      <View style={[styles.tint, padded && styles.pad]}>{children}</View>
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
  tint: { backgroundColor: colors.surface },
  pad: { padding: space.lg },
});
