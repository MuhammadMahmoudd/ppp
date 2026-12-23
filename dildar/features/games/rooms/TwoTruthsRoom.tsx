import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { Pressy } from '@/components/Pressy';
import { Txt } from '@/components/Txt';
import { colors, radius, space } from '@/lib/theme';
import { fmt, useStrings } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import { ttCorrect, ttGuess, ttLieCommit, ttNext, ttReveal, ttSubmit, type TwoTruthsState } from '../moreLogic';
import { loadSecret, newSalt, saveSecret } from '../secrets';
import { Scoreboard } from '../ui/Scoreboard';
import { Page } from '../shell/Stage';
import type { RoomProps } from './types';

type Secret = { index: number; salt: string };

export function TwoTruthsRoom({ sessionId, state, apply, me, partnerName, readOnly }: RoomProps<TwoTruthsState>) {
  const s = useStrings();
  const iAmAuthor = state.author === me;
  const slot = `tt.${state.round}`;
  const [texts, setTexts] = useState(['', '', '']);
  const [lie, setLie] = useState<number | null>(null);
  const [secret, setSecret] = useState<Secret | null>(null);
  const revealing = useRef(false);

  useEffect(() => {
    setSecret(null);
    if (iAmAuthor) loadSecret<Secret>(sessionId, slot).then(setSecret);
  }, [sessionId, slot, iAmAuthor, state.phase]);

  useEffect(() => {
    if (state.phase === 'writing') {
      setTexts(['', '', '']);
      setLie(null);
    }
  }, [state.phase, state.round]);

  // The author's phone reveals the lie as soon as a guess is in (the commitment proves it wasn't changed).
  useEffect(() => {
    if (!iAmAuthor || readOnly || state.phase !== 'guessing' || state.guess === null || !secret || revealing.current) return;
    revealing.current = true;
    apply((x) => ttReveal(x, secret.index, secret.salt)).finally(() => {
      revealing.current = false;
    });
  }, [iAmAuthor, readOnly, state.phase, state.guess, secret, apply]);

  const submit = async () => {
    if (lie === null || texts.some((t) => !t.trim())) return;
    const sec = { index: lie, salt: newSalt() };
    await saveSecret(sessionId, slot, sec);
    setSecret(sec);
    haptic.send();
    apply((x) => ttSubmit(x, me, texts, ttLieCommit(sec.index, sec.salt)));
  };

  const correct = ttCorrect(state);
  const labels = [s.games.twoTruths.s1, s.games.twoTruths.s2, s.games.twoTruths.s3];

  return (
    <Page
      footer={
        readOnly ? null : state.phase === 'writing' && iAmAuthor ? (
          <Button title={s.games.twoTruths.send} onPress={submit} disabled={lie === null || texts.some((t) => !t.trim())} />
        ) : state.phase === 'revealed' ? (
          <Button title={s.games.twoTruths.next} onPress={() => apply((x) => ttNext(x))} />
        ) : null
      }
    >
      <Scoreboard scores={state.scores} turn={state.author} round={state.round} />

      {state.phase === 'writing' && iAmAuthor && !readOnly && (
        <>
          <Txt variant="heading" center>{s.games.twoTruths.writeTitle}</Txt>
          {texts.map((t, i) => (
            <View key={i} style={styles.write}>
              <View style={styles.flex}><Input value={t} onChangeText={(v) => setTexts((a) => a.map((x, j) => (j === i ? v : x)))} placeholder={labels[i]} maxLength={200} /></View>
              <Pressy hapticStyle="select" onPress={() => setLie(i)} accessibilityLabel={`${s.games.twoTruths.lie} ${i + 1}`} accessibilityState={{ selected: lie === i }} style={[styles.lieChip, lie === i && styles.lieChipOn]}>
                <Txt variant="tiny" center color={lie === i ? colors.text : colors.textMuted}>🎭 {s.games.twoTruths.lie}</Txt>
              </Pressy>
            </View>
          ))}
          {lie === null ? <Txt variant="small" muted center>{s.games.twoTruths.pickLie}</Txt> : null}
        </>
      )}
      {state.phase === 'writing' && !iAmAuthor && <Txt center muted>{fmt(s.games.twoTruths.waitingAuthor, { name: partnerName })}</Txt>}

      {state.statements && state.phase !== 'writing' && (
        <View style={styles.gap}>
          <Txt variant="title" center>{s.games.twoTruths.guessTitle}</Txt>
          {state.statements.map((t, i) => {
            const isLie = state.lie?.index === i;
            const guessed = state.guess === i;
            const canGuess = state.phase === 'guessing' && !iAmAuthor && state.guess === null && !readOnly;
            const authorSecretLie = state.phase === 'guessing' && iAmAuthor && secret?.index === i;
            return (
              <Pressy key={i} disabled={!canGuess} onPress={() => { haptic.send(); apply((x) => ttGuess(x, me, i)); }} style={[styles.stmt, guessed && styles.stmtGuess, state.phase === 'revealed' && (isLie ? styles.stmtLie : styles.stmtTrue)]}>
                <Txt style={styles.flex}>{t}</Txt>
                <View>
                  {state.phase === 'revealed' && isLie ? <Txt variant="tiny" color={colors.rose}>🎭 {s.games.twoTruths.theLie}</Txt> : null}
                  {guessed ? <Txt variant="tiny" muted>{iAmAuthor ? fmt(s.games.twoTruths.theirGuess, { name: partnerName }) : s.games.twoTruths.yourGuess}</Txt> : null}
                  {authorSecretLie ? <Txt variant="tiny" color={colors.rose}>🎭 {s.games.twoTruths.lie}</Txt> : null}
                </View>
              </Pressy>
            );
          })}
          {state.phase === 'guessing' && iAmAuthor && <Txt center muted>{fmt(s.games.twoTruths.waitingGuess, { name: partnerName })}</Txt>}
        </View>
      )}

      {state.phase === 'revealed' && (
        <Animated.View entering={ZoomIn.springify()} style={styles.gap}>
          {state.verified === false ? (
            <Txt variant="title" center color={colors.danger}>{s.games.twoTruths.invalid}</Txt>
          ) : (
            <Txt variant="title" center color={correct ? colors.success : colors.rose}>
              {iAmAuthor ? (correct ? fmt(s.games.twoTruths.theyCorrect, { name: partnerName }) : s.games.twoTruths.theyFooled) : correct ? s.games.twoTruths.correct : s.games.twoTruths.fooled}
            </Txt>
          )}
        </Animated.View>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.md },
  flex: { flex: 1 },
  write: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  lieChip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  lieChipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  stmt: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, minHeight: 64 },
  stmtGuess: { borderColor: colors.accent },
  stmtLie: { backgroundColor: 'rgba(255,77,109,0.16)', borderColor: colors.rose },
  stmtTrue: { backgroundColor: 'rgba(91,214,160,0.10)' },
});
