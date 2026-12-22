import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { ZoomIn, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { Button } from '@/components/Button';
import { Txt } from '@/components/Txt';
import { colors, radius, space } from '@/lib/theme';
import { haptic } from '@/lib/haptics';
import { rng } from '../../packKit';
import { tpl, usePackText } from '../../packText';
import type { RoomProps } from '../../rooms/types';
import { outcomeFor } from './boardKit';
import { LADDERS, SNAKES, SL_END, slCoords, slMove, slRematch, type SnakesState } from './snakesLogic';
import { Hint, MINE, PlayerStrip, ResultBanner, THEIRS, TurnLine, useBoardWidth } from './ui';

const FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
const SNAKE_COLORS = ['#5BD6A0', '#FFC861', '#8FD3FF', '#FF8A65', '#C98BFF'];

const center = (sq: number, cell: number) => {
  if (sq <= 0) return { x: cell * 0.5, y: cell * 10 + cell * 0.45 };
  const { row, col } = slCoords(sq);
  return { x: (col + 0.5) * cell, y: (9 - row + 0.5) * cell };
};

function Token({ x, y, d, color }: { x: number; y: number; d: number; color: string }) {
  const px = useSharedValue(x);
  const py = useSharedValue(y);
  useEffect(() => {
    px.value = withTiming(x, { duration: 150 });
    py.value = withTiming(y, { duration: 150 });
  }, [x, y, px, py]);
  const style = useAnimatedStyle(() => ({ left: px.value - d / 2, top: py.value - d / 2 }));
  return <Animated.View pointerEvents="none" style={[styles.token, { width: d, height: d, borderRadius: d / 2, backgroundColor: color }, style]} />;
}

function Jumps({ cell }: { cell: number }) {
  const ladders = Object.entries(LADDERS).map(([f, to], k) => {
    const a = center(Number(f), cell);
    const b = center(to, cell);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const ux = (b.x - a.x) / len;
    const uy = (b.y - a.y) / len;
    const nx = -uy * cell * 0.13;
    const ny = ux * cell * 0.13;
    const rungs = Math.max(2, Math.floor(len / (cell * 0.45)));
    return (
      <React.Fragment key={`l${k}`}>
        <Line x1={a.x + nx} y1={a.y + ny} x2={b.x + nx} y2={b.y + ny} stroke={colors.warning} strokeWidth={cell * 0.05} strokeLinecap="round" />
        <Line x1={a.x - nx} y1={a.y - ny} x2={b.x - nx} y2={b.y - ny} stroke={colors.warning} strokeWidth={cell * 0.05} strokeLinecap="round" />
        {Array.from({ length: rungs }, (_, r) => {
          const t = (r + 0.5) / rungs;
          const cx = a.x + (b.x - a.x) * t;
          const cy = a.y + (b.y - a.y) * t;
          return <Line key={r} x1={cx + nx} y1={cy + ny} x2={cx - nx} y2={cy - ny} stroke={colors.warning} strokeWidth={cell * 0.035} strokeLinecap="round" />;
        })}
      </React.Fragment>
    );
  });
  const snakes = Object.entries(SNAKES).map(([f, to], k) => {
    const a = center(Number(f), cell); // head
    const b = center(to, cell); // tail
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const ux = (b.x - a.x) / len;
    const uy = (b.y - a.y) / len;
    const waves = Math.max(1.5, len / (cell * 1.6));
    const pts = Array.from({ length: 29 }, (_, i) => {
      const t = i / 28;
      const off = Math.sin(t * Math.PI * 2 * waves) * cell * 0.22 * Math.sin(Math.PI * t * 0.9 + 0.3);
      return `${(a.x + (b.x - a.x) * t - uy * off).toFixed(1)},${(a.y + (b.y - a.y) * t + ux * off).toFixed(1)}`;
    });
    const c = SNAKE_COLORS[k % SNAKE_COLORS.length];
    return (
      <React.Fragment key={`s${k}`}>
        <Path d={`M${pts.join(' L')}`} stroke={c} strokeWidth={cell * 0.15} strokeLinecap="round" strokeLinejoin="round" fill="none" opacity={0.9} />
        <Circle cx={a.x} cy={a.y} r={cell * 0.16} fill={c} />
        <Circle cx={a.x - cell * 0.06} cy={a.y - cell * 0.04} r={cell * 0.035} fill="#0B0709" />
        <Circle cx={a.x + cell * 0.06} cy={a.y - cell * 0.04} r={cell * 0.035} fill="#0B0709" />
      </React.Fragment>
    );
  });
  return (
    <Svg pointerEvents="none" width={cell * 10} height={cell * 10} style={StyleSheet.absoluteFill}>
      {ladders}
      {snakes}
    </Svg>
  );
}

const keyOf = (s: SnakesState) => `${s.round}:${s.last?.seq ?? 0}`;

export function SnakesRoom({ state, apply, me, partnerId, partnerName, readOnly }: RoomProps<SnakesState>) {
  const t = usePackText({
    ckb: {
      roll: 'زار بهاوێژە 🎲', hint: 'یەکەم کەس بگاتە ١٠٠ دەبات — ئەگەر لە ١٠٠ تێپەڕی، لە شوێنی خۆت دەمێنیتەوە', rolled: '{name} {n}ی هێنا', youRolled: 'تۆ {n}ت هێنا',
      ladder: 'پەیژە! 🪜 سەرکەوتیت', snake: 'ئاخ، مار! 🐍 هاتیتەوە خوارەوە', stay: 'زۆر بوو — لە شوێنی خۆت دەمێنیتەوە', start: 'دەستپێک',
    },
    en: {
      roll: 'Roll the dice 🎲', hint: 'First to reach 100 wins — overshoot and you stay put', rolled: '{name} rolled a {n}', youRolled: 'You rolled a {n}',
      ladder: 'A ladder! 🪜 Up you go', snake: 'Oh no, a snake! 🐍 Down you slide', stay: 'Too far — you stay put', start: 'Start',
    },
  });
  const W = useBoardWidth(400);
  const cell = Math.floor(W / 10);
  const side = cell * 10;
  const [shown, setShown] = useState<Record<string, number>>(state.pos);
  const [busy, setBusy] = useState(false);
  const seen = useRef(keyOf(state));
  const live = useRef(state);
  live.current = state;
  const k = keyOf(state);

  // Walk the token square by square whenever a new roll arrives (from either phone).
  useEffect(() => {
    if (k === seen.current) return;
    seen.current = k;
    const st = live.current;
    const last = st.last;
    if (!last) {
      setShown(st.pos);
      setBusy(false);
      return;
    }
    const steps: number[] = [];
    for (let q = last.from + 1; q <= last.land; q++) steps.push(q);
    if (last.end !== last.land) steps.push(last.end);
    setShown({ ...st.pos, [last.by]: last.from });
    setBusy(steps.length > 0);
    let i = 0;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      if (i >= steps.length) {
        setShown(live.current.pos);
        setBusy(false);
        if (last.end !== last.land) (last.end > last.land ? haptic.success : haptic.warning)();
        return;
      }
      const q = steps[i++];
      setShown((p) => ({ ...p, [last.by]: q }));
      haptic.soft();
      timer = setTimeout(tick, i === steps.length && last.end !== last.land ? 650 : 190);
    };
    timer = setTimeout(tick, 550);
    return () => clearTimeout(timer);
  }, [k]);

  const myTurn = state.turn === me && !state.winner && !readOnly && !busy;
  const doRoll = () => {
    if (!myTurn) return;
    const n = rng(6) + 1;
    haptic.rigid();
    apply((x) => slMove(x, me, n));
  };

  const d = cell * 0.46;
  const tok = (uid: string, color: string, dx: number) => {
    const c = center(shown[uid] ?? 0, cell);
    return <Token key={uid} x={c.x + dx} y={c.y} d={d} color={color} />;
  };
  const last = state.last;
  const settled = !busy && last;
  const msg = settled
    ? last.land === last.from
      ? t.stay
      : last.end > last.land ? t.ladder : last.end < last.land ? t.snake : ''
    : '';
  const done = !busy && state.winner;

  return (
    <View style={styles.gap}>
      <PlayerStrip me={me} partnerId={partnerId} partnerName={partnerName} points={shown} wins={state.scores} turn={state.winner ? null : state.turn} />
      <TurnLine turn={state.turn} me={me} partnerName={partnerName} over={!!state.winner} />
      {/* The board is drawn in fixed left-to-right coordinates (the snakes are SVG), so it opts out of RTL mirroring. */}
      <View style={[styles.board, { width: side, height: side + cell * 0.9, direction: 'ltr' }]}>
        {Array.from({ length: 100 }, (_, i) => {
          const sq = i + 1;
          const { row, col } = slCoords(sq);
          const dark = (row + col) % 2 === 0;
          return (
            <View key={sq} style={[styles.sq, { left: col * cell, top: (9 - row) * cell, width: cell, height: cell }, dark && styles.sqDark, sq === SL_END && styles.goal]}>
              <Txt style={{ fontSize: Math.max(8, cell * 0.26), lineHeight: Math.max(10, cell * 0.32) }} color={colors.textFaint}>{sq === SL_END ? '🏆' : sq}</Txt>
            </View>
          );
        })}
        <View style={[styles.startPad, { top: side, height: cell * 0.9, width: cell * 1.7 }]}>
          <Txt variant="tiny" muted>{t.start}</Txt>
        </View>
        <Jumps cell={cell} />
        {tok(partnerId, THEIRS, cell * 0.15)}
        {tok(me, MINE, -cell * 0.15)}
      </View>
      <View style={styles.diceRow}>
        {last ? (
          <Animated.View key={k} entering={ZoomIn.springify()} style={styles.dice}>
            <Txt style={styles.die}>{FACES[last.n - 1]}</Txt>
            <Txt variant="small" muted>{last.by === me ? tpl(t.youRolled, { n: last.n }) : tpl(t.rolled, { name: partnerName, n: last.n })}</Txt>
          </Animated.View>
        ) : null}
      </View>
      {msg ? <Hint>{msg}</Hint> : null}
      {done ? (
        <ResultBanner outcome={outcomeFor(state.winner, me)} partnerName={partnerName} readOnly={readOnly} onRematch={() => apply((x) => slRematch(x))} />
      ) : state.winner ? null : (
        <>
          {myTurn ? <Button title={t.roll} onPress={doRoll} /> : null}
          {!last && !myTurn ? <Hint>{t.hint}</Hint> : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.md },
  board: { alignSelf: 'center', borderRadius: radius.md, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bgElevated },
  sq: { position: 'absolute', padding: 2, backgroundColor: 'rgba(255,255,255,0.03)' },
  sqDark: { backgroundColor: 'rgba(255,255,255,0.08)' },
  goal: { backgroundColor: 'rgba(255,200,97,0.25)' },
  startPad: { position: 'absolute', left: 0, justifyContent: 'center', paddingStart: space.sm },
  token: { position: 'absolute', borderWidth: 2, borderColor: '#fff', shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 3, shadowOffset: { width: 0, height: 2 } },
  diceRow: { minHeight: 74, alignItems: 'center', justifyContent: 'center' },
  dice: { alignItems: 'center' },
  die: { fontSize: 46, lineHeight: 56 },
});
