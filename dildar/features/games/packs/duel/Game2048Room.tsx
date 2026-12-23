import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { Button } from '@/components/Button';
import { Glass } from '@/components/Glass';
import { Txt } from '@/components/Txt';
import { colors, fonts, radius, space, springs } from '@/lib/theme';
import { haptic } from '@/lib/haptics';
import { newSeed } from '../../packKit';
import { usePackText } from '../../packText';
import type { PackState } from '../../registry';
import type { RoomProps } from '../../rooms/types';
import { Stage } from '../../shell/Stage';
import { Scoreboard } from '../../ui/Scoreboard';
import {
  SIZE, g2048Close, g2048Report, g2048Start, g2048Winner, newGame, play, type Board, type Dir, type G2048State, type Game,
} from './g2048Logic';
import { ResultCard, Waiting, ltr, useCommon, useKeys, useNow, useThrottled } from './ui';

const text = {
  ckb: {
    intro: 'هەر یەکێکتان لەسەر تەختەی خۆی یاری دەکات، بەڵام دانەکان لە یەک تۆوەوە دێن. ٣ خولەک هەیە؛ بەرزترین خاڵ دەبات.',
    swipe: 'پەنجەت ڕابکێشە یان تیرەکانی کیبۆرد بەکاربهێنە',
    left: 'ماوە',
    score: 'خاڵ',
    best: 'باشترین دان',
    ready: 'ئامادە بە…',
    over: 'تەختەکەت پڕ بوو',
    timeUp: 'کات تەواو بوو',
    finish: 'کۆتایی بێنە',
    yours: 'تۆ',
  },
  en: {
    intro: 'You each play your own board, but tiles spawn from the same seed. 3 minutes; highest score wins.',
    swipe: 'Swipe or use the arrow keys',
    left: 'left',
    score: 'Score',
    best: 'Best tile',
    ready: 'Get ready…',
    over: 'Your board is full',
    timeUp: "Time's up",
    finish: 'End the game',
    yours: 'You',
  },
};

type Tile = { id: number; idx: number; v: number; pop: number };
type Local = { game: Game; tiles: Tile[]; nextId: number; final: boolean };
const LOCAL = new Map<string, Local>();
const GAP = 8;

const tilesOf = (b: Board): Tile[] => b.flatMap((v, i) => (v ? [{ id: i + 1, idx: i, v, pop: 0 }] : []));
const fresh = (seed: string): Local => {
  const game = newGame(seed);
  const tiles = tilesOf(game.board);
  return { game, tiles, nextId: 100, final: false };
};

const TILE_COLORS: Record<number, [string, string]> = {
  2: ['#3A2A31', '#F7EEF0'], 4: ['#4A2D38', '#F7EEF0'], 8: ['#FF9A76', '#2B1218'], 16: ['#FF8A65', '#2B1218'], 32: ['#FF6B6B', '#FFFFFF'],
  64: ['#FF4D6D', '#FFFFFF'], 128: ['#FFC861', '#2B1218'], 256: ['#FFB73D', '#2B1218'], 512: ['#FF9F1C', '#2B1218'], 1024: ['#E5383B', '#FFFFFF'], 2048: ['#C9184A', '#FFFFFF'],
};
const tileColors = (v: number): [string, string] => TILE_COLORS[v] ?? ['#800F2F', '#FFFFFF'];

const TileView = memo(function TileView({ tile, cell }: { tile: Tile; cell: number }) {
  const px = (i: number) => GAP + (i % SIZE) * (cell + GAP);
  const py = (i: number) => GAP + Math.floor(i / SIZE) * (cell + GAP);
  const x = useSharedValue(px(tile.idx));
  const y = useSharedValue(py(tile.idx));
  const sc = useSharedValue(tile.id >= 100 ? 0.2 : 1);
  const lastPop = useRef(tile.pop);
  useEffect(() => {
    x.value = withTiming(px(tile.idx), { duration: 95 });
    y.value = withTiming(py(tile.idx), { duration: 95 });
  }, [tile.idx, cell]);
  useEffect(() => {
    if (tile.id >= 100) sc.value = withSpring(1, springs.bouncy);
  }, [tile.id]);
  useEffect(() => {
    if (lastPop.current !== tile.pop) {
      lastPop.current = tile.pop;
      sc.value = withSequence(withTiming(1.18, { duration: 90 }), withSpring(1, springs.bouncy));
    }
  }, [tile.pop]);
  const st = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }, { scale: sc.value }] }));
  const [bg, fg] = tileColors(tile.v);
  return (
    <Animated.View style={[styles.tile, { width: cell, height: cell, backgroundColor: bg }, st]}>
      <Txt style={{ fontFamily: fonts.bold, fontSize: tile.v >= 1024 ? cell * 0.3 : tile.v >= 128 ? cell * 0.38 : cell * 0.46, lineHeight: cell * 0.6, color: fg, ...ltr }}>{String(tile.v)}</Txt>
    </Animated.View>
  );
});

const webNoScroll: ViewStyle | null = Platform.OS === 'web' ? ({ touchAction: 'none', userSelect: 'none' } as unknown as ViewStyle) : null;

export function Game2048Room({ sessionId, state, apply, me, partnerId, partnerName, readOnly }: RoomProps<PackState>) {
  const s = state as G2048State;
  const t = usePackText(text);
  const c = useCommon();
  const now = useNow(250);
  const key = `${sessionId}|${s.seed}|${s.startAt}`;
  const [local, setLocal] = useState<Local>(() => LOCAL.get(key) ?? fresh(s.seed));
  const ref = useRef(local);

  useEffect(() => {
    const l = LOCAL.get(key) ?? fresh(s.seed);
    if (!LOCAL.has(key) && s.phase === 'play') LOCAL.set(key, l);
    ref.current = l;
    setLocal(l);
  }, [key, s.seed, s.phase]);

  const startMs = new Date(s.startAt).getTime();
  const endMs = new Date(s.endsAt).getTime();
  const running = s.phase === 'play' && now >= startMs && now < endMs && !local.final && !readOnly;
  const left = Math.max(0, Math.ceil((endMs - now) / 1000));
  const toStart = Math.ceil((startMs - now) / 1000);

  const sendLive = useThrottled<{ score: number; best: number }>((r) => { apply((x) => g2048Report(x as G2048State, me, { ...r, final: false })); }, 2000);

  const finalize = (l: Local) => {
    if (l.final || readOnly) return;
    l.final = true;
    LOCAL.set(key, l);
    setLocal({ ...l });
    apply((x) => g2048Report(x as G2048State, me, { score: l.game.score, best: l.game.best, final: true }));
  };

  // time is up → report the final score
  useEffect(() => {
    if (s.phase === 'play' && now >= endMs && !ref.current.final && !readOnly) {
      haptic.warning();
      finalize(ref.current);
    }
  }, [now, endMs, s.phase, readOnly]);

  const move = (dir: Dir) => {
    const l = ref.current;
    if (!running || l.final) return;
    const r = play(l.game, dir, s.seed);
    if (!r.slide.moved) return;
    let nextId = l.nextId;
    const byIdx = new Map(l.tiles.map((x) => [x.idx, x] as const));
    const placed = new Map<number, Tile>();
    const tiles: Tile[] = [];
    let merges = 0;
    for (const m of r.slide.moves) {
      const src = byIdx.get(m.from);
      if (!src) continue;
      if (m.merged) {
        const prev = placed.get(m.to);
        if (prev) continue; // second tile of the pair disappears into the first
        const tile = { ...src, idx: m.to, v: m.value * 2, pop: src.pop + 1 };
        placed.set(m.to, tile);
        tiles.push(tile);
        merges++;
      } else {
        tiles.push({ ...src, idx: m.to });
      }
    }
    if (r.spawned) tiles.push({ id: nextId++, idx: r.spawned.index, v: r.spawned.value, pop: 0 });
    const next: Local = { game: r.game, tiles, nextId, final: false };
    ref.current = next;
    LOCAL.set(key, next);
    setLocal(next);
    if (merges) haptic.soft(); else haptic.tap();
    if (r.game.over) {
      haptic.warning();
      finalize(next);
    } else {
      sendLive({ score: r.game.score, best: r.game.best });
    }
  };

  const moveRef = useRef(move);
  moveRef.current = move;
  const swiped = useRef(false);
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: () => { swiped.current = false; },
        // act as soon as the direction is clear, without waiting for the finger to lift
        onPanResponderMove: (_e, g) => {
          if (swiped.current) return;
          const ax = Math.abs(g.dx);
          const ay = Math.abs(g.dy);
          if (Math.max(ax, ay) < 22) return;
          swiped.current = true;
          moveRef.current(ax > ay ? (g.dx > 0 ? 'right' : 'left') : g.dy > 0 ? 'down' : 'up');
        },
      }),
    [],
  );

  useKeys((e) => {
    const map: Record<string, Dir> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', a: 'left', d: 'right', w: 'up', s: 'down' };
    const d = map[e.key];
    if (d) { e.preventDefault(); move(d); }
  }, s.phase === 'play');

  const theirs = s.report[partnerId];
  const mineScore = s.report[me]?.score ?? 0;
  const myScore = s.phase === 'play' ? Math.max(local.game.score, mineScore) : mineScore;
  const myBest = s.phase === 'play' ? Math.max(local.game.best, s.report[me]?.best ?? 0) : s.report[me]?.best ?? 0;
  const stuckAfter = s.phase === 'play' && local.final && !theirs?.final && now > endMs + 20000;

  if (s.phase === 'setup') {
    return (
      <Stage>
        <Scoreboard scores={s.scores} />
        <Glass style={styles.setup}>
          <Txt style={styles.setupEmoji} center>🔢</Txt>
          <Txt center>{t.intro}</Txt>
          {!readOnly && <Button title={c.start} onPress={() => { haptic.success(); apply((x) => g2048Start(x as G2048State, newSeed(), Date.now())); }} />}
        </Glass>
      </Stage>
    );
  }

  return (
    <Stage
      top={
        <View style={styles.stats}>
          <Scoreboard scores={s.scores} />
          <View style={[styles.stat, styles.statMe]}>
            <Txt variant="tiny" muted numberOfLines={1}>{t.yours} · {String(myBest)}</Txt>
            <Txt testID="my-score" style={[styles.statNum, ltr]}>{String(myScore)}</Txt>
          </View>
          <Txt style={[styles.timerText, ltr, s.phase === 'play' && left <= 10 && now >= startMs ? { color: colors.accent } : null]}>
            {`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}
          </Txt>
          <View style={styles.stat}>
            <Txt variant="tiny" muted numberOfLines={1}>{partnerName} · {String(theirs?.best ?? 0)}</Txt>
            <Txt testID="their-score" style={[styles.statNum, ltr]}>{String(theirs?.score ?? 0)}</Txt>
          </View>
        </View>
      }
      footerHeight={stuckAfter ? 44 : 22}
      footer={stuckAfter && !readOnly ? <Button title={t.finish} variant="glass" small onPress={() => apply((x) => g2048Close(x as G2048State))} /> : <Txt variant="tiny" muted center>{running ? t.swipe : ' '}</Txt>}
    >
      {({ w, h }) => {
        const bs = Math.min(w, h, 460);
        const cell = (bs - GAP * (SIZE + 1)) / SIZE;
        return (
          // the whole free area takes swipes, so a thumb below the board works too
          <View style={[styles.swipe, { width: w, height: h }]} {...(readOnly ? null : pan.panHandlers)}>
            <View style={[styles.board, { width: bs, height: bs }]}>
              {Array.from({ length: SIZE * SIZE }, (_, i) => (
                <View key={i} style={[styles.cell, { width: cell, height: cell, transform: [{ translateX: GAP + (i % SIZE) * (cell + GAP) }, { translateY: GAP + Math.floor(i / SIZE) * (cell + GAP) }] }]} />
              ))}
              {local.tiles.map((tile) => <TileView key={tile.id} tile={tile} cell={cell} />)}
              {s.phase === 'play' && now < startMs && (
                <View style={styles.overlay}>
                  <Txt variant="small" muted center>{t.ready}</Txt>
                  <Txt style={styles.count} center>{Math.max(1, toStart)}</Txt>
                </View>
              )}
              {s.phase === 'play' && local.final && (
                <View style={styles.overlay}>
                  <Txt variant="heading" center>{local.game.over ? t.over : t.timeUp}</Txt>
                  {!theirs?.final && <Waiting name={partnerName} />}
                </View>
              )}
            </View>
            {s.phase === 'done' && (
              <ResultCard
                winner={g2048Winner(s)}
                me={me}
                readOnly={readOnly}
                notes={[`${c.you} ${s.report[me]?.score ?? 0} · ${partnerName} ${s.report[partnerId]?.score ?? 0}`]}
                onRematch={() => apply((x) => ({ ...(x as G2048State), phase: 'setup', report: {}, round: (x as G2048State).round + 1, updatedAt: new Date().toISOString() }))}
              />
            )}
          </View>
        );
      }}
    </Stage>
  );
}

const styles = StyleSheet.create({
  setup: { alignSelf: 'stretch', gap: space.lg },
  setupEmoji: { fontSize: 48, lineHeight: 60 },
  swipe: { alignItems: 'center', justifyContent: 'center' },
  stats: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  stat: { flex: 1, alignItems: 'center', paddingVertical: 4, paddingHorizontal: space.sm, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: 'transparent' },
  statMe: { borderColor: colors.accent },
  statNum: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 26 },
  timerText: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 30 },
  board: { direction: 'ltr', borderRadius: radius.lg, backgroundColor: 'rgba(255,255,255,0.07)', overflow: 'hidden' },
  cell: { position: 'absolute', top: 0, borderRadius: radius.sm, backgroundColor: 'rgba(255,255,255,0.06)' },
  tile: { position: 'absolute', top: 0, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  overlay: { position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, alignItems: 'center', justifyContent: 'center', gap: space.sm, backgroundColor: 'rgba(11,7,9,0.72)' },
  count: { fontSize: 72, lineHeight: 88, fontFamily: fonts.bold, color: colors.rose },
});
