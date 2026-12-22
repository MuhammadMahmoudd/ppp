/**
 * Live reactions for the game room: a small floating bar; tapping sends the
 * emoji over the realtime channel (E2E sealed) and it floats up on BOTH
 * screens. Rate limited, respects Reduce Motion.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { Pressy } from '@/components/Pressy';
import { Txt } from '@/components/Txt';
import { colors, radius, space } from '@/lib/theme';
import { useStrings } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useReducedMotion } from '@/lib/settings';
import { haptic } from '@/lib/haptics';
import { broadcastSealed, onBroadcast, openSealed } from '@/lib/realtime';

export const REACTIONS = ['❤️', '😂', '🔥', '😮', '👏', '😘'] as const;
const SEND_GAP_MS = 350;
const MAX_FLOATING = 14;

type Floater = { key: number; emoji: string; x: number; mine: boolean };

function Float({ item, reduce, onDone }: { item: Floater; reduce: boolean; onDone: (k: number) => void }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withTiming(1, { duration: reduce ? 1000 : 2400, easing: Easing.out(Easing.quad) }, (fin) => {
      if (fin) runOnJS(onDone)(item.key);
    });
  }, [p, reduce, item.key, onDone]);
  const style = useAnimatedStyle(() => ({
    opacity: p.value < 0.7 ? 1 : 1 - (p.value - 0.7) / 0.3,
    transform: [{ translateY: reduce ? 0 : -p.value * 260 }, { scale: reduce ? 1 : 0.7 + Math.min(p.value * 4, 1) * 0.5 }],
  }));
  return (
    <Animated.View pointerEvents="none" style={[styles.float, { start: `${item.x}%` }, style]}>
      <Txt style={styles.floatEmoji}>{item.emoji}</Txt>
    </Animated.View>
  );
}

export function Reactions({ sessionId, disabled }: { sessionId: string; disabled?: boolean }) {
  const s = useStrings();
  const reduce = useReducedMotion();
  const { sharedKey, userId } = useSession();
  const [items, setItems] = useState<Floater[]>([]);
  const [open, setOpen] = useState(false);
  const seq = useRef(0);
  const lastSend = useRef(0);
  const lastRecv = useRef(0);

  const show = useCallback((emoji: string, mine: boolean) => {
    const key = ++seq.current;
    const x = 12 + Math.random() * 70;
    setItems((cur) => [...cur.slice(-(MAX_FLOATING - 1)), { key, emoji, x, mine }]);
  }, []);
  const done = useCallback((k: number) => setItems((cur) => cur.filter((i) => i.key !== k)), []);

  useEffect(() => {
    return onBroadcast('game:react', (p, from) => {
      if (p.id !== sessionId || from === userId || p.from === userId) return;
      const body = openSealed<{ e: string }>(p, sharedKey);
      const e = body?.e;
      if (!e || !(REACTIONS as readonly string[]).includes(e)) return;
      const now = Date.now();
      if (now - lastRecv.current < 120) return; // flood guard
      lastRecv.current = now;
      haptic.soft();
      show(e, false);
    });
  }, [sessionId, sharedKey, userId, show]);

  const send = (emoji: string) => {
    const now = Date.now();
    if (!sharedKey || disabled || now - lastSend.current < SEND_GAP_MS) return;
    lastSend.current = now;
    broadcastSealed('game:react', { e: emoji }, sharedKey, { id: sessionId });
    show(emoji, true);
  };

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <View pointerEvents="none" style={styles.field}>
        {items.map((i) => <Float key={i.key} item={i} reduce={reduce} onDone={done} />)}
      </View>
      <View pointerEvents="box-none" style={styles.dock}>
        {open ? (
          <View style={styles.bar} accessibilityRole="toolbar" accessibilityLabel={s.games.room.react}>
            {REACTIONS.map((e) => (
              <Pressy key={e} onPress={() => send(e)} hapticStyle="select" accessibilityLabel={e} style={styles.reactBtn} scaleTo={0.8}>
                <Txt style={styles.reactEmoji}>{e}</Txt>
              </Pressy>
            ))}
          </View>
        ) : null}
        <Pressy onPress={() => setOpen((v) => !v)} accessibilityLabel={s.games.room.react} accessibilityState={{ expanded: open }} style={styles.fab}>
          <Txt style={styles.fabEmoji}>{open ? '✕' : '😍'}</Txt>
        </Pressy>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { position: 'absolute', start: 0, end: 0, bottom: 80, height: 300 },
  float: { position: 'absolute', bottom: 0 },
  floatEmoji: { fontSize: 38, lineHeight: 50 },
  dock: { position: 'absolute', end: space.lg, bottom: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  bar: {
    flexDirection: 'row', gap: 2, padding: 4, borderRadius: radius.pill,
    backgroundColor: 'rgba(20,13,16,0.92)', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
  },
  reactBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  reactEmoji: { fontSize: 24, lineHeight: 32 },
  fab: {
    width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(20,13,16,0.92)', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
  },
  fabEmoji: { fontSize: 22, lineHeight: 30 },
});
