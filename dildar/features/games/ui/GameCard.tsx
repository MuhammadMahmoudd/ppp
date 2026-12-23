import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Pressy } from '@/components/Pressy';
import { Txt } from '@/components/Txt';
import { colors, gradients, radius, space } from '@/lib/theme';
import { haptic } from '@/lib/haptics';

export type CardInfo = { type: string; emoji: string; title: string; blurb: string; styleLabel: string; spicy: boolean; fav: boolean };

/** One tile of the games grid. Long-press or the star toggles the favourite. */
export const GameCard = memo(function GameCard({ info, onOpen, onToggleFav, favLabel }: { info: CardInfo; onOpen: (type: string) => void; onToggleFav: (type: string) => void; favLabel: string }) {
  return (
    <Pressy
      onPress={() => onOpen(info.type)}
      onLongPress={() => {
        haptic.send();
        onToggleFav(info.type);
      }}
      accessibilityLabel={info.title}
      testID={`game-card-${info.type}`}
    >
      <View style={styles.card}>
        <LinearGradient
          colors={info.spicy ? gradients.fire : ['rgba(255,138,101,0.18)', 'rgba(255,77,109,0.06)']}
          style={StyleSheet.absoluteFill}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
        />
        <View style={styles.top}>
          <Txt style={styles.emoji}>{info.emoji}</Txt>
          <Pressable
            onPress={() => {
              haptic.select();
              onToggleFav(info.type);
            }}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={favLabel}
            style={styles.star}
          >
            <Ionicons name={info.fav ? 'star' : 'star-outline'} size={18} color={info.fav ? colors.warning : colors.textFaint} />
          </Pressable>
        </View>
        <Txt variant="heading" numberOfLines={2}>{info.title}</Txt>
        <Txt variant="tiny" muted numberOfLines={3} style={styles.blurb}>{info.blurb}</Txt>
        <View style={styles.badges}>
          <View style={styles.badge}><Txt variant="tiny" muted>{info.styleLabel}</Txt></View>
          {info.spicy ? <Txt style={styles.flame}>🔥</Txt> : null}
        </View>
      </View>
    </Pressy>
  );
});

const styles = StyleSheet.create({
  card: { borderRadius: radius.xl, overflow: 'hidden', padding: space.lg, minHeight: 176, gap: 4, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  top: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  emoji: { fontSize: 34, lineHeight: 44 },
  star: { padding: 2 },
  blurb: { flexGrow: 1 },
  badges: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.xs },
  badge: { paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: colors.surface },
  flame: { fontSize: 14, lineHeight: 20 },
});
