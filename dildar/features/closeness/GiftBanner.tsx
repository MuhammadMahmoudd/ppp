/** Shows a glowing 🎁 button under the top bar while a gift from your partner is waiting to be opened. */
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressy } from '@/components/Pressy';
import { Txt } from '@/components/Txt';
import { colors, gradients, radius, space } from '@/lib/theme';
import { useStrings } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { api } from '@/lib/api';
import { tryOpenString } from '@/lib/crypto';
import { subscribeTable } from '@/lib/realtime';
import { useReducedMotion } from '@/lib/settings';
import { TOP_BAR_HEIGHT } from '@/features/home/chrome';
import { isGiftTitle } from './gift';

export function GiftBanner() {
  const s = useStrings();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { couple, userId, sharedKey, partner } = useSession();
  const [giftId, setGiftId] = useState<string | null>(null);
  const pulse = useSharedValue(1);

  const load = useCallback(async () => {
    if (!couple || !userId || !sharedKey) return;
    const { data } = await api.from('envelopes').select('*').is('opened_at', null).order('created_at', { ascending: false }).limit(20);
    const gift = (data ?? []).find((e) => e.author_id !== userId && isGiftTitle(tryOpenString(e.title_ciphertext, e.title_nonce, sharedKey)));
    setGiftId(gift?.id ?? null);
  }, [couple, userId, sharedKey]);

  useEffect(() => {
    load();
    if (!couple) return;
    return subscribeTable('envelopes', couple.id, () => load());
  }, [couple, load]);

  useEffect(() => {
    pulse.value = reduce ? 1 : withRepeat(withSequence(withTiming(1.06, { duration: 700 }), withTiming(1, { duration: 700 })), -1);
  }, [reduce, pulse]);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));

  if (!giftId) return null;
  return (
    <Animated.View entering={FadeInDown.springify()} style={[styles.wrap, { top: insets.top + TOP_BAR_HEIGHT }]} pointerEvents="box-none">
      <Animated.View style={a}>
        <Pressy onPress={() => router.push({ pathname: '/closeness/envelopes/[id]', params: { id: giftId } })} accessibilityLabel={s.closeness.gift.banner}>
          <LinearGradient colors={gradients.fire} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.pill}>
            <Txt style={styles.emoji}>🎁</Txt>
            <View style={styles.texts}>
              <Txt variant="heading">{s.closeness.gift.banner}</Txt>
              <Txt variant="small" color={colors.text}>{`${partner?.display_name ?? ''} · ${s.closeness.gift.birthday}`}</Txt>
            </View>
          </LinearGradient>
        </Pressy>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', start: space.lg, end: space.lg, zIndex: 55, alignItems: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, borderRadius: radius.xl },
  emoji: { fontSize: 34, lineHeight: 44 },
  texts: { flexShrink: 1 },
});
