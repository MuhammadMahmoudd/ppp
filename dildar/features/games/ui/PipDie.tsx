import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { springs } from '@/lib/theme';
import { useReducedMotion } from '@/lib/settings';

// which of the 9 grid spots carry a pip
const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

/** A six-sided die that tumbles through random faces whenever `rollKey` changes, then lands on `n`. */
export function PipDie({ n, rollKey, size = 52, ms = 480 }: { n: number; rollKey: string; size?: number; ms?: number }) {
  const reduce = useReducedMotion();
  const [face, setFace] = useState(n);
  const spin = useSharedValue(0);
  const pop = useSharedValue(1);
  const first = React.useRef(rollKey);
  useEffect(() => {
    if (first.current === rollKey || reduce) {
      setFace(n);
      return;
    }
    first.current = rollKey;
    const tumble = setInterval(() => setFace(1 + Math.floor(Math.random() * 6)), 70);
    spin.value = 0;
    spin.value = withTiming(360, { duration: ms });
    pop.value = withSequence(withTiming(1.18, { duration: ms * 0.5 }), withSpring(1, springs.bouncy));
    const land = setTimeout(() => {
      clearInterval(tumble);
      setFace(n);
    }, ms);
    return () => {
      clearInterval(tumble);
      clearTimeout(land);
    };
  }, [rollKey, n, ms, reduce, spin, pop]);
  const st = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value}deg` }, { scale: pop.value }] }));
  const pip = size * 0.17;
  return (
    <Animated.View style={[styles.die, { width: size, height: size, borderRadius: size * 0.24, padding: size * 0.13 }, st]}>
      {Array.from({ length: 9 }, (_, i) => (
        <View key={i} style={styles.spot}>
          {PIPS[face]?.includes(i) ? <View style={{ width: pip, height: pip, borderRadius: pip / 2, backgroundColor: face === 1 ? '#C9184A' : '#2B1218' }} /> : null}
        </View>
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  die: { flexDirection: 'row', flexWrap: 'wrap', backgroundColor: '#F7EEF0', shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 6, shadowOffset: { width: 0, height: 3 } },
  spot: { width: '33.33%', height: '33.33%', alignItems: 'center', justifyContent: 'center' },
});
