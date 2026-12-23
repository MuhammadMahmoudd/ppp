import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { Button } from '@/components/Button';
import { Glass } from '@/components/Glass';
import { Txt } from '@/components/Txt';
import { colors, fonts, radius, space } from '@/lib/theme';
import { haptic } from '@/lib/haptics';
import { pressNow } from '@/lib/pressNow';
import { rng } from '../../packKit';
import { tpl, usePackText } from '../../packText';
import type { PackState } from '../../registry';
import type { RoomProps } from '../../rooms/types';
import { Stage } from '../../shell/Stage';
import { Scoreboard } from '../../ui/Scoreboard';
import { REACTION_BEST_OF, REACTION_MISS_MS, reactionBegin, reactionRematch, reactionReport, reactionWinner, type ReactionEntry, type ReactionState } from './reactionLogic';
import { ResultCard, Waiting, fmtMs, ltr, useCommon, useKeys } from './ui';

const text = {
  ckb: {
    intro: 'کاتێک شاشەکە سەوز بوو، زووترین شت بکە و دەستی لێ بدە! پێش سەوز بوون دەستت لێدا؟ ئەو خولە دەدۆڕێنیت.',
    bestOf: 'باشترین لە {n}',
    wait: 'چاوەڕێ بکە…',
    waitSub: 'هێشتا مەیدە',
    go: 'ئێستا!',
    tooEarly: 'زوو بوو! 😬',
    sent: 'ناردرا',
    next: 'خولی داهاتوو',
    startRound: 'دەستپێکردنی خول',
    last: 'دوا خول',
    early: 'زوو دەستی لێدا',
    miss: 'درەنگ بوو',
    youTake: 'ئەم خولەت بردەوە 🔥',
    theyTake: '{name} ئەم خولەی برد',
    tie: 'یەکسان',
    yourTime: 'کاتی تۆ',
  },
  en: {
    intro: 'When the screen turns green, tap as fast as you can! Tap before green and you lose the round.',
    bestOf: 'Best of {n}',
    wait: 'Wait for it…',
    waitSub: "Don't tap yet",
    go: 'NOW!',
    tooEarly: 'Too early! 😬',
    sent: 'Sent',
    next: 'Next round',
    startRound: 'Start round',
    last: 'Last round',
    early: 'tapped too early',
    miss: 'too slow',
    youTake: 'You took this round 🔥',
    theyTake: '{name} took this round',
    tie: 'Tie',
    yourTime: 'Your time',
  },
};

type Stage = 'idle' | 'wait' | 'go' | 'done';

export function ReactionRaceRoom({ state, apply, me, partnerId, partnerName, readOnly }: RoomProps<PackState>) {
  const s = state as ReactionState;
  const t = usePackText(text);
  const c = useCommon();
  const [stage, setStage] = useState<Stage>('idle');
  const [myMs, setMyMs] = useState<number | null>(null);
  const [early, setEarly] = useState(false);
  const greenAt = useRef(0);
  const sentRound = useRef(-1);
  const goMs = new Date(s.goAt).getTime();
  const live = s.phase === 'live';

  const report = (e: ReactionEntry, round: number) => {
    if (sentRound.current === round) return;
    sentRound.current = round;
    apply((x) => reactionReport(x as ReactionState, me, round, e));
  };

  useEffect(() => {
    sentRound.current = -1;
    setMyMs(null);
    setEarly(false);
    if (!live || readOnly) { setStage('idle'); return; }
    const round = s.round;
    setStage('wait');
    let missTimer: ReturnType<typeof setTimeout> | undefined;
    const turnGreen = () => {
      greenAt.current = performance.now();
      setStage('go');
      haptic.heavy();
      missTimer = setTimeout(() => report({ miss: true }, round), REACTION_MISS_MS);
    };
    const delay = goMs - Date.now();
    const id = delay <= 0 ? setTimeout(turnGreen, 0) : setTimeout(turnGreen, delay);
    return () => { clearTimeout(id); if (missTimer) clearTimeout(missTimer); };
  }, [live, s.round, goMs, readOnly]);

  // the round was decided (e.g. the partner tapped early): stop waiting
  useEffect(() => {
    if (!live && stage !== 'idle') setStage('done');
  }, [live, stage]);

  const tap = () => {
    if (readOnly || !live || sentRound.current === s.round) return;
    if (stage === 'wait') {
      haptic.error();
      setEarly(true);
      setStage('done');
      report({ early: true }, s.round);
    } else if (stage === 'go') {
      const ms = Math.max(1, Math.round(performance.now() - greenAt.current));
      haptic.success();
      setMyMs(ms);
      setStage('done');
      report({ ms }, s.round);
    }
  };

  useKeys((e) => {
    if (e.code === 'Space' || e.key === 'Enter') { e.preventDefault(); tap(); }
  }, live);

  const last = s.history[s.history.length - 1];
  const entryText = (e: ReactionEntry | undefined) => (!e ? '—' : 'ms' in e ? fmtMs(e.ms) : 'early' in e ? t.early : t.miss);
  const nameOf = (uid: string) => (uid === me ? c.you : partnerName);
  const canStart = !readOnly && (s.phase === 'setup' || s.phase === 'ready');
  const bg = stage === 'go' ? 'rgba(91,214,160,0.85)' : stage === 'wait' ? 'rgba(201,24,74,0.55)' : colors.surface;

  return (
    <Stage
      footerHeight={live ? 0 : 54}
      footer={canStart ? <Button title={s.phase === 'setup' ? c.start : t.next} onPress={() => { haptic.send(); apply((x) => reactionBegin(x as ReactionState, Date.now(), rng(1000) / 1000)); }} /> : null}
    >
      <Scoreboard scores={s.scores} round={s.phase === 'live' || s.phase === 'ready' ? s.round : undefined} label={tpl(t.bestOf, { n: REACTION_BEST_OF })} />

      {live && !readOnly && (
        <Pressable {...pressNow} onPressIn={tap} accessibilityRole="button" accessibilityLabel={t.go} style={[styles.zone, { backgroundColor: bg }]}>
          {stage === 'wait' && <Animated.View entering={FadeIn} style={styles.center}><Txt variant="title" center>{t.wait}</Txt><Txt variant="small" muted center>{t.waitSub}</Txt></Animated.View>}
          {stage === 'go' && <Animated.View entering={ZoomIn.springify()} style={styles.center}><Txt style={styles.goText} center color={colors.bg}>{t.go}</Txt></Animated.View>}
          {stage === 'done' && (
            <Animated.View entering={FadeIn} style={styles.center}>
              {early ? <Txt variant="title" center color={colors.danger}>{t.tooEarly}</Txt> : myMs !== null ? <><Txt variant="small" muted center>{t.yourTime}</Txt><Txt style={[styles.ms, ltr]}>{fmtMs(myMs)}</Txt></> : <Txt variant="heading" center>{t.sent}</Txt>}
              <Waiting name={partnerName} />
            </Animated.View>
          )}
        </Pressable>
      )}

      {live && readOnly && <Txt variant="heading" center>{t.wait}</Txt>}

      {(s.phase === 'setup') && (
        <Glass style={styles.gap}><Txt style={styles.bolt} center>⚡</Txt><Txt center>{t.intro}</Txt></Glass>
      )}

      {last && !live && (
        <Animated.View key={s.history.length} entering={ZoomIn.springify().damping(12)} style={styles.stretch}>
          <Glass style={styles.gap}>
            <Txt variant="tiny" muted center>{t.last}</Txt>
            <Txt variant="heading" center color={last.winner === me ? colors.rose : colors.text}>
              {last.winner === 'draw' ? t.tie : last.winner === me ? t.youTake : tpl(t.theyTake, { name: partnerName })}
            </Txt>
            <View style={styles.times}>
              {[me, partnerId].map((uid) => (
                <View key={uid} style={[styles.time, last.winner === uid && styles.timeWin]}>
                  <Txt variant="tiny" muted>{nameOf(uid)}</Txt>
                  <Txt variant="heading" style={ltr}>{entryText(last.entries[uid])}</Txt>
                </View>
              ))}
            </View>
          </Glass>
        </Animated.View>
      )}

      {s.phase === 'done' && <ResultCard winner={reactionWinner(s)} me={me} readOnly={readOnly} onRematch={() => apply((x) => reactionRematch(x as ReactionState))} />}
    </Stage>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.md, alignSelf: 'stretch' },
  stretch: { alignSelf: 'stretch' },
  bolt: { fontSize: 48, lineHeight: 60 },
  zone: { flex: 1, alignSelf: 'stretch', borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center', padding: space.lg, borderWidth: 1, borderColor: colors.border },
  center: { alignItems: 'center', gap: space.sm },
  goText: { fontSize: 56, lineHeight: 72, fontFamily: fonts.bold },
  ms: { fontSize: 44, lineHeight: 58, fontFamily: fonts.bold, color: colors.text },
  times: { flexDirection: 'row', gap: space.md },
  time: { flex: 1, alignItems: 'center', padding: space.md, borderRadius: radius.lg, borderWidth: 1, borderColor: 'transparent', backgroundColor: colors.surface },
  timeWin: { borderColor: colors.accent, backgroundColor: 'rgba(255,77,109,0.14)' },
});
