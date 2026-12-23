import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { Button } from '@/components/Button';
import { Glass } from '@/components/Glass';
import { Pressy } from '@/components/Pressy';
import { Txt } from '@/components/Txt';
import { colors, radius, space } from '@/lib/theme';
import { haptic } from '@/lib/haptics';
import { tpl, usePackText } from '../../packText';
import type { PackState } from '../../registry';
import type { RoomProps } from '../../rooms/types';
import { loadSecret, newSalt, saveSecret } from '../../secrets';
import { Stage } from '../../shell/Stage';
import { Scoreboard } from '../../ui/Scoreboard';
import { Segmented } from '../../ui/Segmented';
import {
  RPS_BEST_OF, RPS_PICKS, rpsBothCommitted, rpsCommitPick, rpsCommitment, rpsRematch, rpsReveal, rpsStart, rpsWinner, type RpsBestOf, type RpsPick, type RpsState,
} from './rpsLogic';
import { ResultCard, Waiting, useCommon, useKeys } from './ui';

const EMOJI: Record<RpsPick | 'none', string> = { rock: '✊', paper: '✋', scissors: '✌️', none: '❔' };

const text = {
  ckb: {
    pickBest: 'چەند جار یاری بکەین؟',
    bestOf: 'باشترین لە {n}',
    pick: 'هەڵبژێرە',
    nextPick: 'خولی داهاتوو: هەڵبژێرە',
    locked: 'هەڵبژاردنت داخرا 🔒',
    rock: 'بەرد',
    paper: 'کاغەز',
    scissors: 'مقەست',
    round: 'خولی {n}',
    last: 'ئەنجامی دوا خول',
    youTake: 'ئەم خولەت بردەوە 🔥',
    theyTake: '{name} ئەم خولەی برد',
    tie: 'یەکسان بوون',
    needWins: 'یەکەم کەس بگاتە {n} بردنەوە',
  },
  en: {
    pickBest: 'How many rounds?',
    bestOf: 'Best of {n}',
    pick: 'Make your pick',
    nextPick: 'Next round: make your pick',
    locked: 'Your pick is locked 🔒',
    rock: 'Rock',
    paper: 'Paper',
    scissors: 'Scissors',
    round: 'Round {n}',
    last: 'Last round',
    youTake: 'You took this round 🔥',
    theyTake: '{name} took this round',
    tie: 'Tie',
    needWins: 'First to {n} wins',
  },
};

type Secret = { pick: RpsPick; salt: string };

export function RpsRoom({ sessionId, state, apply, me, partnerId, partnerName, readOnly }: RoomProps<PackState>) {
  const s = state as RpsState;
  const t = usePackText(text);
  const c = useCommon();
  const [bestOf, setBestOf] = useState<RpsBestOf>(s.bestOf);
  const slot = `rps.${s.round}`;
  const [mine, setMine] = useState<Secret | null>(null);
  const memo = useRef<{ slot: string; sec: Secret } | null>(null);
  const revealing = useRef('');
  const picked = useRef('');
  const committed = !!s.commits[me];
  const bothIn = rpsBothCommitted(s);

  useEffect(() => {
    setMine(memo.current?.slot === slot ? memo.current.sec : null);
    if (memo.current?.slot !== slot) loadSecret<Secret>(sessionId, slot).then((x) => x && setMine(x));
  }, [sessionId, slot]);

  // both locked in → show my pick to the partner's phone (commit → reveal)
  useEffect(() => {
    if (readOnly || s.phase !== 'play' || !mine || !bothIn || s.reveals[me] || revealing.current === slot) return;
    revealing.current = slot;
    const round = s.round;
    apply((x) => rpsReveal(x as RpsState, me, mine.pick, mine.salt, round)).then((ok) => { if (!ok) revealing.current = ''; });
  }, [s, mine, bothIn, me, apply, readOnly, slot]);

  const choose = async (pick: RpsPick) => {
    if (readOnly || s.phase !== 'play' || committed || picked.current === slot) return;
    picked.current = slot;
    const sec = { pick, salt: newSalt() };
    memo.current = { slot, sec };
    setMine(sec);
    haptic.send();
    await saveSecret(sessionId, slot, sec);
    const round = s.round;
    apply((x) => rpsCommitPick(x as RpsState, me, rpsCommitment(pick, sec.salt), round));
  };

  useKeys((e) => {
    if (e.ctrlKey || e.metaKey) return;
    const k = e.key.toLowerCase();
    if (k === '1' || k === 'r') choose('rock');
    else if (k === '2' || k === 'p') choose('paper');
    else if (k === '3' || k === 's') choose('scissors');
  }, s.phase === 'play');

  const last = s.history[s.history.length - 1];
  const nameOf = (uid: string) => (uid === me ? c.you : partnerName);
  const label = (p: RpsPick) => t[p];

  const waitingFor = committed && !s.commits[partnerId];
  return (
    <Stage
      footer={
        s.phase === 'play' ? (
          <>
            <Txt variant="heading" center numberOfLines={1}>{committed ? t.locked : last ? t.nextPick : t.pick}</Txt>
            <View style={styles.row}>
              {RPS_PICKS.map((p) => {
                const on = (mine?.pick ?? null) === p && committed;
                return (
                  <Pressy key={p} disabled={readOnly || committed} onPress={() => choose(p)} accessibilityLabel={label(p)} scaleTo={0.9} style={[styles.pad, on && styles.padOn, committed && !on && styles.padOff]}>
                    <Txt style={styles.padEmoji}>{EMOJI[p]}</Txt>
                    <Txt variant="small" center>{label(p)}</Txt>
                  </Pressy>
                );
              })}
            </View>
          </>
        ) : null
      }
    >
      <Scoreboard scores={s.scores} round={s.phase === 'play' ? s.round : undefined} label={tpl(t.bestOf, { n: s.bestOf })} />

      {s.phase === 'setup' && (
        <Glass style={styles.setup}>
          <Txt variant="heading" center>{t.pickBest}</Txt>
          <Segmented value={String(bestOf) as '3' | '5' | '7'} disabled={readOnly} onChange={(v) => setBestOf(Number(v) as RpsBestOf)} options={RPS_BEST_OF.map((n) => ({ value: String(n) as '3' | '5' | '7', label: tpl(t.bestOf, { n }) }))} />
          <Txt variant="small" muted center>{tpl(t.needWins, { n: Math.floor(bestOf / 2) + 1 })}</Txt>
          {!readOnly && <Button title={c.start} onPress={() => { haptic.success(); apply((x) => rpsStart(x as RpsState, bestOf)); }} />}
        </Glass>
      )}

      {last && s.phase !== 'setup' ? (
        <Animated.View key={s.history.length} entering={ZoomIn.springify().damping(11)} style={styles.reveal}>
          <Txt variant="tiny" muted center>{t.last}</Txt>
          <View style={styles.versus}>
            {[me, partnerId].map((uid) => (
              <View key={uid} style={[styles.side, last.winner === uid && styles.winSide]}>
                <Txt style={styles.big}>{EMOJI[last.picks[uid] ?? 'none']}</Txt>
                <Txt variant="small" muted numberOfLines={1}>{nameOf(uid)}</Txt>
              </View>
            ))}
          </View>
          <Txt variant="heading" center color={last.winner === me ? colors.rose : colors.text}>
            {last.winner === 'draw' ? t.tie : last.winner === me ? t.youTake : tpl(t.theyTake, { name: partnerName })}
          </Txt>
        </Animated.View>
      ) : s.phase === 'play' ? (
        <Txt style={styles.big} center>✊ ✋ ✌️</Txt>
      ) : null}
      {s.phase === 'play' ? (
        <View style={styles.status}>
          {waitingFor ? <Waiting name={partnerName} /> : !committed && s.commits[partnerId] ? <Txt variant="small" color={colors.coral} center>{partnerName} ✓</Txt> : null}
        </View>
      ) : null}
      {s.phase === 'done' && <ResultCard winner={rpsWinner(s)} me={me} readOnly={readOnly} onRematch={() => apply((x) => rpsRematch(x as RpsState))} />}
    </Stage>
  );
}

const styles = StyleSheet.create({
  setup: { alignSelf: 'stretch', gap: space.md },
  reveal: { alignSelf: 'stretch', gap: space.sm },
  status: { minHeight: 24, justifyContent: 'center' },
  row: { flexDirection: 'row', gap: space.md },
  versus: { flexDirection: 'row', justifyContent: 'center', gap: space.lg },
  side: { flex: 1, alignItems: 'center', gap: 2, padding: space.md, borderRadius: radius.xl, borderWidth: 1, borderColor: 'transparent' },
  winSide: { borderColor: colors.accent, backgroundColor: 'rgba(255,77,109,0.14)' },
  big: { fontSize: 56, lineHeight: 72 },
  pad: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: space.md, borderRadius: radius.xl, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  padOn: { borderColor: colors.accent, backgroundColor: 'rgba(255,77,109,0.18)' },
  padOff: { opacity: 0.45 },
  padEmoji: { fontSize: 44, lineHeight: 58 },
});
