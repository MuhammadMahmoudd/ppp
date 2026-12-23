import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { Glass } from '@/components/Glass';
import { Pressy } from '@/components/Pressy';
import { Txt } from '@/components/Txt';
import { colors, radius, space } from '@/lib/theme';
import { fmt, useStrings } from '@/lib/i18n';
import { secureRandomInt } from '@/lib/crypto';
import { haptic } from '@/lib/haptics';
import { useSession } from '@/lib/session';
import { promptPool } from '@/features/decks/pools';
import { textOf } from '@/features/decks/text';
import { whoBothCommitted, whoCommit, whoDraw, whoResult, whoReveal, whoSetPool, type WhoState } from '../moreLogic';
import { loadSecret, newSalt, saveSecret } from '../secrets';
import { Segmented } from '../ui/Segmented';
import { Scoreboard } from '../ui/Scoreboard';
import { Page } from '../shell/Stage';
import { Intro } from '../ui/Intro';
import type { RoomProps } from './types';

type Secret = { pick: string; salt: string };

export function WhoMoreRoom({ sessionId, state, apply, me, partnerId, partnerName, locale, spicyActive, readOnly }: RoomProps<WhoState>) {
  const s = useStrings();
  const { me: myProfile, partner } = useSession();
  const q = state.prompt;
  const slot = q ? `who.${state.round}.${q.id}` : '';
  const [mine, setMine] = useState<Secret | null>(null);
  const revealing = useRef(false);
  const pool = state.pool === 'spicy' && !spicyActive ? 'sweet' : state.pool;

  useEffect(() => {
    setMine(null);
    if (slot) loadSecret<Secret>(sessionId, slot).then(setMine);
  }, [sessionId, slot]);

  useEffect(() => {
    if (!q || !mine || readOnly || revealing.current) return;
    if (whoBothCommitted(state) && !state.reveals[me]) {
      revealing.current = true;
      apply((x) => whoReveal(x, me, mine.pick, mine.salt)).finally(() => {
        revealing.current = false;
      });
    }
  }, [state, mine, q, me, apply, readOnly]);

  const choose = async (pick: string) => {
    if (!q || state.commits[me]) return;
    const sec = { pick, salt: newSalt() };
    await saveSecret(sessionId, slot, sec);
    setMine(sec);
    haptic.send();
    apply((x) => whoCommit(x, me, sec.pick, sec.salt));
  };

  const result = whoResult(state);
  const iCommitted = !!state.commits[me];

  const person = (uid: string, name: string, profile: typeof myProfile) => {
    const mineHere = (result.complete ? result.picks[me] : mine?.pick) === uid;
    const theirsHere = result.complete && result.picks[partnerId] === uid;
    return (
      <Pressy disabled={readOnly || iCommitted || !q} onPress={() => choose(uid)} style={[styles.person, mineHere && styles.personMine]}>
        <Avatar profile={profile} size={64} ring={mineHere || theirsHere} />
        <Txt variant="heading" center numberOfLines={1}>{name}</Txt>
        <View style={styles.who}>
          {mineHere && <Animated.View entering={ZoomIn}><Txt variant="tiny" color={colors.rose}>{s.games.who.me}</Txt></Animated.View>}
          {theirsHere && <Animated.View entering={ZoomIn.delay(150)}><Txt variant="tiny" color={colors.coral}>{partnerName}</Txt></Animated.View>}
        </View>
      </Pressy>
    );
  };

  return (
    <Page
      footer={
        <View style={styles.foot}>
      {q && !result.complete && !iCommitted && !readOnly && <Txt center muted>{s.games.who.pick}</Txt>}
      {q && !result.complete && iCommitted && (
        <Animated.View entering={FadeIn}>
          <Txt center>{s.games.who.locked}</Txt>
          {!state.commits[partnerId] && <Txt center muted variant="small">{fmt(s.games.who.waiting, { name: partnerName })}</Txt>}
        </Animated.View>
      )}
      {!readOnly && (!q || result.complete) && (
        promptPool('who_more', pool, spicyActive).length ? (
          <Button title={s.games.who.draw} onPress={() => apply((x) => whoDraw(x, promptPool('who_more', pool, spicyActive), secureRandomInt))} />
        ) : null
      )}
        </View>
      }
    >
      <Scoreboard scores={state.scores} round={state.round} label={fmt(s.games.who.matches, { n: state.matches })} />
      {!q ? <Intro game="who_more" emoji="👉" /> : null}
      {spicyActive && (
        <Segmented
          value={pool}
          disabled={readOnly || (!!q && !result.complete)}
          onChange={(v) => apply((x) => whoSetPool(x, v))}
          options={[{ value: 'sweet', label: s.games.who.sweet }, { value: 'spicy', label: s.games.who.spicy }]}
        />
      )}
      {q ? (
        <Animated.View key={q.id} entering={FadeIn}>
          <Glass style={styles.card}>
            <Txt variant="title" center>{textOf(q.text, locale)}</Txt>
          </Glass>
        </Animated.View>
      ) : null}

      {q && (
        <View style={styles.row}>
          {person(me, myProfile?.display_name || s.common.you, myProfile)}
          {person(partnerId, partnerName, partner)}
        </View>
      )}
      {result.complete && (
        <Animated.View entering={ZoomIn.springify()}>
          <Txt variant="title" center color={result.match ? colors.rose : colors.text}>
            {!result.valid ? s.games.who.invalid : result.match ? s.games.who.match : s.games.who.differ}
          </Txt>
        </Animated.View>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.md },
  row: { flexDirection: 'row', gap: space.md },
  card: { minHeight: 110, justifyContent: 'center' },
  person: { flex: 1, alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.xl, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  personMine: { borderColor: colors.accent, backgroundColor: 'rgba(255,77,109,0.14)' },
  foot: { minHeight: 54, justifyContent: 'center' },
  who: { minHeight: 16, alignItems: 'center' },
});
