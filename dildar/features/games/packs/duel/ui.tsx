/** Small shared UI pieces for the duel pack. */
import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Txt } from '@/components/Txt';
import { colors, radius, space } from '@/lib/theme';
import { tpl, usePackText } from '../../packText';
import { outcomeOf, useRoomResult } from '../../shell/roomUi';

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

/** End of a match: hands the outcome to the room's result card. Draws nothing itself. */
export function ResultCard({ winner, me, notes, onRematch, readOnly }: { winner: string | 'draw' | null; me: string; notes?: string[]; onRematch?: () => void; readOnly?: boolean }) {
  useRoomResult(outcomeOf(winner ?? 'draw', me), { notes, delayMs: 900, rematch: readOnly ? undefined : onRematch });
  return null;
}

export function Waiting({ name }: { name: string }) {
  const c = useCommon();
  return (
    <Animated.View entering={FadeIn}>
      <Txt variant="small" muted center>{tpl(c.waiting, { name })}</Txt>
    </Animated.View>
  );
}

/** Slim live progress of both players, side by side. */
export function Progress({ mine, theirs, name }: { mine: number; theirs: number; name: string }) {
  const c = useCommon();
  return (
    <View style={styles.progress}>
      <Bar pct={mine} label={c.you} color={colors.rose} />
      <Bar pct={theirs} label={name} color={colors.ice} />
    </View>
  );
}

function Bar({ pct, color, label }: { pct: number; color: string; label: string }) {
  const w = useSharedValue(0);
  useEffect(() => { w.value = withTiming(Math.max(0, Math.min(100, pct)), { duration: 350 }); }, [pct, w]);
  const st = useAnimatedStyle(() => ({ width: `${w.value}%` }));
  return (
    <View style={styles.flex} accessibilityLabel={`${label} ${Math.round(pct)}%`}>
      <View style={styles.barHead}>
        <Txt variant="tiny" muted numberOfLines={1} style={styles.flex}>{label}</Txt>
        <Txt variant="tiny" muted>{`${Math.round(pct)}%`}</Txt>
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
  flex: { flex: 1 },
  progress: { flexDirection: 'row', gap: space.lg },
  barHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  barTrack: { height: 6, borderRadius: radius.pill, backgroundColor: colors.surface, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: radius.pill },
});
