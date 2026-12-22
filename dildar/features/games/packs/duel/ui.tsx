/** Small shared UI pieces for the duel pack. */
import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withSpring, ZoomIn } from 'react-native-reanimated';
import { Button } from '@/components/Button';
import { Glass } from '@/components/Glass';
import { Txt } from '@/components/Txt';
import { colors, radius, space, springs } from '@/lib/theme';
import { haptic } from '@/lib/haptics';
import { tpl, usePackText } from '../../packText';

export const commonText = {
  ckb: {
    you: 'تۆ',
    waiting: 'چاوەڕێی {name} دەکەین…',
    start: 'دەستپێبکە',
    rematch: 'دووبارە یاری بکەین',
    youWin: 'تۆ بردتەوە! 🎉',
    theyWin: '{name} بردیەوە',
    draw: 'یەکسان بوون 🤝',
    viewOnly: 'تەنها بینین',
    stuck: 'ئەگەر {name} نەماوە، بەردەوام بە',
    go: 'بڕۆ!',
  },
  en: {
    you: 'You',
    waiting: 'Waiting for {name}…',
    start: 'Start',
    rematch: 'Play again',
    youWin: 'You win! 🎉',
    theyWin: '{name} wins',
    draw: "It's a draw 🤝",
    viewOnly: 'View only',
    stuck: 'If {name} is gone, carry on',
    go: 'Go!',
  },
};

export function useCommon() {
  return usePackText(commonText);
}

/** Re-renders every `ms` with the current time. Pass ms = 0 to stop. */
export function useNow(ms = 250): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!ms) return;
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** Keyboard shortcuts on the web build (no-op on phones). Always sees the latest handler. */
export function useKeys(handler: (e: KeyboardEvent) => void, enabled = true): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (Platform.OS !== 'web' || !enabled || typeof window === 'undefined') return;
    const fn = (e: KeyboardEvent) => ref.current(e);
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  }, [enabled]);
}

/** Calls `send(value)` at most every `everyMs`, always delivering the newest value (trailing). */
export function useThrottled<T>(send: (v: T) => void, everyMs: number): (v: T) => void {
  const last = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<{ v: T } | null>(null);
  const sendRef = useRef(send);
  sendRef.current = send;
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return (v: T) => {
    const wait = last.current + everyMs - Date.now();
    if (wait <= 0) {
      last.current = Date.now();
      pending.current = null;
      sendRef.current(v);
      return;
    }
    pending.current = { v };
    if (!timer.current) {
      timer.current = setTimeout(() => {
        timer.current = null;
        const p = pending.current;
        pending.current = null;
        if (p) {
          last.current = Date.now();
          sendRef.current(p.v);
        }
      }, wait);
    }
  };
}

/** Result card: who won + rematch. */
export function ResultCard({ winner, me, partnerName, children, onRematch, readOnly }: { winner: string | 'draw' | null; me: string; partnerName: string; children?: React.ReactNode; onRematch?: () => void; readOnly?: boolean }) {
  const c = useCommon();
  const title = winner === 'draw' || winner === null ? c.draw : winner === me ? c.youWin : tpl(c.theyWin, { name: partnerName });
  return (
    <Animated.View entering={ZoomIn.springify().damping(12)}>
      <Glass style={styles.result}>
        <Txt variant="title" center color={winner === me ? colors.rose : colors.text}>{title}</Txt>
        {children}
        {onRematch && !readOnly ? <Button title={c.rematch} onPress={() => { haptic.success(); onRematch(); }} style={styles.full} /> : null}
      </Glass>
    </Animated.View>
  );
}

export function Waiting({ name }: { name: string }) {
  const c = useCommon();
  return (
    <Animated.View entering={FadeIn}>
      <Txt variant="small" muted center>{tpl(c.waiting, { name })}</Txt>
    </Animated.View>
  );
}

/** Thin animated bar for live progress of a player. */
export function Bar({ pct, color = colors.accent, label, value }: { pct: number; color?: string; label: string; value?: string }) {
  const w = useSharedValue(0);
  useEffect(() => { w.value = withSpring(Math.max(0, Math.min(100, pct)), springs.soft); }, [pct, w]);
  const st = useAnimatedStyle(() => ({ width: `${w.value}%` }));
  return (
    <View style={styles.barRow}>
      <View style={styles.barHead}>
        <Txt variant="small" numberOfLines={1} style={styles.flex}>{label}</Txt>
        <Txt variant="small" muted>{value ?? `${Math.round(pct)}%`}</Txt>
      </View>
      <View style={styles.barTrack}>
        <Animated.View style={[styles.barFill, { backgroundColor: color }, st]} />
      </View>
    </View>
  );
}

/** Left-to-right text that stays LTR inside an RTL app (numbers, math, English words). */
export const ltr = { writingDirection: 'ltr' as const, textAlign: 'center' as const };

export function fmtMs(ms: number): string {
  return `${ms} ms`;
}

const styles = StyleSheet.create({
  result: { alignItems: 'center', gap: space.md },
  full: { alignSelf: 'stretch' },
  flex: { flex: 1 },
  barRow: { gap: 4 },
  barHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  barTrack: { height: 8, borderRadius: radius.pill, backgroundColor: colors.surface, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: radius.pill },
});
