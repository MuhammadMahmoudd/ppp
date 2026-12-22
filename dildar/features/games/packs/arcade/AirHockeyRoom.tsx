/**
 * Air hockey room.
 *
 * Netcode (see airHockeyNet.ts / airHockeyPhysics.ts):
 *  • HOST (the player who opened the game) runs the authoritative simulation in a
 *    requestAnimationFrame loop with the pure `tickSim`, and broadcasts a snapshot ~30×/s.
 *  • GUEST sends its paddle (own-view, normalised) ~30×/s and renders the host's snapshots
 *    ~100 ms in the past with interpolation (brief extrapolation when late). Its own paddle
 *    is drawn straight from the finger (client-side prediction), so it never feels laggy.
 *  • The guest's screen is the table rotated 180°, so everyone plays at the bottom.
 *  • Only score / phase / winner go through `apply` (on each goal, from the host).
 * Puck positions are not secret, so they use the plain fast channel (no per-frame crypto).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { useFrame } from '@/components/AppFrame';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { Button } from '@/components/Button';
import { Txt } from '@/components/Txt';
import { haptic } from '@/lib/haptics';
import { broadcast, onBroadcast, usePresence } from '@/lib/realtime';
import { colors, radius, space } from '@/lib/theme';
import { tpl, usePackText } from '../../packText';
import type { PackState } from '../../registry';
import type { RoomProps } from '../../rooms/types';
import { hockeyRematch, hockeySync, type HockeyState } from './airHockeyLogic';
import {
  INTERP_DELAY_MS, PADDLE_HZ, SNAP_HZ, STALE_MS, decodeSnap, due, encodeSnap, eventName, parsePaddle, parseSnap, pushSnap, sampleSnapshots, type Snap,
} from './airHockeyNet';
import {
  GOAL_W, H, MAX_DT, PADDLE_R, PUCK_R, W, WIN_SCORE, clampPaddle, clampView, fromNorm, mirror, newSim, startPositions, tickSim, viewToWorld, type Sim, type Vec,
} from './airHockeyPhysics';

const TEXT = {
  ckb: {
    you: 'تۆ',
    firstTo: 'یەکەم کەس بگاتە {n} دەباتەوە',
    drag: 'پەنجەت بجوڵێنە بۆ جوڵاندنی دەستەکەت',
    goal: 'گۆڵ! ⚽',
    waiting: 'چاوەڕێی {name} دەکەین…',
    hostAway: '{name} لێرە نییە — چاوەڕێی دەکەین…',
    youWin: 'تۆ بردتەوە! 🏆',
    theyWin: '{name} بردییەوە! 🏆',
    rematch: 'دووبارە یاری بکەین',
    spectate: 'ئەم یارییە تەواو بووە',
    go: 'دەست پێبکە!',
  },
  en: {
    you: 'You',
    firstTo: 'First to {n} wins',
    drag: 'Drag your finger to move your paddle',
    goal: 'GOAL! ⚽',
    waiting: 'Waiting for {name}…',
    hostAway: '{name} is away — waiting…',
    youWin: 'You win! 🏆',
    theyWin: '{name} wins! 🏆',
    rematch: 'Play again',
    spectate: 'This game is finished',
    go: 'Go!',
  },
};

type Ui = { mode: 'countdown' | 'play' | 'over'; cd: number; hs: number; gs: number; away: boolean; goalFlash: boolean };
const UI0: Ui = { mode: 'countdown', cd: 3, hs: 0, gs: 0, away: false, goalFlash: false };
const sameUi = (a: Ui, b: Ui) => a.mode === b.mode && a.cd === b.cd && a.hs === b.hs && a.gs === b.gs && a.away === b.away && a.goalFlash === b.goalFlash;

export function AirHockeyRoom(props: RoomProps<PackState>) {
  const { sessionId, apply, me, partnerId, partnerName, readOnly } = props;
  const state = props.state as HockeyState;
  const t = usePackText(TEXT);
  const presence = usePresence();
  const partnerHere = presence.partnerOnline && presence.partnerScreen === `game:${sessionId}`;
  const iAmHost = state.host === me;
  const side = iAmHost ? 'host' : 'guest';
  const { width, height } = useFrame();
  const tw = Math.max(200, Math.min(width - space.lg * 2, (height - 300) / (H / W), 420));
  const th = tw * (H / W);
  const scale = tw / W;

  const [foreground, setForeground] = useState(AppState.currentState !== 'background');
  const [ui, setUi] = useState<Ui>(() => ({ ...UI0, hs: state.scores[state.host] ?? 0, gs: state.scores[state.players.a === state.host ? state.players.b : state.players.a] ?? 0, mode: state.phase === 'over' ? 'over' : 'countdown' }));

  // ── shared values (positions in pixels, top-left origin of the table) ──
  const puckX = useSharedValue(tw / 2);
  const puckY = useSharedValue(th / 2);
  const myX = useSharedValue(tw / 2);
  const myY = useSharedValue(th * 0.85);
  const theirX = useSharedValue(tw / 2);
  const theirY = useSharedValue(th * 0.15);

  // everything the loop needs lives in refs so the loop is never re-created by renders
  const stateRef = useRef(state);
  stateRef.current = state;
  const applyRef = useRef(apply);
  applyRef.current = apply;
  const hereRef = useRef(partnerHere);
  hereRef.current = partnerHere;
  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  const pointer = useRef<Vec>({ x: W / 2, y: H - 0.25 }); // own view, table units
  const uiRef = useRef(ui);
  uiRef.current = ui;

  const setUiIf = useCallback((n: Ui) => {
    if (!sameUi(uiRef.current, n)) {
      uiRef.current = n;
      setUi(n);
    }
  }, []);

  // ── input ──
  const overRef = state.phase === 'over';
  const pan = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .minDistance(0)
        .enabled(!readOnly && !overRef)
        .onBegin((e) => {
          pointer.current = clampView({ x: e.x / scaleRef.current, y: e.y / scaleRef.current });
        })
        .onUpdate((e) => {
          pointer.current = clampView({ x: e.x / scaleRef.current, y: e.y / scaleRef.current });
        }),
    [readOnly, overRef],
  );

  // ── the loop ──
  const round = state.round;
  const live = !readOnly && foreground;
  useEffect(() => {
    if (!live) return;
    const key = (k: 'snap' | 'paddle') => eventName(sessionId, k);
    let raf = 0;
    let stopped = false;
    let last = Date.now();
    let lastSend = 0;
    let q = 0;
    let flashUntil = 0;
    const cleanups: (() => void)[] = [];
    const mine = (v: Vec) => ({ x: v.x * scaleRef.current, y: v.y * scaleRef.current });
    const place = (sx: { value: number }, sy: { value: number }, v: Vec) => {
      const p = mine(v);
      sx.value = p.x;
      sy.value = p.y;
    };

    if (iAmHost) {
      const hs0 = state.scores[state.host] ?? 0;
      const gs0 = state.scores[state.players.a === state.host ? state.players.b : state.players.a] ?? 0;
      let sim: Sim = newSim(hs0, gs0);
      let guestTarget: Vec = startPositions().guest;
      let lastPaddleQ = -1;
      cleanups.push(
        onBroadcast(key('paddle'), (payload, from) => {
          if (from && from !== partnerId) return;
          const p = parsePaddle(payload);
          if (!p || p.q <= lastPaddleQ) return;
          lastPaddleQ = p.q;
          guestTarget = clampPaddle('guest', viewToWorld('guest', clampView(fromNorm(p))));
        }),
      );
      const frame = () => {
        if (stopped) return;
        const now = Date.now();
        const dt = Math.min((now - last) / 1000, MAX_DT);
        last = now;
        const here = hereRef.current;
        let goalHappened = false;
        if (here) {
          const r = tickSim(sim, dt, { host: clampView(pointer.current), guest: guestTarget });
          sim = r.sim;
          if (r.event === 'paddle') haptic.soft();
          if (r.goal) {
            goalHappened = true;
            flashUntil = now + 1100;
            haptic.heavy();
            const hs = sim.hostScore;
            const gs = sim.guestScore;
            const rd = stateRef.current.round;
            applyRef.current((s) => hockeySync(s as HockeyState, me, rd, hs, gs));
          }
        }
        const w = sim.world;
        // the host sees the table as simulated
        place(puckX, puckY, w.puck);
        place(myX, myY, w.host);
        place(theirX, theirY, w.guest);
        if (goalHappened || due(now, lastSend, 1000 / SNAP_HZ)) {
          lastSend = now;
          broadcast(key('snap'), encodeSnap(sim, ++q, stateRef.current.round, !here));
        }
        setUiIf({ mode: sim.mode, cd: Math.max(1, Math.ceil(sim.cd)), hs: sim.hostScore, gs: sim.guestScore, away: !here, goalFlash: now < flashUntil });
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    } else {
      let buf: Snap[] = [];
      let lastRecv = 0;
      let prevScore = (uiRef.current.hs ?? 0) + (uiRef.current.gs ?? 0);
      cleanups.push(
        onBroadcast(key('snap'), (payload, from) => {
          if (from && from !== partnerId) return;
          const w = parseSnap(payload);
          if (!w) return;
          buf = pushSnap(buf, decodeSnap(w, Date.now()));
          lastRecv = Date.now();
        }),
      );
      const frame = () => {
        if (stopped) return;
        const now = Date.now();
        if (due(now, lastSend, 1000 / PADDLE_HZ)) {
          lastSend = now;
          const n = { x: pointer.current.x / W, y: pointer.current.y / H };
          broadcast(key('paddle'), { q: ++q, x: n.x, y: n.y });
        }
        const sample = sampleSnapshots(buf, now - INTERP_DELAY_MS);
        const stale = !sample || now - lastRecv > STALE_MS || sample.snap.paused;
        // my paddle: straight from the finger (prediction); everything else: host's world rotated into my view
        place(myX, myY, clampView(pointer.current));
        if (sample) {
          place(puckX, puckY, mirror(sample.puck));
          place(theirX, theirY, mirror(sample.host));
          const sn = sample.snap;
          const total = sn.score[0] + sn.score[1];
          if (total > prevScore) {
            flashUntil = now + 1100;
            haptic.heavy();
          }
          prevScore = total;
          // guest scores are shown from the guest's point of view in the header, so keep host/guest order here
          setUiIf({ mode: sn.mode, cd: Math.max(1, Math.ceil(sn.cd)), hs: sn.score[0], gs: sn.score[1], away: stale, goalFlash: now < flashUntil });
        } else {
          setUiIf({ ...uiRef.current, away: true });
        }
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    }

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      cleanups.forEach((c) => c());
    };
    // the loop is rebuilt only when the session, role, round or liveness changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, sessionId, iAmHost, round, partnerId, me]);

  // background → stop the loop (and so the broadcasts)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => setForeground(st === 'active'));
    return () => sub.remove();
  }, []);

  const over = state.phase === 'over' || ui.mode === 'over';
  const winnerUid = state.winner ?? (ui.hs >= WIN_SCORE ? state.host : ui.gs >= WIN_SCORE ? (state.players.a === state.host ? state.players.b : state.players.a) : null);
  const myScore = iAmHost ? ui.hs : ui.gs;
  const theirScore = iAmHost ? ui.gs : ui.hs;

  const puckStyle = useAnimatedStyle(() => ({ transform: [{ translateX: puckX.value - PUCK_R * scale }, { translateY: puckY.value - PUCK_R * scale }] }));
  const myStyle = useAnimatedStyle(() => ({ transform: [{ translateX: myX.value - PADDLE_R * scale }, { translateY: myY.value - PADDLE_R * scale }] }));
  const theirStyle = useAnimatedStyle(() => ({ transform: [{ translateX: theirX.value - PADDLE_R * scale }, { translateY: theirY.value - PADDLE_R * scale }] }));

  const goalW = GOAL_W * scale;
  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Txt variant="heading" numberOfLines={1} style={styles.name}>{partnerName}</Txt>
        <View style={styles.scoreBox}>
          <Txt variant="title">{theirScore}</Txt>
          <Txt variant="small" muted> – </Txt>
          <Txt variant="title">{myScore}</Txt>
        </View>
        <Txt variant="heading" numberOfLines={1} style={styles.name}>{t.you}</Txt>
      </View>
      <Txt variant="tiny" muted center>{tpl(t.firstTo, { n: WIN_SCORE })}</Txt>

      {/* the field is direction-independent: never mirrored by RTL */}
      <View style={styles.ltr}>
        <GestureDetector gesture={pan}>
          <View style={[styles.table, { width: tw, height: th }]} accessibilityLabel={t.drag}>
            <View style={[styles.centerLine, { top: th / 2 - 1 }]} />
            <View style={[styles.circle, { width: tw * 0.3, height: tw * 0.3, borderRadius: tw * 0.15, left: tw * 0.35, top: th / 2 - tw * 0.15 }]} />
            <View style={[styles.goal, { width: goalW, left: (tw - goalW) / 2, top: 0 }]} />
            <View style={[styles.goal, { width: goalW, left: (tw - goalW) / 2, bottom: 0 }]} />
            <Animated.View style={[styles.paddle, styles.theirPaddle, { width: PADDLE_R * 2 * scale, height: PADDLE_R * 2 * scale, borderRadius: PADDLE_R * scale }, theirStyle]} />
            <Animated.View style={[styles.paddle, styles.myPaddle, { width: PADDLE_R * 2 * scale, height: PADDLE_R * 2 * scale, borderRadius: PADDLE_R * scale }, myStyle]} />
            <Animated.View style={[styles.puck, { width: PUCK_R * 2 * scale, height: PUCK_R * 2 * scale, borderRadius: PUCK_R * scale }, puckStyle]} />

            {!over && ui.mode === 'countdown' && !ui.away ? (
              <View style={[styles.overlay, styles.noTouch]}>
                <Txt variant="hero" style={styles.big}>{ui.cd}</Txt>
                <Txt variant="small" muted center>{t.drag}</Txt>
              </View>
            ) : null}
            {!over && ui.goalFlash && ui.mode !== 'play' ? (
              <View style={[styles.overlay, styles.overlayTop, styles.noTouch]}>
                <Txt variant="title" color={colors.warning}>{t.goal}</Txt>
              </View>
            ) : null}
            {ui.away && !over ? (
              <View style={[styles.overlay, styles.dim, styles.noTouch]}>
                <Txt variant="heading" center>{tpl(iAmHost ? t.waiting : t.hostAway, { name: partnerName })}</Txt>
              </View>
            ) : null}
            {over ? (
              <View style={[styles.overlay, styles.dim]}>
                <Txt variant="title" center>{winnerUid === me ? t.youWin : tpl(t.theyWin, { name: partnerName })}</Txt>
                <Txt variant="title" muted>{theirScore} – {myScore}</Txt>
                {!readOnly && state.phase === 'over' ? (
                  <Button title={t.rematch} onPress={() => applyRef.current((s) => hockeyRematch(s as HockeyState, stateRef.current.round))} />
                ) : readOnly ? (
                  <Txt variant="small" muted>{t.spectate}</Txt>
                ) : null}
              </View>
            ) : null}
          </View>
        </GestureDetector>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', gap: space.sm, paddingBottom: space.lg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', alignSelf: 'stretch', paddingHorizontal: space.lg },
  name: { flex: 1 },
  scoreBox: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.md },
  ltr: { direction: 'ltr' },
  table: { backgroundColor: '#12202B', borderRadius: radius.lg, overflow: 'hidden', borderWidth: 2, borderColor: colors.ice },
  centerLine: { position: 'absolute', left: 0, right: 0, height: 2, backgroundColor: 'rgba(143,211,255,0.35)' },
  circle: { position: 'absolute', borderWidth: 2, borderColor: 'rgba(143,211,255,0.35)' },
  goal: { position: 'absolute', height: 8, backgroundColor: colors.rose, opacity: 0.85 },
  noTouch: { pointerEvents: 'none' },
  paddle: { position: 'absolute', left: 0, top: 0, borderWidth: 3, pointerEvents: 'none' },
  myPaddle: { backgroundColor: colors.accent, borderColor: '#FFB4C2' },
  theirPaddle: { backgroundColor: colors.warning, borderColor: '#FFE2A8' },
  puck: { position: 'absolute', left: 0, top: 0, backgroundColor: '#F7EEF0', pointerEvents: 'none' },
  overlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.lg },
  overlayTop: { justifyContent: 'flex-start', paddingTop: space.xl },
  dim: { backgroundColor: colors.overlay },
  big: { fontSize: 72, lineHeight: 84 },
});
