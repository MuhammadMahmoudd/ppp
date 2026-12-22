/** Scoreboard, per-game record, trophies and recent games. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Screen } from '@/components/Screen';
import { Header } from '@/components/Header';
import { Glass } from '@/components/Glass';
import { Txt } from '@/components/Txt';
import { ErrorState, Skeleton } from '@/components/States';
import { colors, radius, space } from '@/lib/theme';
import { fmt, num, relativeTime, useStrings } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useSettings } from '@/lib/settings';
import { GAME_EMOJI } from '@/features/games/logic';
import { gameEmoji, gameTitle } from '@/features/games/registry';
import { useGameStats } from '@/features/games/shell/useGameStats';
import type { Outcome, Tally } from '@/features/games/stats';

function Bar({ t }: { t: Tally }) {
  const flex = (n: number) => ({ flex: n });
  return (
    <View style={styles.bar}>
      {t.wins > 0 && <View style={[flex(t.wins), { backgroundColor: colors.success }]} />}
      {t.draws > 0 && <View style={[flex(t.draws), { backgroundColor: colors.warning }]} />}
      {t.losses > 0 && <View style={[flex(t.losses), { backgroundColor: colors.rose }]} />}
    </View>
  );
}

export default function GameHistoryScreen() {
  const s = useStrings();
  const { locale } = useSettings();
  const { me, partner } = useSession();
  const { stats, recent, loading, error, reload } = useGameStats();
  const myName = me?.display_name || s.games.room.you;
  const partnerName = partner?.display_name || s.common.partner;
  const label = (o: Outcome) => (o === 'win' ? s.games.hist.won : o === 'loss' ? s.games.hist.lost : s.games.hist.drew);

  let body: React.ReactNode;
  if (!stats && error) body = <ErrorState onRetry={reload} />;
  else if (!stats) body = <><Skeleton height={120} /><Skeleton height={200} /><Skeleton height={160} /></>;
  else if (stats.overall.played === 0) body = <Txt muted center>{s.games.hist.empty}</Txt>;
  else {
    const o = stats.overall;
    const per = Object.entries(stats.byGame).sort((a, b) => b[1].played - a[1].played);
    const earned = stats.trophies.filter((t) => t.earned).length;
    body = (
      <>
        <Glass style={styles.gap}>
          <Txt variant="heading">{s.games.hist.overall}</Txt>
          <View style={styles.scoreRow}>
            <View style={styles.side}>
              <Txt variant="tiny" muted numberOfLines={1}>{myName}</Txt>
              <Txt variant="hero">{num(o.wins)}</Txt>
            </View>
            <Txt variant="title" muted>–</Txt>
            <View style={styles.side}>
              <Txt variant="tiny" muted numberOfLines={1}>{partnerName}</Txt>
              <Txt variant="hero">{num(o.losses)}</Txt>
            </View>
          </View>
          <Bar t={o} />
          <View style={styles.facts}>
            <Txt variant="small" muted>{fmt(s.games.hist.played, { n: o.played })}</Txt>
            <Txt variant="small" muted>{s.games.hist.draws}: {num(o.draws)}</Txt>
            <Txt variant="small" muted>{s.games.hist.streak}: {num(stats.streak.current)}</Txt>
            <Txt variant="small" muted>{s.games.hist.best}: {num(stats.streak.best)}</Txt>
          </View>
          {stats.favourite ? (
            <Txt variant="small">
              {s.games.hist.favourite}: {gameEmoji(stats.favourite as never, GAME_EMOJI)} {gameTitle(stats.favourite as never, s, locale)}
            </Txt>
          ) : null}
        </Glass>

        <View style={styles.gap}>
          <Txt variant="heading">{s.games.hist.perGame}</Txt>
          {per.map(([type, t]) => (
            <View key={type} style={styles.gameRow}>
              <Txt style={styles.emoji}>{gameEmoji(type as never, GAME_EMOJI)}</Txt>
              <View style={styles.flex}>
                <View style={styles.between}>
                  <Txt numberOfLines={1} style={styles.flex}>{gameTitle(type as never, s, locale)}</Txt>
                  <Txt variant="tiny" muted>{num(t.wins)} – {num(t.draws)} – {num(t.losses)}</Txt>
                </View>
                <Bar t={t} />
              </View>
            </View>
          ))}
        </View>

        <View style={styles.gap}>
          <View style={styles.between}>
            <Txt variant="heading">{s.games.hist.trophies}</Txt>
            <Txt variant="small" muted>{fmt(s.games.hist.earnedCount, { a: earned, b: stats.trophies.length })}</Txt>
          </View>
          <View style={styles.grid}>
            {stats.trophies.map((t) => {
              const txt = s.games.trophy[t.id];
              return (
                <View key={t.id} style={styles.cell} accessibilityLabel={`${txt.title}. ${txt.desc}`}>
                  <View style={[styles.trophy, t.earned && styles.trophyOn]}>
                    <Txt style={[styles.trophyEmoji, !t.earned && styles.dim]}>{t.earned ? t.emoji : '🔒'}</Txt>
                    <Txt variant="small" center numberOfLines={2} color={t.earned ? colors.text : colors.textMuted}>{txt.title}</Txt>
                    <Txt variant="tiny" muted center numberOfLines={3}>{txt.desc}</Txt>
                    {!t.earned && (
                      <View style={styles.progress}>
                        <View style={[styles.progressFill, { width: `${Math.round((t.progress / t.target) * 100)}%` }]} />
                      </View>
                    )}
                    {!t.earned && <Txt variant="tiny" muted>{num(t.progress)}/{num(t.target)}</Txt>}
                  </View>
                </View>
              );
            })}
          </View>
        </View>

        <View style={styles.gap}>
          <Txt variant="heading">{s.games.hist.recentGames}</Txt>
          {recent.map((r) => (
            <View key={r.id} style={styles.recentRow}>
              <Txt>{gameEmoji(r.type as never, GAME_EMOJI)}</Txt>
              <Txt style={styles.flex} numberOfLines={1}>{gameTitle(r.type as never, s, locale)}</Txt>
              <Txt variant="small" color={r.outcome === 'win' ? colors.success : r.outcome === 'loss' ? colors.rose : colors.warning}>
                {label(r.outcome)} {num(r.me)}–{num(r.them)}
              </Txt>
              <Txt variant="tiny" muted>{relativeTime(new Date(r.at), s)}</Txt>
            </View>
          ))}
          <Txt variant="tiny" muted center>{s.games.hist.limit}</Txt>
        </View>
      </>
    );
  }

  return (
    <Screen header={<Header title={s.games.hist.title} />} scroll>
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: space.sm },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  scoreRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xl },
  side: { alignItems: 'center', minWidth: 90, maxWidth: 150 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  bar: { flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: colors.surface, gap: 2 },
  gameRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  emoji: { fontSize: 26, lineHeight: 34 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: space.sm },
  cell: { width: '31.8%' },
  trophy: { alignItems: 'center', gap: 2, padding: space.sm, minHeight: 150, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: 'transparent' },
  trophyOn: { borderColor: colors.warning, backgroundColor: 'rgba(255,200,97,0.10)' },
  trophyEmoji: { fontSize: 30, lineHeight: 40 },
  dim: { opacity: 0.5 },
  progress: { alignSelf: 'stretch', height: 4, borderRadius: 2, backgroundColor: colors.surfaceStrong, overflow: 'hidden', marginTop: 4 },
  progressFill: { height: 4, backgroundColor: colors.accent },
  recentRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
});
