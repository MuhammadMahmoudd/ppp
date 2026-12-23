import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { Button } from '@/components/Button';
import { Glass } from '@/components/Glass';
import { Txt } from '@/components/Txt';
import { colors, space } from '@/lib/theme';
import { fmt, useStrings } from '@/lib/i18n';
import { secureRandomInt } from '@/lib/crypto';
import { haptic } from '@/lib/haptics';
import { promptPool } from '@/features/decks/pools';
import { textOf } from '@/features/decks/text';
import { nhieBothCommitted, nhieCommit, nhieDraw, nhieResult, nhieReveal, nhieSetPool, type NhieAnswer, type NhieState } from '../moreLogic';
import { loadSecret, newSalt, saveSecret } from '../secrets';
import { Segmented } from '../ui/Segmented';
import { Scoreboard } from '../ui/Scoreboard';
import { Page } from '../shell/Stage';
import { Intro } from '../ui/Intro';
import type { RoomProps } from './types';

type Secret = { answer: NhieAnswer; salt: string };

export function NeverHaveIRoom({ sessionId, state, apply, me, partnerId, partnerName, locale, spicyActive, readOnly }: RoomProps<NhieState>) {
  const s = useStrings();
  const st = state.statement;
  const slot = st ? `nhie.${state.round}.${st.id}` : '';
  const [mine, setMine] = useState<Secret | null>(null);
  const revealing = useRef(false);
  const pool = state.pool === 'spicy' && !spicyActive ? 'sweet' : state.pool;

  useEffect(() => {
    setMine(null);
    if (slot) loadSecret<Secret>(sessionId, slot).then(setMine);
  }, [sessionId, slot]);

  // Auto-reveal once both answers are locked in.
  useEffect(() => {
    if (!st || !mine || readOnly || revealing.current) return;
    if (nhieBothCommitted(state) && !state.reveals[me]) {
      revealing.current = true;
      apply((x) => nhieReveal(x, me, mine.answer, mine.salt)).finally(() => {
        revealing.current = false;
      });
    }
  }, [state, mine, st, me, apply, readOnly]);

  const choose = async (answer: NhieAnswer) => {
    if (!st || state.commits[me]) return;
    const sec = { answer, salt: newSalt() };
    await saveSecret(sessionId, slot, sec);
    setMine(sec);
    haptic.send();
    apply((x) => nhieCommit(x, me, sec.answer, sec.salt));
  };

  const result = nhieResult(state);
  const iCommitted = !!state.commits[me];
  const draw = () => apply((x) => nhieDraw(x, promptPool('never_have_i', pool, spicyActive), secureRandomInt));
  const answerLabel = (a: NhieAnswer | undefined, you: boolean) =>
    a === 'have' ? (you ? s.games.nhie.youHave : fmt(s.games.nhie.theyHave, { name: partnerName })) : a === 'not' ? (you ? s.games.nhie.youNot : fmt(s.games.nhie.theyNot, { name: partnerName })) : '';
  const summary = !result.complete
    ? ''
    : !result.valid
      ? s.games.nhie.invalid
      : result.both
        ? s.games.nhie.bothHave
        : result.answers[me] === 'have'
          ? s.games.nhie.onlyYou
          : result.answers[partnerId] === 'have'
            ? fmt(s.games.nhie.onlyThem, { name: partnerName })
            : s.games.nhie.neither;

  return (
    <Page
      footer={
        <View style={styles.foot}>
      {st && !readOnly && !iCommitted && (
        <View style={styles.row}>
          <Button title={s.games.nhie.have} onPress={() => choose('have')} style={styles.flex} />
          <Button title={s.games.nhie.not} onPress={() => choose('not')} variant="glass" style={styles.flex} />
        </View>
      )}
      {st && !result.complete && iCommitted && (
        <Animated.View entering={FadeIn}>
          <Txt center>{s.games.nhie.locked}</Txt>
          {!state.commits[partnerId] && <Txt center muted variant="small">{fmt(s.games.nhie.waiting, { name: partnerName })}</Txt>}
        </Animated.View>
      )}
      {!readOnly && (!st || result.complete) && (
        promptPool('never_have_i', pool, spicyActive).length ? (
          <Button title={s.games.nhie.draw} onPress={draw} />
        ) : (
          <Txt muted center>{s.games.nhie.emptySpicy}</Txt>
        )
      )}
        </View>
      }
    >
      <Scoreboard scores={state.scores} round={state.round} label={fmt(s.games.nhie.stat, { n: state.both })} />
      {!st ? <Intro game="never_have_i" emoji="🙈" /> : null}
      {spicyActive && (
        <Segmented
          value={pool}
          disabled={readOnly || (!!st && !result.complete)}
          onChange={(v) => apply((x) => nhieSetPool(x, v))}
          options={[{ value: 'sweet', label: s.games.nhie.sweet }, { value: 'spicy', label: s.games.nhie.spicy }]}
        />
      )}

      {st ? (
        <Animated.View key={st.id} entering={FadeIn}>
          <Glass style={styles.card}>
            <Txt style={styles.emoji}>🙈</Txt>
            <Txt variant="title" center>{textOf(st.text, locale)}</Txt>
          </Glass>
        </Animated.View>
      ) : null}

      {result.complete && (
        <Animated.View entering={ZoomIn.springify()} style={styles.gap}>
          {result.valid && (
            <View style={styles.answers}>
              <Txt center color={result.answers[me] === 'have' ? colors.rose : colors.textMuted}>{answerLabel(result.answers[me], true)}</Txt>
              <Txt center color={result.answers[partnerId] === 'have' ? colors.rose : colors.textMuted}>{answerLabel(result.answers[partnerId], false)}</Txt>
            </View>
          )}
          <Txt variant="title" center color={result.both ? colors.rose : colors.text}>{summary}</Txt>
        </Animated.View>
      )}

    </Page>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.md },
  row: { flexDirection: 'row', gap: space.md },
  flex: { flex: 1 },
  foot: { minHeight: 54, justifyContent: 'center' },
  card: { minHeight: 150, justifyContent: 'center', alignItems: 'center', gap: space.md },
  emoji: { fontSize: 40, lineHeight: 52 },
  answers: { gap: 2 },
});
