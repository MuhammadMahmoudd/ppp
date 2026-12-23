import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '@/components/Button';
import { Glass } from '@/components/Glass';
import { Pressy } from '@/components/Pressy';
import { Txt } from '@/components/Txt';
import { colors, radius, space } from '@/lib/theme';
import { fmt, num, useStrings } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import { textOf } from '@/features/decks/text';
import { dnBothCount, dnFinish, dnPick, dnQuestion, dnStartTimer, dnStopTimer, dnTick, type DateNightState } from '../moreLogic';
import { DATE_PLANS, planById } from '../dateNights';
import { Countdown } from '../ui/Countdown';
import { Page } from '../shell/Stage';
import type { RoomProps } from './types';

const TIMERS = [15, 30, 60];

export function DateNightRoom({ state, apply, me, partnerId, partnerName, locale, readOnly }: RoomProps<DateNightState>) {
  const s = useStrings();
  const plan = planById(state.planId);
  const [ended, setEnded] = useState<string | null>(null);

  if (!plan) {
    return (
      <Page>
        <Txt variant="title" center>{s.games.dateNight.pickTitle}</Txt>
        <View style={styles.plans}>
          {DATE_PLANS.map((p) => (
            <Pressy key={p.id} disabled={readOnly} style={styles.plan} accessibilityLabel={textOf(p.title, locale)} onPress={() => { haptic.success(); apply((x) => dnPick(x, p.id)); }}>
              <Txt style={styles.planEmoji} center>{p.emoji}</Txt>
              <Txt variant="small" center numberOfLines={2}>{textOf(p.title, locale)}</Txt>
              <Txt variant="tiny" muted center>{fmt(s.games.dateNight.minutes, { n: p.minutes })}</Txt>
            </Pressy>
          ))}
        </View>
      </Page>
    );
  }

  const both = dnBothCount(state);
  const total = plan.steps.length;
  const qs = plan.questions;
  const running = !!state.endsAt && ended !== state.endsAt;

  return (
    <Page
      footer={
        !state.done && !readOnly ? (
          <View style={styles.row}>
            <Button title={s.games.dateNight.changePlan} variant="glass" small disabled={running} style={styles.flex} onPress={() => apply((x) => ({ ...x, planId: null, ticks: {}, endsAt: null, qIndex: 0 }))} />
            <Button title={s.games.dateNight.finish} small style={styles.flex} onPress={() => { haptic.success(); apply((x) => dnFinish(x)); }} />
          </View>
        ) : null
      }
    >
      <Glass style={styles.head}>
        <Txt style={styles.emoji}>{plan.emoji}</Txt>
        <Txt variant="title" center>{textOf(plan.title, locale)}</Txt>
        <Txt variant="small" muted center>{textOf(plan.blurb, locale)}</Txt>
        <Txt variant="small" color={colors.rose}>{fmt(s.games.dateNight.progress, { done: num(both), total: num(total) })}</Txt>
      </Glass>

      <Txt variant="heading">{s.games.dateNight.steps}</Txt>
      {plan.steps.map((st, i) => {
        const ticks = state.ticks[String(i)] ?? [];
        const mine = ticks.includes(me);
        const theirs = ticks.includes(partnerId);
        return (
          <Pressy key={i} disabled={readOnly || state.done} hapticStyle="select" onPress={() => apply((x) => dnTick(x, me, i, !mine))}>
            <View style={[styles.step, mine && theirs && styles.stepBoth]}>
              <Ionicons name={mine ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={mine ? colors.rose : colors.textFaint} />
              <Txt style={styles.flex}>{textOf(st, locale)}</Txt>
              <View style={styles.theirs}>
                <Ionicons name={theirs ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={theirs ? colors.coral : colors.textFaint} />
                <Txt variant="tiny" muted numberOfLines={1}>{partnerName}</Txt>
              </View>
            </View>
          </Pressy>
        );
      })}

      {qs && qs.length > 0 && (
        <Glass style={styles.gap}>
          <Txt variant="tiny" muted>{fmt(s.games.dateNight.question, { n: num(state.qIndex + 1), total: num(qs.length) })}</Txt>
          <Animated.View key={state.qIndex} entering={FadeIn}>
            <Txt variant="heading" center>{textOf(qs[Math.min(state.qIndex, qs.length - 1)], locale)}</Txt>
          </Animated.View>
          {!readOnly && !state.done && (
            <View style={styles.row}>
              <Button title={s.games.dateNight.prevQ} variant="glass" small style={styles.flex} disabled={state.qIndex === 0} onPress={() => apply((x) => dnQuestion(x, -1, qs.length))} />
              <Button title={s.games.dateNight.nextQ} small style={styles.flex} disabled={state.qIndex >= qs.length - 1} onPress={() => apply((x) => dnQuestion(x, 1, qs.length))} />
            </View>
          )}
        </Glass>
      )}

      {!state.done && (
        <Glass style={styles.gap}>
          {state.endsAt ? (
            <>
              <Countdown endsAt={state.endsAt} big onEnd={() => setEnded(state.endsAt)} />
              {ended === state.endsAt && <Txt variant="heading" center color={colors.rose}>{s.games.dateNight.timeUp}</Txt>}
              {!readOnly && <Button title={s.games.dateNight.stopTimer} variant="ghost" small onPress={() => apply((x) => dnStopTimer(x))} />}
            </>
          ) : !readOnly ? (
            <>
              <Txt variant="small" muted center>{s.games.dateNight.startTimer}</Txt>
              <View style={styles.row}>
                {TIMERS.map((m) => (
                  <Button key={m} title={fmt(s.games.dateNight.timerMin, { n: m })} variant="glass" small style={styles.flex} onPress={() => { haptic.heavy(); apply((x) => dnStartTimer(x, m)); }} />
                ))}
              </View>
            </>
          ) : null}
        </Glass>
      )}

      {state.done ? (
        <Animated.View entering={ZoomIn.springify()}>
          <Glass style={styles.head}>
            <Txt style={styles.emoji}>💞</Txt>
            <Txt variant="title" center>{s.games.dateNight.done}</Txt>
            <Txt muted center>{fmt(s.games.dateNight.progress, { done: num(both), total: num(total) })}</Txt>
          </Glass>
        </Animated.View>
      ) : null}
    </Page>
  );
}

const styles = StyleSheet.create({
  plans: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  plan: { flexGrow: 1, flexBasis: '30%', paddingVertical: space.sm, paddingHorizontal: 4, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center' },
  planEmoji: { fontSize: 26, lineHeight: 34 },
  gap: { gap: space.md },
  row: { flexDirection: 'row', gap: space.md },
  flex: { flex: 1 },
  emoji: { fontSize: 40, lineHeight: 52 },
  head: { alignItems: 'center', gap: space.sm },
  planRow: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  step: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  stepBoth: { borderColor: colors.accent, backgroundColor: 'rgba(255,77,109,0.12)' },
  theirs: { alignItems: 'center', maxWidth: 70 },
});
