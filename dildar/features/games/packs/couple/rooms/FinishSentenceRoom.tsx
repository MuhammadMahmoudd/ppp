import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated';
import { Button } from '@/components/Button';
import { Glass } from '@/components/Glass';
import { Input } from '@/components/Input';
import { Pressy } from '@/components/Pressy';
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
  cleanSentence, REACTIONS, SENTENCE_MAX, sentenceBothCommitted, sentenceBothRevealed, sentenceCommit, sentenceDraw,
  sentenceMakeCommit, sentencePool, sentenceReact, sentenceReveal, type SentenceMode, type SentenceState,
} from '../sentenceLogic';
import { starterById } from '../sentenceBank';
import { Segment2, Waiting, useRetryTick, useSecret, useWaitedLong } from '../ui';

type Secret = { text: string; salt: string };

const TEXT = {
  ckb: {
    intro: 'هەردووکتان یەک سەرەتای ڕستە دەبینن و لە هەمان کاتدا تەواوی دەکەن. کاتێک هەردووکتان نووسیتان، پێکەوە دەردەکەون.',
    sweet: 'شیرین', mixed: 'شیرین + ڕۆمانسی', start: 'دەستپێبکە',
    placeholder: 'ڕستەکە تەواو بکە…', send: 'ناردن 🔒', locked: 'وەڵامەکەت قفڵ کرا', waitName: 'چاوەڕێی {name}ین…', waitReveal: 'کردنەوەی وەڵامەکان…',
    you: 'تۆ', next: 'سەرەتای دواتر', skip: 'تێپەڕاندن', invalid: 'نەتوانرا بپشکنرێت', react: 'کاردانەوە بۆ وەڵامەکەی', theirReact: 'کاردانەوەی ئەو', noReact: 'چاوەڕێی کاردانەوە…',
  },
  en: {
    intro: 'You both see the same sentence starter and finish it at the same time. Your answers appear together once you have both written.',
    sweet: 'Sweet', mixed: 'Sweet + romantic', start: 'Start',
    placeholder: 'Finish the sentence…', send: 'Send 🔒', locked: 'Your answer is locked in', waitName: 'Waiting for {name}…', waitReveal: 'Opening the answers…',
    you: 'You', next: 'Next starter', skip: 'Skip', invalid: 'Could not be verified', react: 'React to their answer', theirReact: 'Their reaction', noReact: 'Waiting for a reaction…',
  },
};

export function FinishSentenceRoom({ sessionId, state, apply, me, partnerId, partnerName, locale, spicyActive, readOnly }: RoomProps<PackState>) {
  const t = usePackText(TEXT);
  const s = state as SentenceState;
  const starter = s.sid ? starterById(s.sid) : undefined;
  const slot = s.sid ? `fs.${s.round}.${s.sid}` : '';
  const [mine, setMine] = useSecret<Secret>(sessionId, slot);
  const [text, setText] = useState('');
  const [mode, setMode] = useState<SentenceMode>('sweet');
  const revealing = useRef(false);
  const [tick, retryLater] = useRetryTick();
  const iCommitted = !!s.commits[me];
  const bothRevealed = sentenceBothRevealed(s);
  const waitedLong = useWaitedLong(!!s.sid && iCommitted && !bothRevealed);

  useEffect(() => {
    setText('');
  }, [slot]);

  useEffect(() => {
    if (readOnly || !s.sid || !mine || revealing.current) return;
    if (sentenceBothCommitted(s) && !s.reveals[me]) {
      revealing.current = true;
      const round = s.round;
      apply((x) => sentenceReveal(x as SentenceState, me, mine.text, mine.salt, round))
        .then((ok) => !ok && retryLater())
        .finally(() => {
          revealing.current = false;
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, mine, me, apply, readOnly, tick]);

  const draw = (m: SentenceMode, force = false) => {
    const use: SentenceMode = spicyActive ? m : 'sweet';
    const pool = sentencePool(use, spicyActive);
    const round = s.round;
    haptic.send();
    apply((x) => sentenceDraw(x as SentenceState, pool, use, secureRandomInt, round, force));
  };

  const send = async () => {
    const clean = cleanSentence(text);
    if (!s.sid || !clean || iCommitted || readOnly) return;
    const sec: Secret = { text: clean, salt: newSalt() };
    await saveSecret(sessionId, slot, sec);
    setMine(sec);
    haptic.send();
    const round = s.round;
    const c = sentenceMakeCommit(s.sid, clean, sec.salt);
    apply((x) => sentenceCommit(x as SentenceState, me, c, round));
  };

  const react = (emoji: string) => {
    if (readOnly) return;
    haptic.select();
    const round = s.round;
    apply((x) => sentenceReact(x as SentenceState, me, emoji, round));
  };

  if (!s.sid || !starter) {
    return (
      <View style={styles.gap}>
        <Scoreboard scores={s.scores} />
        <Glass style={styles.center}>
          <Txt variant="hero" center>✍️</Txt>
          <Txt center muted>{t.intro}</Txt>
        </Glass>
        {spicyActive && <Segment2 value={mode} onChange={(v) => setMode(v as SentenceMode)} disabled={readOnly} options={[{ value: 'sweet', label: t.sweet }, { value: 'mixed', label: t.mixed }]} />}
        {!readOnly && <Button title={t.start} onPress={() => draw(mode)} />}
      </View>
    );
  }

  const card = (
    <>
      <Scoreboard scores={s.scores} round={s.round} />
      <Animated.View key={s.sid} entering={FadeIn}>
        <Glass style={styles.starter}>
          <Txt variant="title" center>{localized(starter.text, locale)}</Txt>
        </Glass>
      </Animated.View>
    </>
  );

  if (!bothRevealed) {
    return (
      <View style={styles.gap}>
        {card}
        {iCommitted ? (
          <Animated.View entering={FadeIn} style={styles.gap}>
            <Txt center>{t.locked}</Txt>
            <Waiting text={sentenceBothCommitted(s) ? t.waitReveal : tpl(t.waitName, { name: partnerName })} />
            {!readOnly && waitedLong && <Button small variant="ghost" title={t.skip} onPress={() => draw(s.mode, true)} />}
          </Animated.View>
        ) : readOnly ? null : (
          <View style={styles.gap}>
            <Input
              value={text}
              onChangeText={(v) => setText(v.slice(0, SENTENCE_MAX))}
              placeholder={t.placeholder}
              multiline
              maxLength={SENTENCE_MAX}
              style={styles.input}
              textAlignVertical="top"
            />
            <Txt variant="tiny" muted style={styles.counter}>{`${text.length}/${SENTENCE_MAX}`}</Txt>
            <Button title={t.send} disabled={!cleanSentence(text)} onPress={send} />
          </View>
        )}
      </View>
    );
  }

  const answer = (uid: string, name: string, delay: number) => {
    const r = s.reveals[uid];
    const myReaction = s.reactions[me];
    const theirReaction = s.reactions[partnerId];
    return (
      <Animated.View entering={ZoomIn.delay(delay).springify()} style={styles.col}>
        <Glass style={styles.answer}>
          <Txt variant="small" muted>{name}</Txt>
          {r?.ok ? <Txt variant="body">{r.text}</Txt> : <Txt color={colors.danger}>{t.invalid}</Txt>}
        </Glass>
        {uid === partnerId ? (
          <View style={styles.reactRow}>
            {REACTIONS.map((e) => (
              <Pressy key={e} disabled={readOnly || !r?.ok} onPress={() => react(e)} hapticStyle="none" style={[styles.react, myReaction === e && styles.reactOn]}>
                <Txt variant="heading">{e}</Txt>
              </Pressy>
            ))}
          </View>
        ) : (
          <View style={styles.reactRow}>
            {theirReaction ? (
              <Animated.View entering={ZoomIn.springify()} style={[styles.react, styles.reactOn]}><Txt variant="heading">{theirReaction}</Txt></Animated.View>
            ) : (
              <Txt variant="tiny" muted center>{t.noReact}</Txt>
            )}
          </View>
        )}
      </Animated.View>
    );
  };

  return (
    <View style={styles.gap}>
      {card}
      <View style={styles.row}>
        {answer(me, t.you, 0)}
        {answer(partnerId, partnerName, 150)}
      </View>
      <Txt variant="tiny" muted center>{t.react}</Txt>
      {!readOnly && <Button title={t.next} onPress={() => draw(s.mode)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.md },
  center: { alignItems: 'center', gap: space.sm },
  row: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  col: { flex: 1, gap: space.sm },
  starter: { minHeight: 110, justifyContent: 'center' },
  answer: { gap: space.xs, minHeight: 110 },
  input: { minHeight: 110 },
  counter: { alignSelf: 'flex-end' },
  reactRow: { flexDirection: 'row', gap: space.xs, justifyContent: 'center', minHeight: 44, alignItems: 'center' },
  react: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  reactOn: { borderColor: colors.accent, backgroundColor: 'rgba(255,77,109,0.18)' },
});
