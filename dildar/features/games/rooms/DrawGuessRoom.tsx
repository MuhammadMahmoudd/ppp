/**
 * Draw & Guess. The drawer's phone commits to a secret word, then draws on an
 * SVG canvas. While a stroke is being drawn, its points are streamed (sealed,
 * ~10 times a second) to the other phone; when the finger lifts, the finished
 * stroke is saved into the game state. The guesser types guesses; the drawer's
 * phone judges them (automatic spelling-tolerant match, or tap "correct").
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { Pressy } from '@/components/Pressy';
import { Txt } from '@/components/Txt';
import { colors, radius, space } from '@/lib/theme';
import { fmt, useStrings } from '@/lib/i18n';
import { secureRandomInt } from '@/lib/crypto';
import { haptic } from '@/lib/haptics';
import { broadcastSealed, onBroadcast, openSealed } from '@/lib/realtime';
import { useSession } from '@/lib/session';
import { textOf } from '@/features/decks/text';
import { dgClear, dgFinish, dgGuess, dgNext, dgPick, dgStroke, dgUndo, isGuessMatch, normalizeGuess, thin, type DrawState, type Stroke } from '../moreLogic';
import { DRAW_WORDS } from '../drawWords';
import { loadSecret, newSalt, saveSecret } from '../secrets';
import { Scoreboard } from '../ui/Scoreboard';
import { Stage } from '../shell/Stage';
import type { RoomProps } from './types';

const PEN_COLORS = ['#F7EEF0', '#FF4D6D', '#FFC861', '#5BD6A0', '#8FD3FF'];
const PEN_WIDTHS = [6, 14, 28]; // in 0‥1000 canvas units
type Secret = { id: string; salt: string };

function pathOf(p: number[], k: number): string {
  if (p.length < 2) return '';
  if (p.length === 2) return `M${p[0] * k} ${p[1] * k} l0.1 0`;
  let d = `M${p[0] * k} ${p[1] * k}`;
  for (let i = 2; i < p.length; i += 2) d += ` L${p[i] * k} ${p[i + 1] * k}`;
  return d;
}

function Canvas({ size, strokes, live }: { size: number; strokes: Stroke[]; live: Stroke | null }) {
  const k = size / 1000;
  const all = live ? [...strokes, live] : strokes;
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      {all.map((st, i) => (
        <Path key={i} d={pathOf(st.p, k)} stroke={PEN_COLORS[st.c] ?? PEN_COLORS[0]} strokeWidth={st.w * k} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      ))}
    </Svg>
  );
}

export function DrawGuessRoom({ sessionId, state, apply, me, partnerName, locale, readOnly }: RoomProps<DrawState>) {
  const s = useStrings();
  const { sharedKey } = useSession();
  const [size, setSize] = useState(300); // the canvas takes all the space left between the word and the tools
  const iAmDrawer = state.drawer === me;
  const slot = `dg.${state.round}`;
  const [secret, setSecret] = useState<Secret | null>(null);
  const [color, setColor] = useState(0);
  const [pen, setPen] = useState(1);
  const [live, setLive] = useState<Stroke | null>(null); // my stroke in progress
  const [remote, setRemote] = useState<(Stroke & { n: number }) | null>(null); // their stroke in progress
  const [text, setText] = useState('');
  const pts = useRef<number[]>([]);
  const lastSent = useRef(0);
  const judged = useRef(0);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    setSecret(null);
    if (iAmDrawer && state.phase !== 'pick') loadSecret<Secret>(sessionId, slot).then(setSecret);
  }, [sessionId, slot, iAmDrawer, state.phase, state.wordCommit]);

  useEffect(() => {
    judged.current = 0;
  }, [state.round]);

  const word = secret ? DRAW_WORDS.find((w) => w.id === secret.id) ?? null : null;

  // live strokes from the other phone
  useEffect(() => {
    return onBroadcast('draw:live', (payload) => {
      if (payload.id !== sessionId) return;
      const st = openSealed<Stroke>(payload, sharedKey);
      if (st && typeof payload.n === 'number') setRemote({ ...st, n: payload.n });
    });
  }, [sessionId, sharedKey]);

  const pickWord = useCallback(async () => {
    // words already drawn are remembered only on this phone, so the guesser can never read them
    const used = (await loadSecret<string[]>(sessionId, 'dg.used')) ?? [];
    const fresh = DRAW_WORDS.filter((w) => !used.includes(w.id));
    const list = fresh.length ? fresh : DRAW_WORDS;
    const w = list[secureRandomInt(list.length)];
    const sec = { id: w.id, salt: newSalt() };
    await saveSecret(sessionId, slot, sec);
    await saveSecret(sessionId, 'dg.used', [...used.filter((x) => x !== w.id), w.id].slice(-60));
    setSecret(sec);
    haptic.rigid();
    apply((x) => dgPick(x, me, sec.id, sec.salt, normalizeGuess(textOf(w.text, locale)).length));
  }, [sessionId, slot, apply, me, locale]);

  const finish = useCallback(
    (solved: boolean) => {
      if (!secret) return;
      const w = DRAW_WORDS.find((x) => x.id === secret.id);
      if (!w) return;
      haptic.success();
      apply((x) => dgFinish(x, me, solved, { id: w.id, text: w.text, salt: secret.salt }));
    },
    [secret, apply, me],
  );

  // The drawer's phone checks each new guess (spelling-tolerant, Sorani or English).
  useEffect(() => {
    if (!iAmDrawer || readOnly || state.phase !== 'drawing' || !word || state.guesses.length === judged.current) return;
    judged.current = state.guesses.length;
    if (isGuessMatch(state.guesses[state.guesses.length - 1], word.text)) finish(true);
  }, [iAmDrawer, readOnly, state.phase, state.guesses, word, finish]);

  // ── drawing gesture (drawer only) ──
  const sendLive = (final: boolean) => {
    const t = Date.now();
    if (!sharedKey || (!final && t - lastSent.current < 100)) return;
    lastSent.current = t;
    broadcastSealed('draw:live', { c: color, w: PEN_WIDTHS[pen], p: thin(pts.current) } satisfies Stroke, sharedKey, { id: sessionId, n: stateRef.current.strokes.length });
  };
  const clamp = (v: number) => Math.max(0, Math.min(1000, Math.round((v / size) * 1000)));
  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .minDistance(0)
        .enabled(iAmDrawer && !readOnly && state.phase === 'drawing')
        .onBegin((e) => {
          pts.current = [clamp(e.x), clamp(e.y)];
          setLive({ c: color, w: PEN_WIDTHS[pen], p: pts.current.slice() });
          sendLive(false);
        })
        .onUpdate((e) => {
          pts.current.push(clamp(e.x), clamp(e.y));
          setLive({ c: color, w: PEN_WIDTHS[pen], p: pts.current.slice() });
          sendLive(false);
        })
        .onFinalize(() => {
          if (!pts.current.length) return;
          const stroke: Stroke = { c: color, w: PEN_WIDTHS[pen], p: thin(pts.current) };
          pts.current = [];
          sendLive(true);
          apply((x) => dgStroke(x, me, stroke)).finally(() => setLive(null));
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [iAmDrawer, readOnly, state.phase, color, pen, size, apply, me, sharedKey],
  );

  const remoteLive = !iAmDrawer && remote && remote.n === state.strokes.length ? remote : null;
  const lastGuess = state.guesses[state.guesses.length - 1];

  const send = () => {
    if (!text.trim()) return;
    haptic.send();
    apply((x) => dgGuess(x, me, text));
    setText('');
  };

  const drawing = state.phase === 'drawing';
  return (
    <Stage
      top={
        <>
          <Scoreboard scores={state.scores} turn={state.drawer} round={state.round} label={s.games.draw.coop} />
          {drawing && iAmDrawer && word ? (
            <Animated.View entering={FadeIn} style={styles.word}>
              <Txt variant="heading" center color={colors.rose} numberOfLines={1}>{fmt(s.games.draw.yourWord, { word: textOf(word.text, locale) })}</Txt>
              {!state.strokes.length && !state.guesses.length && !readOnly && (
                <Pressy onPress={pickWord} accessibilityLabel={s.games.draw.changeWord} style={styles.swap}><Txt variant="small">🔄</Txt></Pressy>
              )}
            </Animated.View>
          ) : drawing && !iAmDrawer ? (
            <Txt variant="small" center muted numberOfLines={1}>
              {`${fmt(s.games.draw.theyDraw, { name: partnerName })}${state.wordLength ? ` · ${fmt(s.games.draw.letters, { n: state.wordLength })}` : ''}`}
            </Txt>
          ) : null}
        </>
      }
      footer={
        readOnly ? null : state.phase === 'pick' ? (
          iAmDrawer ? <Button title={s.games.draw.pickBtn} onPress={pickWord} /> : null
        ) : state.phase === 'done' ? (
          <Button title={s.games.draw.next} onPress={() => apply((x) => dgNext(x))} />
        ) : iAmDrawer ? (
          <>
            {lastGuess ? (
              <View style={styles.row}>
                <Txt style={styles.flex} variant="small" muted numberOfLines={1}>{fmt(s.games.draw.judge, { name: partnerName, guess: lastGuess })}</Txt>
                <Button title={s.games.draw.gotIt} small onPress={() => finish(true)} />
              </View>
            ) : null}
            <View style={styles.tools}>
              {PEN_COLORS.map((c, i) => (
                <Pressy key={c} hapticStyle="select" hitSlop={6} onPress={() => setColor(i)} style={[styles.swatch, { backgroundColor: c }, color === i && styles.swatchOn]} accessibilityLabel={c} />
              ))}
              {PEN_WIDTHS.map((w, i) => (
                <Pressy key={w} hapticStyle="select" hitSlop={4} onPress={() => setPen(i)} style={[styles.penBtn, pen === i && styles.penOn]} accessibilityLabel={`${w}`}>
                  <View style={{ width: 6 + i * 5, height: 6 + i * 5, borderRadius: 12, backgroundColor: colors.text }} />
                </Pressy>
              ))}
            </View>
            <View style={styles.row}>
              <Button title={s.games.draw.undo} variant="glass" small style={styles.flex} onPress={() => apply((x) => dgUndo(x, me))} disabled={!state.strokes.length} />
              <Button title={s.games.draw.clear} variant="glass" small style={styles.flex} onPress={() => apply((x) => dgClear(x, me))} disabled={!state.strokes.length} />
              <Button title={s.games.draw.giveUp} variant="ghost" small style={styles.flex} onPress={() => finish(false)} />
            </View>
          </>
        ) : (
          <>
            <Txt variant="tiny" muted center numberOfLines={1}>{state.guesses.length ? state.guesses.slice(-5).join(' · ') : ' '}</Txt>
            <View style={styles.row}>
              <View style={styles.flex}><Input value={text} onChangeText={setText} placeholder={s.games.draw.guess} onSubmitEditing={send} submitBehavior="submit" maxLength={60} /></View>
              <Button title={s.games.draw.send} onPress={send} disabled={!text.trim()} small />
            </View>
          </>
        )
      }
    >
      {state.phase === 'pick' ? (
        <>
          <Txt style={styles.pickEmoji} center>🎨</Txt>
          <Txt variant="heading" center>{iAmDrawer ? s.games.draw.pickTitle : s.games.draw.waitingWord}</Txt>
        </>
      ) : (
        <View style={styles.fill} onLayout={(e) => setSize(Math.floor(Math.min(e.nativeEvent.layout.width, e.nativeEvent.layout.height, 560)))}>
          <GestureDetector gesture={gesture}>
            <View style={[styles.canvas, { width: size, height: size }]}>
              <Canvas size={size} strokes={state.strokes} live={iAmDrawer ? live : remoteLive} />
            </View>
          </GestureDetector>
          {state.phase === 'done' && (
            <Animated.View entering={ZoomIn.springify()} style={styles.verdict}>
              {state.verified === false ? (
                <Txt variant="heading" center color={colors.danger}>{s.games.draw.invalid}</Txt>
              ) : (
                <>
                  <Txt variant="heading" center color={state.result === 'solved' ? colors.success : colors.rose}>{state.result === 'solved' ? s.games.draw.solved : s.games.draw.gaveUp}</Txt>
                  {state.word ? <Txt center>{fmt(s.games.draw.theWord, { word: textOf(state.word.text, locale) })}</Txt> : null}
                </>
              )}
            </Animated.View>
          )}
        </View>
      )}
    </Stage>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  word: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  swap: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  pickEmoji: { fontSize: 56, lineHeight: 72 },
  verdict: { position: 'absolute', bottom: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm, borderRadius: radius.lg, backgroundColor: 'rgba(11,7,9,0.88)' },
  row: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  flex: { flex: 1 },
  canvas: { alignSelf: 'center', borderRadius: radius.lg, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  tools: { flexDirection: 'row', gap: space.sm, alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: 'transparent' },
  swatchOn: { borderColor: colors.accent, transform: [{ scale: 1.15 }] },
  penBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  penOn: { backgroundColor: colors.accent },
});
