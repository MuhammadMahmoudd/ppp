import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '@/lib/theme';
import { useReducedMotion } from '@/lib/settings';

// deterministic layout: [start %, top %, size, drift, duration ms, delay ms]
const SPOTS: readonly (readonly [number, number, number, number, number, number])[] = [
  [8, 12, 26, 18, 9000, 0], [78, 8, 40, 24, 11000, 800], [38, 26, 18, 14, 8000, 1500],
  [88, 40, 24, 20, 10000, 300], [14, 52, 44, 26, 12000, 1100], [60, 62, 20, 16, 9500, 600],
  [30, 80, 32, 22, 10500, 1800], [82, 84, 22, 18, 8500, 400], [52, 6, 16, 12, 9800, 2100],
];

function Heart({ spot }: { spot: (typeof SPOTS)[number] }) {
  const [x, y, size, drift, dur, delay] = spot;
  const reduce = useReducedMotion();
  const p = useSharedValue(0);
  useEffect(() => {
    if (reduce) {
      p.value = 0.5;
      return;
    }
    p.value = withDelay(delay, withRepeat(withTiming(1, { duration: dur, easing: Easing.inOut(Easing.sin) }), -1, true));
  }, [reduce, p, dur, delay]);
  const a = useAnimatedStyle(() => ({
    opacity: 0.05 + p.value * 0.07,
    transform: [{ translateY: -drift * p.value }, { scale: 0.92 + p.value * 0.16 }],
  }));
  return (
    <Animated.View style={[styles.heart, { start: `${x}%`, top: `${y}%` }, a]} pointerEvents="none">
      <Ionicons name="heart" size={size} color={colors.rose} />
    </Animated.View>
  );
}

/** Faint floating hearts behind a screen. Static when Reduce Motion is on. */
export function Ambient({ count = 7 }: { count?: number }) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {SPOTS.slice(0, count).map((s, i) => <Heart key={i} spot={s} />)}
    </View>
  );
}

const styles = StyleSheet.create({ heart: { position: 'absolute' } });
