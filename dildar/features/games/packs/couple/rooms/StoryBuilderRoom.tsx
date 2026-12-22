import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { Button } from '@/components/Button';
import { Glass } from '@/components/Glass';
import { Input } from '@/components/Input';
import { Txt } from '@/components/Txt';
import { haptic } from '@/lib/haptics';
import { colors, space } from '@/lib/theme';
import { TurnPill } from '../../../ui/Scoreboard';
import { tpl, usePackText } from '../../../packText';
import type { PackState } from '../../../registry';
import type { RoomProps } from '../../../rooms/types';
import { cleanStoryLine, STORY_MAX_CHARS, STORY_MIN_LINES, storyAdd, storyCanEnd, storyEnd, storyOpeningText, storyToText, type StoryState } from '../storyLogic';
import { Waiting } from '../ui';

const TEXT = {
  ckb: {
    placeholder: 'یەک ڕستە بۆ چیرۆکەکە زیاد بکە…', add: 'زیادکردن', end: 'کۆتایی 🎬', endSure: 'دڵنیایت؟ دووبارە دابگرە', theEnd: '— کۆتایی —',
    waitName: '{name} ڕستەیەک دەنووسێت…', need: 'دوای {n} ڕستەی تر دەتوانن چیرۆکەکە کۆتایی پێبهێنن', copy: 'کۆپیکردنی چیرۆک', copied: 'کۆپی کرا ✓', you: 'تۆ',
    sentences: '{n} ڕستە', done: 'چیرۆکەکەتان تەواو بوو!',
  },
  en: {
    placeholder: 'Add one sentence to the story…', add: 'Add', end: 'The End 🎬', endSure: 'Sure? Tap again', theEnd: '— The End —',
    waitName: '{name} is writing a sentence…', need: '{n} more sentences before you can end the story', copy: 'Copy story', copied: 'Copied ✓', you: 'You',
    sentences: '{n} sentences', done: 'Your story is finished!',
  },
};

export function StoryBuilderRoom({ state, apply, me, partnerName, locale, readOnly }: RoomProps<PackState>) {
  const t = usePackText(TEXT);
  const s = state as StoryState;
  const [text, setText] = useState('');
  const [sure, setSure] = useState(false);
  const [copied, setCopied] = useState(false);
  const done = s.phase === 'done';
  const myTurn = s.turn === me;
  const colorOf = (uid: string) => (uid === me ? colors.rose : colors.ice);

  const add = () => {
    const clean = cleanStoryLine(text);
    if (!clean || !myTurn || done || readOnly) return;
    haptic.send();
    setText('');
    apply((x) => storyAdd(x as StoryState, me, clean));
  };

  const end = () => {
    if (!sure) {
      setSure(true);
      haptic.warning();
      setTimeout(() => setSure(false), 3000);
      return;
    }
    haptic.success();
    apply((x) => storyEnd(x as StoryState, me));
  };

  const copy = async () => {
    try {
      await Clipboard.setStringAsync(storyToText(s, locale));
      haptic.success();
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard unavailable */
    }
  };

  return (
    <View style={styles.gap}>
      {!done && <TurnPill mine={myTurn} name={partnerName} />}
      <Glass style={styles.page}>
        <Txt variant="heading" color={colors.warning} style={styles.opening}>{storyOpeningText(s, locale)}</Txt>
        <Txt variant="body" style={styles.flow}>
          {s.lines.map((l, i) => (
            <Txt key={i} variant="body" color={colorOf(l.by)}>{`${l.text} `}</Txt>
          ))}
        </Txt>
        {done && (
          <Animated.View entering={FadeInDown.springify()}>
            <Txt variant="heading" center color={colors.rose} style={styles.theEnd}>{t.theEnd}</Txt>
          </Animated.View>
        )}
      </Glass>
      <View style={styles.legend}>
        <Txt variant="tiny" color={colors.rose}>{t.you}</Txt>
        <Txt variant="tiny" muted>{tpl(t.sentences, { n: s.lines.length })}</Txt>
        <Txt variant="tiny" color={colors.ice}>{partnerName}</Txt>
      </View>

      {done ? (
        <Animated.View entering={FadeIn} style={styles.gap}>
          <Txt center muted>{t.done}</Txt>
          <Button title={copied ? t.copied : t.copy} onPress={copy} />
        </Animated.View>
      ) : (
        <>
          {myTurn && !readOnly ? (
            <View style={styles.gap}>
              <Input
                value={text}
                onChangeText={(v) => setText(v.slice(0, STORY_MAX_CHARS))}
                placeholder={t.placeholder}
                multiline
                maxLength={STORY_MAX_CHARS}
                style={styles.input}
                textAlignVertical="top"
              />
              <Txt variant="tiny" muted style={styles.counter}>{`${text.length}/${STORY_MAX_CHARS}`}</Txt>
              <Button title={t.add} disabled={!cleanStoryLine(text)} onPress={add} />
            </View>
          ) : (
            <Waiting text={tpl(t.waitName, { name: partnerName })} />
          )}
          {storyCanEnd(s) ? (
            !readOnly && <Button variant="glass" small title={sure ? t.endSure : t.end} onPress={end} />
          ) : (
            <Txt variant="tiny" muted center>{tpl(t.need, { n: STORY_MIN_LINES - s.lines.length })}</Txt>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.md },
  page: { gap: space.md, minHeight: 160 },
  opening: { fontStyle: 'italic' },
  flow: { lineHeight: 30 },
  theEnd: { marginTop: space.sm },
  legend: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space.sm },
  input: { minHeight: 90 },
  counter: { alignSelf: 'flex-end' },
});
