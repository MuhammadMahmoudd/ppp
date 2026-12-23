import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Txt } from '@/components/Txt';
import { useStrings } from '@/lib/i18n';
import { useSettings } from '@/lib/settings';
import { space } from '@/lib/theme';
import type { GameType } from '@/lib/database.types';
import { gameBlurb } from '../registry';

/** What a card game shows before the first card: its emblem and how it is played. */
export function Intro({ game, emoji }: { game: GameType; emoji: string }) {
  const s = useStrings();
  const { locale } = useSettings();
  return (
    <View style={styles.wrap}>
      <Txt style={styles.emoji} center>{emoji}</Txt>
      <Txt muted center>{gameBlurb(game, s, locale)}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: space.sm, paddingVertical: space.md },
  emoji: { fontSize: 64, lineHeight: 82 },
});
