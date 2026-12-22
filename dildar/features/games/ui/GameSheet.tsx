import React from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInDown, SlideOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '@/components/Button';
import { Txt } from '@/components/Txt';
import { colors, radius, space } from '@/lib/theme';
import { useStrings } from '@/lib/i18n';
import type { CardInfo } from './GameCard';

/** Bottom sheet shown when a game card is tapped: description + Start. */
export function GameSheet({ info, starting, error, onStart, onToggleFav, onClose }: {
  info: CardInfo | null;
  starting: boolean;
  error: string | null;
  onStart: () => void;
  onToggleFav: () => void;
  onClose: () => void;
}) {
  const s = useStrings();
  const { bottom } = useSafeAreaInsets();
  return (
    <Modal visible={!!info} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      {info ? (
        <View style={styles.root}>
          <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(120)} style={StyleSheet.absoluteFill}>
            <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel={s.games.hub.close} />
          </Animated.View>
          <Animated.View entering={SlideInDown.duration(220)} exiting={SlideOutDown.duration(160)} style={[styles.sheet, { paddingBottom: bottom + space.lg }]}>
            <View style={styles.grab} />
            <View style={styles.head}>
              <Txt style={styles.emoji}>{info.emoji}</Txt>
              <View style={styles.flex}>
                <Txt variant="title" numberOfLines={2}>{info.title}</Txt>
                <View style={styles.badge}><Txt variant="tiny" muted>{info.styleLabel}{info.spicy ? ' · 🔥' : ''}</Txt></View>
              </View>
              <Pressable onPress={onToggleFav} hitSlop={10} accessibilityRole="button" accessibilityLabel={info.fav ? s.games.hub.unfav : s.games.hub.fav}>
                <Ionicons name={info.fav ? 'star' : 'star-outline'} size={26} color={info.fav ? colors.warning : colors.textMuted} />
              </Pressable>
            </View>
            <Txt muted>{info.blurb}</Txt>
            {error ? <Txt color={colors.danger} variant="small">{error}</Txt> : null}
            <Button title={s.games.hub.go} onPress={onStart} loading={starting} disabled={starting} testID="game-start" />
            <Button title={s.games.hub.close} variant="ghost" small onPress={onClose} />
          </Animated.View>
        </View>
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  flex: { flex: 1, gap: 4 },
  backdrop: { flex: 1, backgroundColor: colors.overlay },
  sheet: {
    backgroundColor: colors.bgElevated, borderTopStartRadius: radius.xl, borderTopEndRadius: radius.xl,
    padding: space.lg, gap: space.md, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, maxWidth: 560, width: '100%', alignSelf: 'center',
  },
  grab: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  emoji: { fontSize: 44, lineHeight: 56 },
  badge: { alignSelf: 'flex-start', paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: colors.surface },
});
