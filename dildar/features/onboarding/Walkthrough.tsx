import React, { useEffect, useState } from 'react';
import { I18nManager, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, FadeInDown, FadeOut, runOnJS } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ambient } from '@/components/Ambient';
import { Button } from '@/components/Button';
import { Pressy } from '@/components/Pressy';
import { Txt } from '@/components/Txt';
import { colors, radius, space } from '@/lib/theme';
import { fmt, useStrings } from '@/lib/i18n';
import { useReducedMotion } from '@/lib/settings';
import { closeOnboarding, openOnboardingIfFirstRun, useOnboardingOpen } from './state';

/** Mount once inside the signed-in shell: opens itself on first run only. */
export function OnboardingHost() {
  const open = useOnboardingOpen();
  useEffect(() => {
    void openOnboardingIfFirstRun();
  }, []);
  return open ? <Walkthrough /> : null;
}

function Walkthrough() {
  const s = useStrings().polish.onboarding;
  const reduce = useReducedMotion();
  const [i, setI] = useState(0);
  const last = s.steps.length - 1;
  const step = s.steps[i];

  const go = (d: number) => setI((v) => Math.max(0, Math.min(last, v + d)));
  // In RTL the next page is reached by swiping right, in LTR by swiping left.
  const nextSign = I18nManager.isRTL ? 1 : -1;
  const swipe = Gesture.Pan()
    .activeOffsetX([-24, 24])
    .failOffsetY([-20, 20])
    .onEnd((e) => {
      if (Math.abs(e.translationX) < 50) return;
      runOnJS(go)(Math.sign(e.translationX) === nextSign ? 1 : -1);
    });

  const finish = (toBackup?: boolean) => {
    closeOnboarding();
    if (toBackup) router.push('/settings/security');
  };

  return (
    <Animated.View entering={reduce ? undefined : FadeIn.duration(200)} exiting={reduce ? undefined : FadeOut.duration(160)} style={styles.root} accessibilityViewIsModal>
      <LinearGradient colors={['#2A0E18', colors.bg]} style={StyleSheet.absoluteFill} />
      <Ambient count={6} />
      <SafeAreaView style={styles.flex}>
        <View style={styles.top}>
          <Txt variant="small" muted>{fmt(s.step, { n: i + 1, total: s.steps.length })}</Txt>
          {i < last ? (
            <Pressy onPress={() => finish()} accessibilityLabel={s.skip} hitSlop={8} style={styles.skip}>
              <Txt variant="small" color={colors.rose}>{s.skip}</Txt>
            </Pressy>
          ) : <View style={styles.skip} />}
        </View>

        <GestureDetector gesture={swipe}>
          <View style={styles.body}>
            <Animated.View key={i} entering={reduce ? undefined : FadeInDown.duration(320)} style={styles.card}>
              <View style={styles.illo} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <View style={styles.halo} />
                <Txt style={styles.emoji}>{step.emoji}</Txt>
              </View>
              <Txt variant="title" center accessibilityRole="header">{step.title}</Txt>
              <Txt muted center style={styles.text}>{step.body}</Txt>
            </Animated.View>
          </View>
        </GestureDetector>

        <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {s.steps.map((_, d) => <View key={d} style={[styles.dot, d === i && styles.dotOn]} />)}
        </View>

        <View style={styles.actions}>
          {i === last ? (
            <>
              <Button title={s.done} onPress={() => finish()} />
              <Button title={s.backup} variant="glass" small onPress={() => finish(true)} />
            </>
          ) : (
            <>
              <Button title={s.next} onPress={() => go(1)} />
              {i > 0 ? <Button title={s.prev} variant="ghost" small onPress={() => go(-1)} /> : <View style={styles.spacer} />}
            </>
          )}
        </View>
      </SafeAreaView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, zIndex: 900, backgroundColor: colors.bg },
  flex: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.xl, paddingTop: space.md },
  skip: { minHeight: 44, minWidth: 64, justifyContent: 'center', alignItems: 'flex-end' },
  body: { flex: 1, justifyContent: 'center', paddingHorizontal: space.xl },
  card: { alignItems: 'center', gap: space.lg },
  illo: { width: 148, height: 148, alignItems: 'center', justifyContent: 'center', marginBottom: space.md },
  halo: { position: 'absolute', width: 148, height: 148, borderRadius: 74, backgroundColor: colors.glow, opacity: 0.4, borderWidth: 1, borderColor: colors.border },
  emoji: { fontSize: 72, lineHeight: 92, textAlign: 'center' },
  text: { maxWidth: 340 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: space.sm, paddingVertical: space.lg },
  dot: { width: 8, height: 8, borderRadius: radius.pill, backgroundColor: colors.surfaceStrong },
  dotOn: { width: 24, backgroundColor: colors.accent },
  actions: { paddingHorizontal: space.xl, paddingBottom: space.xl, gap: space.sm },
  spacer: { height: 44 },
});
