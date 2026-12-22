import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Ambient } from '@/components/Ambient';
import { Button } from '@/components/Button';
import { Txt } from '@/components/Txt';
import { colors, gradients, space } from '@/lib/theme';
import { useStrings } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import { useReducedMotion } from '@/lib/settings';
import { unlock } from './lockStore';

export function LockScreen() {
  const s = useStrings();
  const [failed, setFailed] = useState(false);
  const reduce = useReducedMotion();
  const beat = useSharedValue(1);
  useEffect(() => {
    if (reduce) return;
    beat.value = withRepeat(withSequence(withTiming(1.08, { duration: 650, easing: Easing.out(Easing.quad) }), withTiming(1, { duration: 950, easing: Easing.inOut(Easing.quad) })), -1);
  }, [reduce, beat]);
  const beatStyle = useAnimatedStyle(() => ({ transform: [{ scale: beat.value }] }));
  const tryUnlock = async () => {
    const ok = await unlock();
    if (ok) haptic.success();
    else {
      haptic.error();
      setFailed(true);
    }
  };
  useEffect(() => {
    tryUnlock();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Animated.View entering={FadeIn.duration(120)} exiting={FadeOut.duration(220)} style={[StyleSheet.absoluteFill, styles.root]}>
      <LinearGradient colors={gradients.night} style={StyleSheet.absoluteFill} />
      <Ambient count={8} />
      <View style={styles.center}>
        <Animated.View style={beatStyle}>
          <LinearGradient colors={gradients.accent} style={styles.logo}>
            <Ionicons name="heart" size={44} color={colors.text} />
          </LinearGradient>
        </Animated.View>
        <Txt variant="title" center>{s.lock.title}</Txt>
        {failed && <Txt muted center accessibilityRole="alert">{s.lock.failed}</Txt>}
      </View>
      <View style={styles.bottom}>
        <Button title={s.lock.unlock} onPress={tryUnlock} icon={<Ionicons name="scan-outline" size={20} color={colors.text} />} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { zIndex: 1000, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg },
  logo: { width: 96, height: 96, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  bottom: { padding: space.xl, paddingBottom: 56 },
});
