import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withSequence, withTiming, ZoomIn } from 'react-native-reanimated';
import { Button } from '@/components/Button';
import { Glass } from '@/components/Glass';
import { Pressy } from '@/components/Pressy';
import { Txt } from '@/components/Txt';
import { colors, radius, space } from '@/lib/theme';
import { haptic } from '@/lib/haptics';
import { newSeed } from '../../packKit';
import { tpl, usePackText } from '../../packText';
import type { PackState } from '../../registry';
import type { RoomProps } from '../../rooms/types';
import { Stage } from '../../shell/Stage';
import { Scoreboard } from '../../ui/Scoreboard';
import { Segmented } from '../../ui/Segmented';
import { MATH_LEVELS, MATH_QUESTIONS, genQuestions, mathAnswer, mathForce, mathStart, mathWinner, parseAnswer, type MathLevel, type MathState } from './mathLogic';
import { ResultCard, fmtMs, ltr, useCommon, useKeys, useNow } from './ui';

const text = {
  ckb: {
    pickLevel: 'ئاستی ژمێریاری',
    levels: { 1: 'ئاسان', 2: 'ناوەند', 3: 'قورس' } as Record<MathLevel, string>,
    intro: '١٠ پرسیار. هەرکەسێک خێراتر وەڵامی ڕاست بدات خاڵەکە دەبات.',
    question: 'پرسیاری {n} لە {total}',
    getReady: 'ئامادە بە…',
    answered: 'وەڵامت ڕاستە ✓',
    wrong: 'هەڵەیە، دووبارە هەوڵبدەوە',
    youPoint: 'خاڵەکە بۆ تۆ 🔥',
    theyPoint: 'خاڵەکە بۆ {name}',
    none: 'کەس وەڵامی ڕاستی نەدا',
    tie: 'یەکسان',
    skip: 'نازانم',
    cont: 'بەبێ {name} بەردەوام بە',
    final: 'کۆتایی ١٠ پرسیار',
  },
  en: {
    pickLevel: 'Difficulty',
    levels: { 1: 'Easy', 2: 'Medium', 3: 'Hard' } as Record<MathLevel, string>,
    intro: '10 questions. Whoever gives the correct answer faster takes the point.',
    question: 'Question {n} of {total}',
    getReady: 'Get ready…',
    answered: 'Correct ✓',
    wrong: 'Not quite, try again',
    youPoint: 'Point to you 🔥',
    theyPoint: 'Point to {name}',
    none: 'Nobody got it',
    tie: 'Tie',
    skip: "I don't know",
    cont: 'Continue without {name}',
    final: 'After 10 questions',
  },
};

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok'] as const;
const HARD_CAP_MS = 25000;
const GRACE_MS = 8000;
const FORCE_AFTER_MS = 15000;

export function MathRaceRoom({ state, apply, me, partnerId, partnerName, readOnly }: RoomProps<PackState>) {
  const s = state as MathState;
  const t = usePackText(text);
  const c = useCommon();
  const [level, setLevel] = useState<MathLevel>(s.level);
  const [input, setInput] = useState('');
  const [wrong, setWrong] = useState(false);
  const [shown, setShown] = useState(-1);
  const startedAt = useRef<{ q: number; t: number } | null>(null);
  const sent = useRef(-1);
  const partnerSeen = useRef<{ q: number; t: number } | null>(null);
  const mineAt = useRef<{ q: number; t: number } | null>(null);
  const shake = useSharedValue(0);
  const now = useNow(250);

  const questions = useMemo(() => (s.seed ? genQuestions(s.seed, s.level) : []), [s.seed, s.level]);
  const q = s.phase === 'play' ? questions[s.q] : undefined;
  const atMs = new Date(s.at).getTime();
  const visible = s.phase === 'play' && shown === s.q;
  const iAnswered = !!s.answers[me];
  const theyAnswered = !!s.answers[partnerId];

  // the question appears at the shared absolute time; my own stopwatch starts when it appears on MY screen
  useEffect(() => {
    if (s.phase !== 'play') return;
    const show = () => {
      startedAt.current = { q: s.q, t: performance.now() };
      sent.current = -1;
      setInput('');
      setShown(s.q);
    };
    const delay = atMs - Date.now();
    if (delay <= 0) { show(); return; }
    setShown(-1);
    const id = setTimeout(show, delay);
    return () => clearTimeout(id);
  }, [s.phase, s.q, atMs]);

  const submit = (ms: number) => {
    if (readOnly || sent.current === s.q) return;
    sent.current = s.q;
    mineAt.current = { q: s.q, t: Date.now() };
    const qi = s.q;
    apply((x) => mathAnswer(x as MathState, me, qi, ms, Date.now()));
  };

  const check = (raw: string, final: boolean) => {
    if (!q || !visible || iAnswered || readOnly) return;
    const v = parseAnswer(raw);
    if (v === q.answer) {
      haptic.success();
      submit(performance.now() - (startedAt.current?.t ?? performance.now()));
    } else if (final && raw.length > 0) {
      haptic.error();
      setWrong(true);
      shake.value = withSequence(withTiming(-10, { duration: 50 }), withTiming(10, { duration: 80 }), withTiming(0, { duration: 50 }));
      setInput('');
      setTimeout(() => setWrong(false), 900);
    }
  };

  const press = (k: (typeof KEYS)[number]) => {
    if (!visible || iAnswered || readOnly) return;
    if (k === 'del') setInput((v) => v.slice(0, -1));
    else if (k === 'ok') check(input, true);
    else {
      const next = (input + k).slice(0, 7);
      setInput(next);
      check(next, false);
    }
  };

  useKeys((e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^\d$/.test(e.key)) press(e.key as (typeof KEYS)[number]);
    else if (e.key === 'Backspace') press('del');
    else if (e.key === 'Enter') press('ok');
  }, s.phase === 'play');

  // give up automatically: too slow, or the partner answered long ago
  useEffect(() => {
    if (!visible || iAnswered || readOnly) return;
    if (theyAnswered && partnerSeen.current?.q !== s.q) partnerSeen.current = { q: s.q, t: Date.now() };
    const since = startedAt.current ? performance.now() - startedAt.current.t : 0;
    const graceUp = theyAnswered && partnerSeen.current?.q === s.q && Date.now() - partnerSeen.current.t > GRACE_MS;
    if (since > HARD_CAP_MS || graceUp) submit(-1);
  }, [now, visible, iAnswered, theyAnswered, readOnly, s.q]);

  useEffect(() => {
    setWrong(false);
  }, [s.q]);

  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));
  const last = s.history[s.history.length - 1];
  const secsToGo = Math.max(0, Math.ceil((atMs - now) / 1000));
  const showResult = !!last && s.phase !== 'setup' && (s.phase === 'done' || now < atMs || !visible);
  const stuck = iAnswered && !theyAnswered && mineAt.current?.q === s.q && now - mineAt.current.t > FORCE_AFTER_MS;
  const nameOf = (uid: string) => (uid === me ? c.you : partnerName);

  const board = <Scoreboard scores={s.scores} label={s.phase === 'play' ? tpl(t.question, { n: Math.min(s.q + 1, MATH_QUESTIONS), total: MATH_QUESTIONS }) : undefined} />;

  if (s.phase === 'setup') {
    return (
      <Stage>
        {board}
        <Glass style={styles.setup}>
          <Txt variant="heading" center>{t.pickLevel}</Txt>
          <Segmented value={String(level) as '1' | '2' | '3'} disabled={readOnly} onChange={(v) => setLevel(Number(v) as MathLevel)} options={MATH_LEVELS.map((l) => ({ value: String(l) as '1' | '2' | '3', label: t.levels[l] }))} />
          <Txt variant="small" muted center>{t.intro}</Txt>
          {!readOnly && <Button title={c.start} onPress={() => { haptic.success(); apply((x) => mathStart(x as MathState, level, newSeed(), Date.now())); }} />}
        </Glass>
      </Stage>
    );
  }

  // the keypad never leaves its place: between questions it only dims
  const canType = visible && !iAnswered && !readOnly;
  return (
    <Stage
      footer={
        <>
          <View style={[styles.pad, !canType && styles.padOff]}>
            {[0, 1, 2, 3].map((r) => (
              <View key={r} style={styles.padRow}>
                {KEYS.slice(r * 3, r * 3 + 3).map((k) => (
                  <Pressy key={k} hapticStyle="select" disabled={!canType} onPress={() => press(k)} accessibilityLabel={k} style={[styles.key, k === 'ok' && styles.keyOk]}>
                    <Txt style={[styles.keyText, ltr]}>{k === 'del' ? '⌫' : k === 'ok' ? '✓' : k}</Txt>
                  </Pressy>
                ))}
              </View>
            ))}
          </View>
          {stuck && !readOnly ? (
            <Button title={tpl(t.cont, { name: partnerName })} variant="glass" small onPress={() => { const qi = s.q; apply((x) => mathForce(x as MathState, partnerId, qi, Date.now())); }} />
          ) : (
            <Button title={t.skip} variant="ghost" small disabled={!canType} onPress={() => submit(-1)} />
          )}
        </>
      }
    >
      {board}
      {visible && q ? (
        <View style={styles.middle}>
          <Txt style={[styles.question, ltr]}>{q.text}</Txt>
          <Animated.View style={shakeStyle}>
            <Txt style={[styles.input, ltr, wrong && { color: colors.danger }, iAnswered && { color: colors.success }]}>{iAnswered ? String(q.answer) : input || ' '}</Txt>
          </Animated.View>
          <Txt variant="small" center color={wrong ? colors.danger : iAnswered ? colors.success : colors.coral}>
            {wrong ? t.wrong : iAnswered ? (theyAnswered ? t.answered : tpl(c.waiting, { name: partnerName })) : theyAnswered ? `${partnerName} ✓` : ' '}
          </Txt>
        </View>
      ) : showResult && last ? (
        <Animated.View key={`r${s.history.length}`} entering={ZoomIn.springify().damping(12)} style={styles.middle}>
          <Txt variant="title" center color={last.winner === me ? colors.rose : colors.text}>
            {last.winner === me ? t.youPoint : last.winner === partnerId ? tpl(t.theyPoint, { name: partnerName }) : last.winner === 'draw' ? t.tie : t.none}
          </Txt>
          {questions[last.q] && <Txt variant="heading" style={ltr}>{questions[last.q].text} = {questions[last.q].answer}</Txt>}
          <View style={styles.times}>
            {[me, partnerId].map((uid) => (
              <Txt key={uid} variant="small" muted style={ltr}>{nameOf(uid)}: {(last.ms[uid] ?? -1) >= 0 ? fmtMs(last.ms[uid]) : '—'}</Txt>
            ))}
          </View>
        </Animated.View>
      ) : (
        <Animated.View entering={FadeIn} style={styles.middle}>
          <Txt variant="small" muted center>{t.getReady}</Txt>
          {secsToGo > 0 && <Txt style={styles.count} center>{secsToGo}</Txt>}
        </Animated.View>
      )}
      {s.phase === 'done' && (
        <ResultCard
          winner={mathWinner(s)}
          me={me}
          readOnly={readOnly}
          notes={[t.final]}
          onRematch={() => apply((x) => ({ ...(x as MathState), phase: 'setup', scores: { [s.players.a]: 0, [s.players.b]: 0 }, history: [], answers: {}, q: 0, round: 1, updatedAt: new Date().toISOString() }))}
        />
      )}
    </Stage>
  );
}

const styles = StyleSheet.create({
  setup: { alignSelf: 'stretch', gap: space.md },
  middle: { alignItems: 'center', gap: space.sm },
  times: { flexDirection: 'row', gap: space.lg, flexWrap: 'wrap', justifyContent: 'center' },
  count: { fontSize: 72, lineHeight: 88, fontFamily: 'IBMPlexSansArabic_700Bold', color: colors.rose },
  question: { fontSize: 46, lineHeight: 60, fontFamily: 'IBMPlexSansArabic_700Bold', color: colors.text },
  input: { fontSize: 38, lineHeight: 50, minWidth: 140, minHeight: 50, fontFamily: 'IBMPlexSansArabic_600SemiBold', color: colors.rose, borderBottomWidth: 2, borderColor: colors.border },
  pad: { gap: 6, direction: 'ltr' },
  padOff: { opacity: 0.4 },
  padRow: { flexDirection: 'row', gap: 6 },
  keyText: { fontSize: 24, lineHeight: 32, fontFamily: 'IBMPlexSansArabic_600SemiBold', color: colors.text },
  key: { flex: 1, height: 52, alignItems: 'center', justifyContent: 'center', borderRadius: radius.lg, backgroundColor: colors.surfaceStrong, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  keyOk: { backgroundColor: colors.accent },
});
