import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { Button } from '@/components/Button';
import { Glass } from '@/components/Glass';
import { Txt } from '@/components/Txt';
import { colors, fonts, radius, space } from '@/lib/theme';
import { haptic } from '@/lib/haptics';
import { newSeed } from '../../packKit';
import { tpl, usePackText } from '../../packText';
import type { PackState } from '../../registry';
import type { RoomProps } from '../../rooms/types';
import { Stage } from '../../shell/Stage';
import { Scoreboard } from '../../ui/Scoreboard';
import {
  MIN_ACCURACY, cleanInput, emptyStats, isComplete, makeResult, progressPct, sentenceOf, typeStep, typingProgress, typingReport, typingStart, typingWinnerOf,
  type TypeStats, type TypingResult, type TypingState,
} from './typingLogic';
import { Progress, ResultCard, Waiting, useCommon, useNow, useThrottled } from './ui';

const text = {
  ckb: {
    intro: 'هەمان ڕستە بۆ هەردووکتان. خێراتر و بێ هەڵە بنووسە!',
    rule: 'براوە: یەکەم کەسێک کە بە ٩٠٪ یان زیاتر ڕاستی تەواوی بکات.',
    ready: 'ئامادە بە…',
    placeholder: 'لێرە بنووسە…',
    acc: 'ڕاستی',
    wpm: 'وشە لە خولەکێکدا',
    time: 'کات',
    giveUp: 'وازهێنان',
    finished: 'تەواوت کرد! 🏁',
    lowAcc: 'ڕاستییەکەت لە ٩٠٪ کەمترە، بۆیە ناژمێردرێت.',
    seconds: '{n} چرکە',
    you: 'تۆ',
    gaveUp: 'وازی هێنا',
    sec: 'چ',
  },
  en: {
    intro: 'Same sentence for both of you. Type fast and clean!',
    rule: 'Winner: first to finish with 90% accuracy or better.',
    ready: 'Get ready…',
    placeholder: 'Type here…',
    acc: 'Accuracy',
    wpm: 'Words per minute',
    time: 'Time',
    giveUp: 'Give up',
    finished: 'Finished! 🏁',
    lowAcc: 'Accuracy under 90% so this finish will not count first.',
    seconds: '{n} s',
    you: 'You',
    gaveUp: 'Gave up',
    sec: 's',
  },
};

type Live = { typed: string; stats: TypeStats };

export function TypingRaceRoom({ state, apply, me, partnerId, partnerName, locale, readOnly }: RoomProps<PackState>) {
  const s = state as TypingState;
  const t = usePackText(text);
  const c = useCommon();
  const now = useNow(100);
  const target = sentenceOf(s);
  const startMs = new Date(s.startAt).getTime();
  const [live, setLive] = useState<Live>({ typed: '', stats: emptyStats() });
  const t0 = useRef<number | null>(null);
  const reported = useRef(false);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [go, setGo] = useState(false);
  const mine = s.results[me];
  const theirs = s.results[partnerId];

  // fresh game → reset local typing state
  useEffect(() => {
    setLive({ typed: '', stats: emptyStats() });
    t0.current = null;
    reported.current = false;
    setGo(false);
    if (s.phase !== 'play') return;
    const open = () => { t0.current = performance.now(); setGo(true); setTimeout(() => inputRef.current?.focus(), 30); };
    const delay = startMs - Date.now();
    if (delay <= 0) { open(); return; }
    const id = setTimeout(open, delay);
    return () => clearTimeout(id);
  }, [s.phase, s.startAt, startMs]);

  const sendProgress = useThrottled<number>((pct) => { apply((x) => typingProgress(x as TypingState, me, pct)); }, 1000);

  const finish = (typed: string, stats: TypeStats, done: boolean) => {
    if (reported.current || readOnly) return;
    reported.current = true;
    const ms = t0.current === null ? 0 : performance.now() - t0.current;
    const r = makeResult(target, typed, stats, ms, done);
    if (done) haptic.success();
    apply((x) => typingReport(x as TypingState, me, r));
  };

  const onChange = (raw: string) => {
    if (!go || mine || readOnly || s.phase !== 'play') return;
    // pasting the sentence would not be a race (12 still allows a suggested word)
    if (Array.from(raw).length - Array.from(live.typed).length > 12) { haptic.error(); return; }
    const next = cleanInput(raw).slice(0, target.length + 12);
    const stats = typeStep(target, live.typed, next, live.stats);
    setLive({ typed: next, stats });
    if (next.length > live.typed.length && next[next.length - 1] !== target[next.length - 1]) haptic.warning();
    if (isComplete(target, next)) { finish(next, stats, true); return; }
    sendProgress(progressPct(target, next));
  };

  const myPct = mine ? mine.pct : progressPct(target, live.typed);
  const theirPct = theirs ? theirs.pct : s.progress[partnerId] ?? 0;
  const left = Math.ceil((startMs - now) / 1000);

  const chars = useMemo(() => Array.from(target), [target]);
  const typedChars = Array.from(live.typed);

  const resultLine = (r: TypingResult) => (r.done ? `${r.wpm} ${t.wpm} · ${Math.round(r.acc * 100)}% · ${tpl(t.seconds, { n: (r.ms / 1000).toFixed(1) })}` : t.gaveUp);

  if (s.phase === 'setup') {
    return (
      <Stage>
        <Scoreboard scores={s.scores} />
        <Glass style={styles.setup}>
          <Txt variant="heading" center>{t.intro}</Txt>
          <Txt variant="small" muted center>{t.rule}</Txt>
          {!readOnly && <Button title={c.start} onPress={() => { haptic.success(); apply((x) => typingStart(x as TypingState, locale === 'en' ? 'en' : 'ckb', newSeed(), Date.now())); }} />}
        </Glass>
      </Stage>
    );
  }

  const typing = s.phase === 'play' && !mine && !readOnly;
  return (
    <Stage
      top={<Progress mine={myPct} theirs={theirPct} name={partnerName} />}
      footer={
        typing ? (
          <View style={styles.entry}>
            <TextInput
              ref={inputRef}
              value={live.typed}
              onChangeText={onChange}
              editable={go}
              placeholder={t.placeholder}
              placeholderTextColor={colors.textFaint}
              autoCorrect={false}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              multiline={false}
              style={styles.input}
              accessibilityLabel={t.placeholder}
            />
            <Button title={t.giveUp} variant="glass" small onPress={() => finish(live.typed, live.stats, false)} />
          </View>
        ) : null
      }
    >
      {({ h }) => (
        <>
          <Scoreboard scores={s.scores} />
          {/* a smaller sentence when the keyboard takes half the screen */}
          <Text style={[styles.sentenceText, h < 190 && styles.sentenceSmall]} maxFontSizeMultiplier={1.2}>
            {chars.map((ch, i) => {
              const typed = typedChars[i];
              const color = typed === undefined ? colors.textMuted : typed === ch ? colors.success : colors.danger;
              const cursor = typedChars.length === i && go && !mine;
              return (
                <Text key={i} style={[{ color }, typed !== undefined && typed !== ch && styles.bad, cursor && styles.cursor]}>{ch}</Text>
              );
            })}
          </Text>
          {!go && s.phase === 'play' ? (
            <Animated.View entering={FadeIn} style={styles.ready}>
              <Txt variant="small" muted center>{t.ready}</Txt>
              <Txt style={styles.count} center>{Math.max(1, left)}</Txt>
            </Animated.View>
          ) : null}
          {s.phase === 'play' && mine ? (
            <Animated.View entering={ZoomIn.springify()} style={styles.setup}>
              <Txt variant="heading" center>{mine.done ? t.finished : t.gaveUp}</Txt>
              {mine.done ? <Txt variant="small" muted center>{resultLine(mine)}</Txt> : null}
              {mine.done && mine.acc < MIN_ACCURACY && <Txt variant="small" color={colors.warning} center>{t.lowAcc}</Txt>}
              <Waiting name={partnerName} />
            </Animated.View>
          ) : null}
          {typing && theirs ? <Txt variant="small" color={colors.coral} center>{partnerName}: {resultLine(theirs)}</Txt> : null}
          {s.phase === 'done' && (
            <ResultCard
              winner={typingWinnerOf(s)}
              me={me}
              readOnly={readOnly}
              notes={[me, partnerId].flatMap((uid) => (s.results[uid] ? [`${uid === me ? c.you : partnerName}: ${resultLine(s.results[uid])}`] : []))}
              onRematch={() => apply((x) => ({ ...(x as TypingState), phase: 'setup', results: {}, progress: {}, round: (x as TypingState).round + 1, updatedAt: new Date().toISOString() }))}
            />
          )}
        </>
      )}
    </Stage>
  );
}

const styles = StyleSheet.create({
  setup: { alignSelf: 'stretch', gap: space.md },
  entry: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  ready: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(11,7,9,0.72)' },
  sentenceSmall: { fontSize: 18, lineHeight: 29 },
  count: { fontSize: 64, lineHeight: 80, fontFamily: fonts.bold, color: colors.rose },
  sentenceText: { fontFamily: fonts.regular, fontSize: 22, lineHeight: 38, textAlign: 'center', writingDirection: 'auto' },
  bad: { textDecorationLine: 'underline' },
  cursor: { backgroundColor: 'rgba(255,107,139,0.35)' },
  input: { flex: 1, minWidth: 0, height: 50, paddingHorizontal: space.lg, borderRadius: radius.lg, backgroundColor: colors.surfaceStrong, borderWidth: 1, borderColor: colors.accent, color: colors.text, fontFamily: fonts.regular, fontSize: 18, textAlign: 'auto' },
});
