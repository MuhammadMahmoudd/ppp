/**
 * Flick Soccer room: penalty shootout, turn by turn.
 *
 * Per kick (rules in flickLogic.ts): the keeper commits to a dive zone in secret →
 * the shooter flicks the ball → the keeper's phone reveals the zone automatically →
 * `resolveShot(shot, dive)` is evaluated from the shared state, so both phones show
 * exactly the same result. Every step is one small encrypted state write; nothing
 * is streamed per frame.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Button } from '@/components/Button';
import { Pressy } from '@/components/Pressy';
import { Txt } from '@/components/Txt';
import { haptic } from '@/lib/haptics';
import { usePresence } from '@/lib/realtime';
import { colors, radius, space } from '@/lib/theme';
import Svg, { Line, Rect } from 'react-native-svg';
import { tpl, usePackText } from '../../packText';
import type { PackState } from '../../registry';
import type { RoomProps } from '../../rooms/types';
import { Stage, type Area } from '../../shell/Stage';
import { outcomeOf, useRoomResult, useRoomStrip } from '../../shell/roomUi';
import { loadSecret, newSalt, saveSecret } from '../../secrets';
import {
  ZONES, diveCommit, flickRematch, flickToShot, forfeitKeeper, keeperOf, pendingKick, pickDive, revealDive, shooterOf, takeShot,
  type FlickState, type KickRecord, type Pt, type Zone,
} from './flickLogic';

const TEXT = {
  ckb: {
    you: 'تۆ',
    youShoot: 'تۆ تۆپەکە لێدەدەیت! ⚽',
    youKeep: 'تۆ دەروازەوانیت! 🧤',
    pickDive: 'ڕێک دەستنیشان بکە بۆ ئەوەی خۆت تێبەریت',
    zone: { left: 'چەپ', centre: 'ناوەڕاست', right: 'ڕاست' },
    zoneArrow: { left: '⬅️', centre: '⬆️', right: '➡️' },
    secret: 'ئەمە نهێنییە — {name} نایبینێت.',
    chosen: 'هەڵتبژارد: {zone}',
    flick: 'پەنجەت لە تۆپەکەوە بەرەو سەرەوە بکێشە. خێراتر = بەهێزتر، پەنجەت چەماوە بکە بۆ لارکردنەوە',
    flickBad: 'کورت بوو — دووبارە بیکێشە!',
    waitPick: '{name} هەڵدەبژێرێت کوێ بپەڕێتەوە…',
    waitShoot: 'چاوەڕێی لێدانی {name} دەکەین…',
    revealing: 'دەروازەوان دەرکەوت…',
    goal: 'گۆڵ! 🎉',
    saved: 'دەروازەوان گرتی! 🧤',
    wide: 'لای دەرەوە! 😬',
    over: 'بەسەر دارەکەدا چوو! 😬',
    post: 'دار! 💥',
    forfeit: 'دەروازەوان وەڵامی نەدایەوە — گۆڵ',
    cheat: 'دەروازەوان فێڵی کرد — گۆڵ',
    next: 'لێدانی داهاتوو',
    nextYou: 'تۆ دەروازەوانی لێدانی داهاتوویت',
    youWin: 'تۆ بردتەوە! 🏆',
    theyWin: '{name} بردییەوە! 🏆',
    suddenDeath: 'مەرگی لەناکاو ⚡',
    rematch: 'دووبارە یاری بکەین',
    skip: 'دەروازەوان وەڵام ناداتەوە — بە گۆڵی بژمێرە',
    away: '{name} لێرە نییە',
    kick: 'لێدانی {n}',
  },
  en: {
    you: 'You',
    youShoot: 'You shoot! ⚽',
    youKeep: 'You keep goal! 🧤',
    pickDive: 'Pick where to dive',
    zone: { left: 'Left', centre: 'Centre', right: 'Right' },
    zoneArrow: { left: '⬅️', centre: '⬆️', right: '➡️' },
    secret: "It's a secret — {name} can't see it.",
    chosen: 'You picked: {zone}',
    flick: 'Swipe up from the ball. Faster = harder; bend your swipe to curve it',
    flickBad: 'Too short — flick again!',
    waitPick: '{name} is choosing where to dive…',
    waitShoot: 'Waiting for {name} to shoot…',
    revealing: 'Keeper is revealing…',
    goal: 'GOAL! 🎉',
    saved: 'Saved! 🧤',
    wide: 'Wide! 😬',
    over: 'Over the bar! 😬',
    post: 'Off the post! 💥',
    forfeit: 'Keeper didn’t answer — goal',
    cheat: 'Keeper cheated — goal',
    next: 'Next kick',
    nextYou: "You're in goal for the next kick",
    youWin: 'You win! 🏆',
    theyWin: '{name} wins! 🏆',
    suddenDeath: 'Sudden death ⚡',
    rematch: 'Play again',
    skip: 'Keeper isn’t answering — count it as a goal',
    away: '{name} is away',
    kick: 'Kick {n}',
  },
};

type Secret = { zone: Zone; salt: string };
const diveSign = (z: Zone | null): number => (z === 'left' ? -1 : z === 'right' ? 1 : 0);
const BALL = 48;

function outcomeText(t: (typeof TEXT)['en'], r: KickRecord): string {
  if (r.reason === 'forfeit') return t.forfeit;
  if (r.reason === 'cheat') return t.cheat;
  if (r.outcome === 'goal') return t.goal;
  if (r.outcome === 'saved') return t.saved;
  return r.reason === 'over' ? t.over : r.reason === 'post' ? t.post : t.wide;
}
const crowdFor = (r: KickRecord | null): string => (!r ? '👏👏👏' : r.outcome === 'goal' ? '🎉🙌🔥' : r.outcome === 'saved' ? '😮👏😮' : '😬🙈😬');

export function FlickSoccerRoom(props: RoomProps<PackState>) {
  const { sessionId, apply, me, partnerId, partnerName, readOnly } = props;
  const state = props.state as FlickState;
  const t = usePackText(TEXT);
  const presence = usePresence();
  const partnerHere = presence.partnerOnline && presence.partnerScreen === `game:${sessionId}`;
  const [area, setArea] = useState<Area>({ w: 340, h: 400 });
  const pw = Math.min(area.w, 460);
  const ph = Math.min(area.h, pw * 1.35);
  const gx = pw * 0.12;
  const gw = pw * 0.76;
  const gTop = 34;
  const gh = Math.min(ph * 0.34, gw * 0.46);
  const spot = { x: pw / 2, y: ph - 62 };
  const keeperBase = { x: pw / 2, y: gTop + gh - 30 };

  const over = state.phase === 'over';
  const kick = pendingKick(state);
  const shooter = shooterOf(state, kick);
  const keeper = keeperOf(state, kick);
  const iShoot = shooter === me;
  const iKeep = keeper === me;
  const last = state.history.length ? state.history[state.history.length - 1] : null;

  // ── animation values ──
  const ballP = useSharedValue(0);
  const tgtX = useSharedValue(spot.x);
  const tgtY = useSharedValue(spot.y);
  const curve = useSharedValue(0);
  const dive = useSharedValue(0);
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const [settled, setSettled] = useState(true);
  const [banner, setBanner] = useState<KickRecord | null>(null);
  const [badFlick, setBadFlick] = useState(false);
  const [myPick, setMyPick] = useState<Zone | null>(null);
  const [skipReady, setSkipReady] = useState(false);
  const seenLen = useRef(state.history.length);
  const picked = useRef(-1);
  const shotSent = useRef(-1);
  const revealed = useRef(-1);
  const [foreground, setForeground] = useState(AppState.currentState !== 'background');
  const applyRef = useRef(apply);
  applyRef.current = apply;

  const toPx = useCallback(
    (x: number, h: number) => ({ x: gx + gw / 2 + (x * gw) / 2, y: gTop + gh - h * gh }),
    [gx, gw, gTop, gh],
  );

  // ── drive the scene from the shared state (same on both phones) ──
  const round = state.round;
  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (state.phase === 'pick' || state.phase === 'shoot') {
      if (state.phase === 'shoot' || state.history.length === 0) {
        ballP.value = 0;
        dive.value = 0;
        curve.value = 0;
        setBanner(null);
      }
      setMyPick(null);
    } else if (state.shot && state.phase === 'reveal') {
      const p = toPx(state.shot.x, state.shot.h);
      tgtX.value = p.x;
      tgtY.value = p.y;
      curve.value = state.shot.c;
      ballP.value = withTiming(0.3, { duration: 260, easing: Easing.out(Easing.quad) });
    } else if (last && (state.phase === 'result' || state.phase === 'over')) {
      const p = toPx(last.shot.x, last.shot.h);
      tgtX.value = p.x;
      tgtY.value = p.y;
      curve.value = last.shot.c;
      const play = state.history.length > seenLen.current;
      seenLen.current = state.history.length;
      if (play) {
        setSettled(false);
        setBanner(null);
        ballP.value = withTiming(1, { duration: 650, easing: Easing.out(Easing.cubic) });
        dive.value = withTiming(diveSign(last.zone), { duration: 450, easing: Easing.out(Easing.cubic) });
        timers.push(
          setTimeout(() => {
            setBanner(last);
            if (last.outcome === 'goal') haptic.success();
            else if (last.outcome === 'saved') haptic.rigid();
            else haptic.warning();
          }, 700),
          setTimeout(() => setSettled(true), 2600),
        );
      } else {
        ballP.value = 1;
        dive.value = diveSign(last.zone);
        setBanner(last);
        setSettled(true);
      }
    }
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase, state.kick, state.history.length, round, state.shot?.x, state.shot?.h, pw]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => setForeground(st === 'active'));
    return () => sub.remove();
  }, []);

  // ── keeper: reveal automatically once the shot is in ──
  useEffect(() => {
    if (readOnly || !foreground || state.phase !== 'reveal' || keeperOf(state) !== me || revealed.current === state.kick + round * 1000) return;
    const k = state.kick;
    revealed.current = k + round * 1000;
    loadSecret<Secret>(sessionId, `fs.${round}.${k}`).then((sec) => {
      applyRef.current((s) => revealDive(s as FlickState, me, k, sec ? { zone: sec.zone, salt: sec.salt } : null));
    });
  }, [readOnly, foreground, state.phase, state.kick, round, me, sessionId, state]);

  // shooter: after a while without an answer, allow counting the kick as a goal
  useEffect(() => {
    setSkipReady(false);
    if (state.phase !== 'reveal' || shooterOf(state) !== me || readOnly) return;
    const id = setTimeout(() => setSkipReady(true), 12000);
    return () => clearTimeout(id);
  }, [state.phase, state.kick, round, me, readOnly, state]);

  // ── actions ──
  const choose = useCallback(
    async (zone: Zone) => {
      if (readOnly || !iKeep || picked.current === kick + round * 1000) return;
      picked.current = kick + round * 1000;
      setMyPick(zone);
      haptic.select();
      const salt = newSalt();
      await saveSecret<Secret>(sessionId, `fs.${round}.${kick}`, { zone, salt });
      applyRef.current((s) => pickDive(s as FlickState, me, kick, diveCommit(zone, salt)));
    },
    [readOnly, iKeep, kick, round, sessionId, me],
  );

  const points = useRef<Pt[]>([]);
  const flick = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .minDistance(0)
        .enabled(!readOnly && iShoot && state.phase === 'shoot')
        .onBegin((e) => {
          points.current = [{ x: e.x, y: e.y, t: Date.now() }];
          setBadFlick(false);
        })
        .onUpdate((e) => {
          if (points.current.length < 80) points.current.push({ x: e.x, y: e.y, t: Date.now() });
          dragX.value = Math.max(-60, Math.min(60, e.translationX));
          dragY.value = Math.max(-90, Math.min(40, e.translationY));
        })
        .onEnd(() => {
          dragX.value = withTiming(0, { duration: 120 });
          dragY.value = withTiming(0, { duration: 120 });
          const shot = flickToShot(points.current, pw);
          if (!shot) {
            setBadFlick(true);
            haptic.warning();
            return;
          }
          const k = state.kick;
          if (shotSent.current === k + round * 1000) return;
          shotSent.current = k + round * 1000;
          haptic.send();
          applyRef.current((s) => takeShot(s as FlickState, me, k, shot));
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [readOnly, iShoot, state.phase, state.kick, round, pw, me],
  );

  const ballStyle = useAnimatedStyle(() => {
    const p = ballP.value;
    const arc = Math.sin(Math.PI * p);
    return {
      transform: [
        { translateX: spot.x + (tgtX.value - spot.x) * p + curve.value * arc * pw * 0.12 - BALL / 2 + dragX.value },
        { translateY: spot.y + (tgtY.value - spot.y) * p - arc * ph * 0.05 - BALL / 2 + dragY.value },
        { scale: 1 - 0.5 * p },
      ],
    };
  });
  const keeperStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: keeperBase.x + dive.value * gw * 0.28 - 22 }, { translateY: keeperBase.y - Math.abs(dive.value) * 8 - 22 }, { rotate: `${dive.value * 28}deg` }],
  }));

  const slots = Math.max(5, Math.floor(state.history.length / 2) + 1);
  /** kick-by-kick record of one player: filled = goal, ring = miss, faint = still to come */
  const dots = (uid: string) => {
    const who = uid === state.first ? 0 : 1;
    return (
      <View style={styles.dots} accessibilityLabel={`${uid === me ? t.you : partnerName}: ${state.scores[uid] ?? 0}`}>
        {Array.from({ length: slots }, (_, k) => state.history[k * 2 + who]).slice(-7).map((r, k) => (
          <View key={k} style={[styles.dot, r && (r.outcome === 'goal' ? styles.dotGoal : styles.dotMiss)]} />
        ))}
      </View>
    );
  };
  const sudden = state.history.length >= 10 && !over;
  // what the status line says
  let status = '';
  if (!over) {
    if (state.phase === 'reveal') status = t.revealing;
    else if ((state.phase === 'pick' || (state.phase === 'result' && settled)) && iShoot) status = tpl(t.waitPick, { name: partnerName });
    else if (state.phase === 'shoot' && iKeep) status = tpl(t.waitShoot, { name: partnerName });
  }
  const showPicker = !readOnly && !over && iKeep && (state.phase === 'pick' || (state.phase === 'result' && settled)) && picked.current !== kick + round * 1000;
  const showPickedNote = !over && iKeep && (state.phase === 'shoot' || state.phase === 'reveal') && myPick;
  useRoomStrip({ points: state.scores, turn: over || readOnly ? null : shooter, label: sudden ? t.suddenDeath : tpl(t.kick, { n: kick + 1 }) });
  useRoomResult(outcomeOf(over ? state.winner : null, me), { delayMs: 2600, rematch: readOnly ? undefined : () => apply((s) => flickRematch(s as FlickState, round)) });
  const canSkip = skipReady && state.phase === 'reveal' && shooterOf(state) === me;
  const line = over ? '' : status || (state.phase === 'shoot' && iShoot ? (badFlick ? t.flickBad : t.flick) : showPickedNote ? tpl(t.chosen, { zone: t.zone[myPick] }) : iShoot ? t.youShoot : t.youKeep);

  return (
    <Stage
      top={
        <View style={styles.dotsBox}>
          {dots(me)}
          {dots(partnerId)}
        </View>
      }
      footerHeight={48}
      footer={
        canSkip ? (
          <Button small variant="glass" title={t.skip} onPress={() => applyRef.current((s) => forfeitKeeper(s as FlickState, me, state.kick))} />
        ) : (
          <>
            <Txt variant="small" muted={!badFlick} color={badFlick ? colors.warning : undefined} center numberOfLines={2}>{line}</Txt>
            {!partnerHere && !over ? <Txt variant="tiny" muted center>{tpl(t.away, { name: partnerName })}</Txt> : null}
          </>
        )
      }
    >
      {(a) => (
        <View style={styles.ltr}>
          <Measure area={a} onArea={setArea} />
          <GestureDetector gesture={flick}>
            <View testID="pitch" style={[styles.pitch, { width: pw, height: ph }]}>
              <Txt style={styles.crowd} center>{crowdFor(settled ? last : null)}</Txt>
              <Pitch w={pw} h={ph} gx={gx} gTop={gTop} gw={gw} gh={gh} />
              <View style={[styles.spotMark, { left: spot.x - 16, top: spot.y + BALL / 2 - 5 }]} />
              <Animated.View style={[styles.sprite, keeperStyle]}>
                <Txt style={styles.keeperEmoji}>🧤</Txt>
              </Animated.View>
              <Animated.View style={[styles.sprite, ballStyle]}>
                <Txt style={styles.ballEmoji}>⚽</Txt>
              </Animated.View>
              {banner ? (
                <View style={styles.banner}>
                  <Txt variant="title" center>{outcomeText(t, banner)}</Txt>
                </View>
              ) : null}
              {showPicker ? (
                <View style={styles.picker}>
                  <Txt variant="heading" center>{t.pickDive}</Txt>
                  <View style={styles.pickRow}>
                    {ZONES.map((z) => (
                      <Pressy key={z} onPress={() => choose(z)} style={styles.pickBtn} accessibilityLabel={t.zone[z]}>
                        <Txt style={styles.pickEmoji}>{t.zoneArrow[z]}</Txt>
                        <Txt variant="small" center>{t.zone[z]}</Txt>
                      </Pressy>
                    ))}
                  </View>
                  <Txt variant="tiny" muted center>{tpl(t.secret, { name: partnerName })}</Txt>
                </View>
              ) : null}
            </View>
          </GestureDetector>
        </View>
      )}
    </Stage>
  );
}

function Measure({ area, onArea }: { area: Area; onArea: (a: Area) => void }) {
  useEffect(() => onArea(area), [area, onArea]);
  return null;
}

/** Grass stripes, penalty box, goal with net. */
const Pitch = React.memo(function Pitch({ w, h, gx, gTop, gw, gh }: { w: number; h: number; gx: number; gTop: number; gw: number; gh: number }) {
  const line = gTop + gh;
  const net: React.ReactNode[] = [];
  for (let x = gx + 14; x < gx + gw; x += 14) net.push(<Line key={`v${x}`} x1={x} y1={gTop} x2={x} y2={line} stroke="rgba(255,255,255,0.16)" strokeWidth={1} />);
  for (let y = gTop + 14; y < line; y += 14) net.push(<Line key={`h${y}`} x1={gx} y1={y} x2={gx + gw} y2={y} stroke="rgba(255,255,255,0.16)" strokeWidth={1} />);
  const stripe = (h - line) / 6;
  return (
    <Svg width={w} height={h} style={styles.pitchArt}>
      <Rect x={0} y={0} width={w} height={line} fill="#10291A" />
      {Array.from({ length: 6 }, (_, i) => <Rect key={i} x={0} y={line + i * stripe} width={w} height={stripe + 1} fill={i % 2 ? '#1C5A32' : '#206639'} />)}
      <Rect x={gx} y={gTop} width={gw} height={gh} fill="rgba(0,0,0,0.35)" />
      {net}
      <Line x1={0} y1={line} x2={w} y2={line} stroke="rgba(255,255,255,0.65)" strokeWidth={2} />
      <Rect x={gx * 0.45} y={line} width={w - gx * 0.9} height={(h - line) * 0.55} fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth={2} />
      <Line x1={gx} y1={line + 2} x2={gx} y2={gTop} stroke="#FFFFFF" strokeWidth={5} />
      <Line x1={gx + gw} y1={line + 2} x2={gx + gw} y2={gTop} stroke="#FFFFFF" strokeWidth={5} />
      <Line x1={gx - 2} y1={gTop} x2={gx + gw + 2} y2={gTop} stroke="#FFFFFF" strokeWidth={5} />
    </Svg>
  );
});

const styles = StyleSheet.create({
  dotsBox: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space.sm },
  dots: { flexDirection: 'row', gap: 5 },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: colors.border },
  dotGoal: { backgroundColor: colors.success, borderColor: colors.success },
  dotMiss: { backgroundColor: 'transparent', borderColor: colors.danger },
  ltr: { direction: 'ltr' },
  pitch: { backgroundColor: '#14391F', borderRadius: radius.lg, overflow: 'hidden', borderWidth: 2, borderColor: 'rgba(255,255,255,0.18)' },
  crowd: { position: 'absolute', left: 0, right: 0, top: 2, fontSize: 14, opacity: 0.9, pointerEvents: 'none' },
  pitchArt: { position: 'absolute', left: 0, top: 0, pointerEvents: 'none' },
  spotMark: { position: 'absolute', width: 32, height: 9, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.3)', pointerEvents: 'none' },
  sprite: { position: 'absolute', left: 0, top: 0, width: BALL, height: BALL, alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' },
  ballEmoji: { fontSize: 40, lineHeight: 48 },
  keeperEmoji: { fontSize: 40, lineHeight: 48 },
  banner: { position: 'absolute', left: 0, right: 0, top: '42%', alignItems: 'center', pointerEvents: 'none' },
  picker: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', gap: space.sm, padding: space.md, backgroundColor: 'rgba(11,7,9,0.82)' },
  pickRow: { flexDirection: 'row', gap: space.sm },
  pickBtn: { width: 96, paddingVertical: space.md, alignItems: 'center', borderRadius: radius.md, backgroundColor: colors.surfaceStrong, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  pickEmoji: { fontSize: 28, lineHeight: 36 },
});
