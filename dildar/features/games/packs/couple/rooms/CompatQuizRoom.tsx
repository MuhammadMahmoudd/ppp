import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated';
import { Button } from '@/components/Button';
import { Glass } from '@/components/Glass';
import { Txt } from '@/components/Txt';
import { haptic } from '@/lib/haptics';
import { colors, radius, space } from '@/lib/theme';
import { secureRandomInt } from '@/lib/crypto';
import { saveSecret, newSalt } from '../../../secrets';
import { Scoreboard } from '../../../ui/Scoreboard';
import { localized, tpl, usePackText } from '../../../packText';
import type { PackState } from '../../../registry';
import type { RoomProps } from '../../../rooms/types';
import {
  compatBothCommitted, compatCommit, compatDeal, compatMakeCommit, compatNext, compatQuestionId, compatResolved,
  compatReveal, compatStart, compatStats, compatVerdict, COMPAT_TOTAL, compatHit, compatSkipped,
  type CompatMode, type CompatState,
} from '../compatLogic';
import { quizById, type QuizQuestion } from '../quizBank';
import { OptionBtn, Segment2, Waiting, useRetryTick, useSecret, useWaitedLong } from '../ui';

type Secret = { own: number; guess: number; salt: string };

const TEXT = {
  ckb: {
    intro: 'هەر کەسێک بە نهێنی وەڵامی خۆی دەدات و وەڵامی ئەویتر دەخمێنێت. لە کۆتاییدا دەبینن چەند یەکتر دەناسن!',
    sweet: 'شیرین', mixed: 'شیرین + ڕۆمانسی', start: 'دەستپێبکە', again: 'جارێکی تر',
    yourAnswer: 'وەڵامی تۆ', guessTitle: 'ئەو چی وەڵام دەداتەوە؟', guessTitleName: '{name} چی هەڵدەبژێرێت؟', stepOwn: 'یەکەم: وەڵامی خۆت', stepGuess: 'دووەم: خەمڵاندن', back: 'گۆڕینی وەڵام',
    lock: 'قفڵکردن 🔒', locked: 'هەڵبژاردنەکانت قفڵ کران', waitName: 'چاوەڕێی {name}ین…', waitReveal: 'پشکنینی وەڵامەکان…',
    skip: 'تێپەڕاندنی ئەم پرسیارە', next: 'پرسیاری دواتر', results: 'ئەنجام ببینە', question: 'پرسیار {n} لە {total}',
    answered: 'وەڵامی دا', guessed: 'خەمڵاندی', you: 'تۆ', hit: 'ڕاست بوو! +١', miss: 'نەبوو', invalid: 'نەتوانرا بپشکنرێت', skipped: 'پرسیارەکە تێپەڕێنرا',
    final: 'گونجانی ئێوە', hitsLine: '{name}: {n} خەمڵاندنی ڕاست', draw: 'یەکسان!', winner: '{name} باشتر ئەوی ناسی', you2: 'تۆ',
  },
  en: {
    intro: 'Each of you secretly answers about yourself and guesses the other’s answer. At the end you find out how well you know each other!',
    sweet: 'Sweet', mixed: 'Sweet + romantic', start: 'Start', again: 'Play again',
    yourAnswer: 'Your answer', guessTitle: 'What will they answer?', guessTitleName: 'What will {name} pick?', stepOwn: 'Step 1: your answer', stepGuess: 'Step 2: your guess', back: 'Change my answer',
    lock: 'Lock in 🔒', locked: 'Your picks are locked', waitName: 'Waiting for {name}…', waitReveal: 'Checking the answers…',
    skip: 'Skip this question', next: 'Next question', results: 'See results', question: 'Question {n} of {total}',
    answered: 'answered', guessed: 'guessed', you: 'You', hit: 'Correct! +1', miss: 'Not quite', invalid: 'Could not be verified', skipped: 'This question was skipped',
    final: 'Your compatibility', hitsLine: '{name}: {n} correct guesses', draw: 'A tie!', winner: '{name} knew their partner better', you2: 'You',
  },
};

export function CompatQuizRoom({ sessionId, state, apply, me, partnerId, partnerName, locale, spicyActive, readOnly }: RoomProps<PackState>) {
  const t = usePackText(TEXT);
  const s = state as CompatState;
  const qid = compatQuestionId(s);
  const q = qid ? quizById(qid) : undefined;
  const slot = qid ? `compat.${s.round}.${qid}` : '';
  const [mine, setMine] = useSecret<Secret>(sessionId, slot);
  const [own, setOwn] = useState<number | null>(null);
  const [guess, setGuess] = useState<number | null>(null);
  const [mode, setMode] = useState<CompatMode>('sweet');
  const revealing = useRef(false);
  const [tick, retryLater] = useRetryTick();
  const iCommitted = !!s.commits[me];
  const resolved = compatResolved(s);
  const waitedLong = useWaitedLong(s.phase === 'play' && iCommitted && !resolved);

  useEffect(() => {
    setOwn(null);
    setGuess(null);
  }, [slot]);

  // reveal my picks once both players have locked in
  useEffect(() => {
    if (readOnly || !qid || !mine || resolved || revealing.current) return;
    if (compatBothCommitted(s) && !s.reveals[me]) {
      revealing.current = true;
      const round = s.round;
      apply((x) => compatReveal(x as CompatState, me, mine.own, mine.guess, mine.salt, round))
        .then((ok) => !ok && retryLater())
        .finally(() => {
          revealing.current = false;
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, mine, qid, me, apply, readOnly, resolved, tick]);

  const lockIn = async () => {
    if (!qid || own === null || guess === null || iCommitted || readOnly) return;
    const sec: Secret = { own, guess, salt: newSalt() };
    await saveSecret(sessionId, slot, sec);
    setMine(sec);
    haptic.send();
    const round = s.round;
    const c = compatMakeCommit(qid, own, guess, sec.salt);
    apply((x) => compatCommit(x as CompatState, me, c, round));
  };

  const start = (m: CompatMode) => {
    const use: CompatMode = spicyActive ? m : 'sweet';
    const qs = compatDeal(use, COMPAT_TOTAL, secureRandomInt);
    haptic.send();
    apply((x) => compatStart(x as CompatState, use, qs));
  };

  // ── lobby ────────────────────────────────────────────────────────────────
  if (s.phase === 'lobby') {
    return (
      <View style={styles.gap}>
        <Glass style={styles.hero}>
          <Txt variant="hero" center>🧩</Txt>
          <Txt variant="body" center muted>{t.intro}</Txt>
        </Glass>
        {spicyActive && (
          <Segment2 value={mode} onChange={(v) => setMode(v as CompatMode)} disabled={readOnly} options={[{ value: 'sweet', label: t.sweet }, { value: 'mixed', label: t.mixed }]} />
        )}
        {!readOnly && <Button title={t.start} onPress={() => start(mode)} />}
      </View>
    );
  }

  // ── final ────────────────────────────────────────────────────────────────
  if (s.phase === 'done') {
    const st = compatStats(s);
    const win = s.scores[me] === s.scores[partnerId] ? null : (s.scores[me] ?? 0) > (s.scores[partnerId] ?? 0) ? t.you2 : partnerName;
    return (
      <View style={styles.gap}>
        <Scoreboard scores={s.scores} />
        <Animated.View entering={ZoomIn.springify()}>
          <Glass style={styles.hero}>
            <Txt variant="small" muted center>{t.final}</Txt>
            <Txt variant="hero" center color={colors.rose} style={styles.pct}>{`${st.pct}%`}</Txt>
            <Txt variant="heading" center>{localized(compatVerdict(st.pct), locale)}</Txt>
          </Glass>
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(250)}>
          <Glass>
            <Txt center>{tpl(t.hitsLine, { name: t.you2, n: st.hits[me] ?? 0 })}</Txt>
            <Txt center>{tpl(t.hitsLine, { name: partnerName, n: st.hits[partnerId] ?? 0 })}</Txt>
            <Txt center muted variant="small">{win ? tpl(t.winner, { name: win }) : t.draw}</Txt>
          </Glass>
        </Animated.View>
        {!readOnly && <Button title={t.again} onPress={() => start(s.mode)} />}
      </View>
    );
  }

  // ── play ─────────────────────────────────────────────────────────────────
  if (!q) return <Waiting text={t.waitReveal} />;
  const header = (
    <>
      <Scoreboard scores={s.scores} label={tpl(t.question, { n: s.round, total: s.total })} />
      <Animated.View key={q.id} entering={FadeIn}>
        <Glass style={styles.qCard}>
          <Txt variant="title" center>{localized(q.text, locale)}</Txt>
        </Glass>
      </Animated.View>
    </>
  );

  if (resolved) {
    const r = s.history[s.round - 1];
    const last = s.round >= s.total;
    return (
      <View style={styles.gap}>
        {header}
        {r && compatSkipped(r) ? (
          <Txt center muted>{t.skipped}</Txt>
        ) : r ? (
          <>
            <ResultCard q={q} uid={me} name={t.you} other={partnerId} r={r} locale={locale} t={t} delay={0} />
            <ResultCard q={q} uid={partnerId} name={partnerName} other={me} r={r} locale={locale} t={t} delay={200} />
          </>
        ) : null}
        {!readOnly && <Button title={last ? t.results : t.next} onPress={() => apply((x) => compatNext(x as CompatState, s.round))} />}
      </View>
    );
  }

  const options = q.options;
  const step = own === null ? 'own' : 'guess';
  return (
    <View style={styles.gap}>
      {header}
      {iCommitted ? (
        <Animated.View entering={FadeIn} style={styles.gap}>
          <Txt center>{t.locked}</Txt>
          <Waiting text={compatBothCommitted(s) ? t.waitReveal : tpl(t.waitName, { name: partnerName })} />
          {!readOnly && waitedLong && <Button small variant="ghost" title={t.skip} onPress={() => apply((x) => compatNext(x as CompatState, s.round, true))} />}
        </Animated.View>
      ) : (
        <Animated.View key={step} entering={FadeIn} style={styles.gap}>
          <Txt variant="small" muted center>{step === 'own' ? t.stepOwn : t.stepGuess}</Txt>
          <Txt variant="heading" center>{step === 'own' ? t.yourAnswer : tpl(t.guessTitleName, { name: partnerName })}</Txt>
          {options.map((o, i) => (
            <OptionBtn
              key={i}
              label={localized(o, locale)}
              state={step === 'own' ? (own === i ? 'selected' : 'idle') : guess === i ? 'selected' : 'idle'}
              disabled={readOnly}
              onPress={() => (step === 'own' ? setOwn(i) : setGuess(i))}
            />
          ))}
          {step === 'guess' && (
            <View style={styles.row}>
              <Button small variant="glass" title={t.back} onPress={() => { setOwn(null); setGuess(null); }} style={styles.flex} />
              <Button title={t.lock} disabled={guess === null || readOnly} onPress={lockIn} style={styles.flex2} />
            </View>
          )}
        </Animated.View>
      )}
    </View>
  );
}

function ResultCard({ q, uid, name, other, r, locale, t, delay }: {
  q: QuizQuestion; uid: string; name: string; other: string; r: CompatState['history'][number]; locale: 'ckb' | 'en'; t: typeof TEXT.en; delay: number;
}) {
  const bad = r.bad.includes(uid);
  const hit = compatHit(r, uid, other);
  const label = (i: number | undefined) => (i !== undefined && i >= 0 && q.options[i] ? localized(q.options[i], locale) : '—');
  useEffect(() => {
    if (hit) haptic.success();
  }, [hit]);
  return (
    <Animated.View entering={FadeInDown.delay(delay).springify()}>
      <Glass>
        <Txt variant="heading">{name}</Txt>
        {bad ? (
          <Txt color={colors.danger}>{t.invalid}</Txt>
        ) : (
          <>
            <Txt variant="small" muted>{t.answered}</Txt>
            <Txt>{label(r.own[uid])}</Txt>
            <Txt variant="small" muted style={styles.mt}>{t.guessed}</Txt>
            <View style={styles.guessRow}>
              <Txt style={styles.flex}>{label(r.guess[uid])}</Txt>
              <View style={[styles.badge, hit ? styles.badgeHit : styles.badgeMiss]}>
                <Txt variant="small" color={hit ? colors.success : colors.textMuted}>{hit ? `✓ ${t.hit}` : `✗ ${t.miss}`}</Txt>
              </View>
            </View>
          </>
        )}
      </Glass>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.md },
  row: { flexDirection: 'row', gap: space.sm, alignItems: 'stretch' },
  flex: { flex: 1 },
  flex2: { flex: 2 },
  hero: { alignItems: 'center', gap: space.sm },
  pct: { fontSize: 64, lineHeight: 80 },
  qCard: { minHeight: 110, justifyContent: 'center' },
  mt: { marginTop: space.sm },
  guessRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  badge: { paddingHorizontal: space.md, paddingVertical: 4, borderRadius: radius.pill, borderWidth: 1 },
  badgeHit: { borderColor: colors.success, backgroundColor: 'rgba(91,214,160,0.14)' },
  badgeMiss: { borderColor: colors.border, backgroundColor: colors.surface },
});
