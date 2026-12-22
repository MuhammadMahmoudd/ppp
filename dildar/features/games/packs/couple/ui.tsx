/** Small UI pieces shared by the couple-pack rooms. */
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Pressy } from '@/components/Pressy';
import { Txt } from '@/components/Txt';
import { colors, radius, space } from '@/lib/theme';
import { loadSecret } from '../../secrets';

/** A clock that ticks while `active` (for countdowns). */
export function useNow(active: boolean, ms = 500): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [active, ms]);
  return now;
}

/** true once `active` has been true for `afterMs` (used to offer "skip" when the partner is gone). */
export function useWaitedLong(active: boolean, afterMs = 45_000): boolean {
  const [long, setLong] = useState(false);
  useEffect(() => {
    setLong(false);
    if (!active) return;
    const id = setTimeout(() => setLong(true), afterMs);
    return () => clearTimeout(id);
  }, [active, afterMs]);
  return long;
}

/** Loads a locally stored secret for a slot; `set` updates it right after saving. */
export function useSecret<T>(sessionId: string, slot: string): [T | null, (v: T | null) => void] {
  const [v, setV] = useState<T | null>(null);
  useEffect(() => {
    let live = true;
    setV(null);
    if (slot) loadSecret<T>(sessionId, slot).then((x) => live && setV(x));
    return () => {
      live = false;
    };
  }, [sessionId, slot]);
  return [v, setV];
}

/** Re-runs an effect later when a send failed. Returns a counter to put in the deps. */
export function useRetryTick(): [number, () => void] {
  const [n, setN] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  return [
    n,
    () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setN((x) => x + 1), 2500);
    },
  ];
}

export function Waiting({ text }: { text: string }) {
  return (
    <Animated.View entering={FadeIn} style={styles.waiting}>
      <ActivityIndicator color={colors.rose} size="small" />
      <Txt variant="small" muted center style={styles.waitText}>{text}</Txt>
    </Animated.View>
  );
}

export type OptionState = 'idle' | 'selected' | 'hit' | 'miss';
export function OptionBtn({ label, state = 'idle', onPress, disabled, badge }: { label: string; state?: OptionState; onPress?: () => void; disabled?: boolean; badge?: string }) {
  return (
    <Pressy
      onPress={onPress}
      disabled={disabled}
      hapticStyle="select"
      accessibilityState={{ selected: state === 'selected', disabled: !!disabled }}
      style={[styles.opt, state === 'selected' && styles.optSel, state === 'hit' && styles.optHit, state === 'miss' && styles.optMiss]}
    >
      <Txt variant="body" style={styles.optText}>{label}</Txt>
      {badge ? <Txt variant="body">{badge}</Txt> : null}
    </Pressy>
  );
}

export function Chip({ label, active, onPress, disabled }: { label: string; active: boolean; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressy onPress={onPress} disabled={disabled} hapticStyle="select" style={[styles.chip, active && styles.chipOn]}>
      <Txt variant="small" color={active ? colors.text : colors.textMuted}>{label}</Txt>
    </Pressy>
  );
}

export function Segment2({ value, onChange, options, disabled }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; disabled?: boolean }) {
  return (
    <View style={styles.seg}>
      {options.map((o) => (
        <Chip key={o.value} label={o.label} active={value === o.value} disabled={disabled} onPress={() => onChange(o.value)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  waiting: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, paddingVertical: space.sm },
  waitText: { flexShrink: 1 },
  opt: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
    minHeight: 52,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  optText: { flexShrink: 1 },
  optSel: { borderColor: colors.accent, backgroundColor: 'rgba(255,77,109,0.16)' },
  optHit: { borderColor: colors.success, backgroundColor: 'rgba(91,214,160,0.14)' },
  optMiss: { borderColor: colors.danger, backgroundColor: 'rgba(255,90,95,0.10)' },
  chip: { flex: 1, alignItems: 'center', paddingVertical: space.sm, paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  chipOn: { borderColor: colors.accent, backgroundColor: 'rgba(255,77,109,0.18)' },
  seg: { flexDirection: 'row', gap: space.sm },
});
