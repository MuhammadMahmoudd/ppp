/**
 * Air hockey room. Each phone simulates the puck while it is on its own half
 * (airHockeyNet.ts), so your own hits never lag. The guest sees the table rotated
 * by 180°, so everyone plays at the bottom. Only score / phase / winner go through
 * `apply` (from the host, on each goal). Puck positions are not secret, so they use
 * the plain fast channel.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { Txt } from '@/components/Txt';
import { haptic } from '@/lib/haptics';
import { broadcast, onBroadcast } from '@/lib/realtime';
import { colors, radius, space } from '@/lib/theme';
import { tpl, usePackText } from '../../packText';
import type { PackState } from '../../registry';
import type { RoomProps } from '../../rooms/types';
import { hockeyRematch, hockeySync, type HockeyState } from './airHockeyLogic';
import { SEND_HZ, eventName, isAway, newPeer, packetOf, parsePacket, receive, shownPuck, tickPeer } from './airHockeyNet';
import { GOAL_W, H, PADDLE_R, PUCK_R, W, WIN_SCORE, clampView, mirror, viewToWorld, type Vec } from './airHockeyPhysics';
import { Stage, type Area } from '../../shell/Stage';
import { outcomeOf, useRoomResult, useRoomStrip } from '../../shell/roomUi';

const TEXT = {
  ckb: {
    firstTo: 'یەکەم کەس بگاتە {n} دەباتەوە',
    drag: 'پەنجەت بجوڵێنە بۆ جوڵاندنی دەستەکەت',
    goal: 'گۆڵ! ⚽',
    hostAway: '{name} لێرە نییە — چاوەڕێی دەکەین…',
  },
  en: {
    firstTo: 'First to {n} wins',
    drag: 'Drag your finger to move your paddle',
    goal: 'GOAL! ⚽',
    hostAway: '{name} is away — waiting…',
  },
};

type Ui = { mode: 'countdown' | 'play' | 'over'; cd: number; hs: number; gs: number; away: boolean; goalFlash: boolean };
const UI0: Ui = { mode: 'countdown', cd: 3, hs: 0, gs: 0, away: false, goalFlash: false };
const sameUi = (a: Ui, b: Ui) => a.mode === b.mode && a.cd === b.cd && a.hs === b.hs && a.gs === b.gs && a.away === b.away && a.goalFlash === b.goalFlash;

export function AirHockeyRoom(props: RoomProps<PackState>) {
  const { sessionId, apply, me, partnerId, partnerName, readOnly } = props;
  const state = props.state as HockeyState;
  const t = usePackText(TEXT);
  const iAmHost = state.host === me;
  const side = iAmHost ? 'host' : 'guest';
  const [area, setArea] = useState<Area>({ w: 320, h: 420 });
  const tw = Math.floor(Math.min(area.w, area.h / (H / W), 460));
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
  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  const grab = useRef<Vec>({ x: 0, y: 0 });
  const paddle = useRef<Vec>({ x: W / 2, y: H - 0.25 }); // where my paddle is drawn, own view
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
          // grab the paddle where it is: near it the finger keeps its distance, far away it jumps over
          const f = { x: e.x / scaleRef.current, y: e.y / scaleRef.current };
          const off = { x: paddle.current.x - f.x, y: paddle.current.y - f.y };
          grab.current = Math.hypot(off.x, off.y) < PADDLE_R * 2.4 ? off : { x: 0, y: -PADDLE_R * 0.6 };
          pointer.current = clampView({ x: f.x + grab.current.x, y: f.y + grab.current.y });
        })
        .onUpdate((e) => {
          pointer.current = clampView({ x: e.x / scaleRef.current + grab.current.x, y: e.y / scaleRef.current + grab.current.y });
        }),
    [readOnly, overRef],
  );

  // ── the loop ──
  const round = state.round;
  const live = !readOnly && foreground;
  useEffect(() => {
    if (!live) return;
    const channel = eventName(sessionId);
    const guestUid = state.players.a === state.host ? state.players.b : state.players.a;
    const peer = newPeer(side, 1 + Math.floor(Math.random() * 1e9), round, state.scores[state.host] ?? 0, state.scores[guestUid] ?? 0);
    let raf = 0;
    let stopped = false;
    let last = Date.now();
    let lastSend = 0;
    let flashUntil = 0;
    const view = (v: Vec): Vec => (iAmHost ? v : mirror(v));
    const place = (sx: { value: number }, sy: { value: number }, v: Vec) => {
      sx.value = v.x * scaleRef.current;
      sy.value = v.y * scaleRef.current;
    };
    const onGoal = () => {
      flashUntil = Date.now() + 1200;
      haptic.heavy();
      if (!iAmHost) return;
      const { hostScore, guestScore } = peer.sim;
      applyRef.current((s) => hockeySync(s as HockeyState, me, round, hostScore, guestScore));
    };
    const off = onBroadcast(channel, (payload, from) => {
      if (from && from !== partnerId) return;
      const pk = parsePacket(payload);
      if (pk && receive(peer, pk, Date.now())) onGoal();
    });
    const frame = () => {
      if (stopped) return;
      const now = Date.now();
      const r = tickPeer(peer, now, (now - last) / 1000, viewToWorld(side, clampView(pointer.current)));
      last = now;
      if (r.event === 'paddle') haptic.soft();
      if (r.goal) onGoal();
      const w = peer.sim.world;
      paddle.current = view(w[side]);
      place(puckX, puckY, view(shownPuck(peer)));
      place(myX, myY, paddle.current);
      place(theirX, theirY, view(iAmHost ? w.guest : w.host));
      if (r.urgent || now - lastSend >= 1000 / SEND_HZ - 2) {
        lastSend = now;
        broadcast(channel, packetOf(peer, now));
      }
      setUiIf({
        mode: peer.sim.mode, cd: Math.max(1, Math.ceil(peer.sim.cd)), hs: peer.sim.hostScore, gs: peer.sim.guestScore,
        away: isAway(peer, now) || (!iAmHost && peer.peerPaused), goalFlash: now < flashUntil,
      });
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      off();
    };
    // the loop is rebuilt only when the session, role, round or liveness changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, sessionId, iAmHost, round, partnerId, me]);

  // background → stop the loop (and so the broadcasts)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => setForeground(st === 'active'));
    return () => sub.remove();
  }, []);

  const over = readOnly || state.phase === 'over' || ui.mode === 'over';
  const guestId = state.players.a === state.host ? state.players.b : state.players.a;
  useRoomStrip({ points: { [state.host]: ui.hs, [guestId]: ui.gs }, label: tpl(t.firstTo, { n: WIN_SCORE }), tint: { [me]: colors.accent, [partnerId]: colors.warning } });
  useRoomResult(outcomeOf(state.phase === 'over' ? state.winner : null, me), {
    delayMs: 900, rematch: readOnly ? undefined : () => apply((s) => hockeyRematch(s as HockeyState, round)),
  });

  const puckStyle = useAnimatedStyle(() => ({ transform: [{ translateX: puckX.value - PUCK_R * scale }, { translateY: puckY.value - PUCK_R * scale }] }));
  const myStyle = useAnimatedStyle(() => ({ transform: [{ translateX: myX.value - PADDLE_R * scale }, { translateY: myY.value - PADDLE_R * scale }] }));
  const theirStyle = useAnimatedStyle(() => ({ transform: [{ translateX: theirX.value - PADDLE_R * scale }, { translateY: theirY.value - PADDLE_R * scale }] }));

  const goalW = GOAL_W * scale;
  return (
    <Stage>
      {(a) => (
        <>
      <Measure area={a} onArea={setArea} />
      {/* the field is direction-independent: never mirrored by RTL */}
      <View style={styles.ltr}>
        <GestureDetector gesture={pan}>
          <View testID="hockey-table" style={[styles.table, { width: tw, height: th }]} accessibilityLabel={t.drag}>
            <View style={[styles.centerLine, { top: th / 2 - 1 }]} />
            <View style={[styles.circle, { width: tw * 0.3, height: tw * 0.3, borderRadius: tw * 0.15, left: tw * 0.35, top: th / 2 - tw * 0.15 }]} />
            <View style={[styles.goal, { width: goalW, left: (tw - goalW) / 2, top: 0 }]} />
            <View style={[styles.goal, { width: goalW, left: (tw - goalW) / 2, bottom: 0 }]} />
            <Animated.View style={[styles.paddle, styles.theirPaddle, { width: PADDLE_R * 2 * scale, height: PADDLE_R * 2 * scale, borderRadius: PADDLE_R * scale }, theirStyle]} />
            <Animated.View style={[styles.paddle, styles.myPaddle, { width: PADDLE_R * 2 * scale, height: PADDLE_R * 2 * scale, borderRadius: PADDLE_R * scale }, myStyle]} />
            <Animated.View testID="hockey-puck" style={[styles.puck, { width: PUCK_R * 2 * scale, height: PUCK_R * 2 * scale, borderRadius: PUCK_R * scale }, puckStyle]} />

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
                <Txt variant="heading" center>{tpl(t.hostAway, { name: partnerName })}</Txt>
              </View>
            ) : null}
          </View>
        </GestureDetector>
      </View>
        </>
      )}
    </Stage>
  );
}

/** hands the free area up, because the loop needs the scale too */
function Measure({ area, onArea }: { area: Area; onArea: (a: Area) => void }) {
  useEffect(() => onArea(area), [area, onArea]);
  return null;
}

const styles = StyleSheet.create({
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
