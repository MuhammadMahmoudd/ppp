import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Glass } from '@/components/Glass';
import { Pressy } from '@/components/Pressy';
import { Txt } from '@/components/Txt';
import { ErrorState, Skeleton } from '@/components/States';
import { colors, radius, space } from '@/lib/theme';
import { fmt, num, relativeTime, useStrings } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { haptic } from '@/lib/haptics';
import { errorCode } from '@/lib/api';
import type { GameStatus, GameType } from '@/lib/database.types';
import { useChromeInsets } from '@/features/home/chrome';
import { useDecks } from '@/features/decks/useDecks';
import { diceDefs } from '@/features/decks/pools';
import { GAME_EMOJI, GAME_ORDER, SPICY_GAMES } from './logic';
import { gameBlurb, gameEmoji, gameTitle, packDef, PACK_DEFS } from './registry';
import { useSettings } from '@/lib/settings';
import { startGame } from './api';
import { fetchDares, isOpen } from './dares';
import { useGameSessions } from './useSessions';
import { useGameStats } from './shell/useGameStats';
import { GameCard, type CardInfo } from './ui/GameCard';
import { GameSheet } from './ui/GameSheet';

type HomeCat = 'cards' | 'board' | 'couple' | 'duel' | 'puzzle' | 'arcade';
type Filter = 'all' | 'favs' | HomeCat | 'spicy';
type Style = 'turns' | 'simultaneous' | 'realtime';

const CATS: HomeCat[] = ['cards', 'board', 'couple', 'duel', 'puzzle', 'arcade'];
const LEGACY_CAT: Record<string, HomeCat> = { tictactoe: 'board', connect4: 'board', draw_guess: 'arcade' };
const LEGACY_STYLE: Record<string, Style> = { dice: 'simultaneous', would_you_rather: 'simultaneous', never_have_i: 'simultaneous', who_more: 'simultaneous', draw_guess: 'realtime' };
const homeCat = (g: string): HomeCat => packDef(g)?.category ?? LEGACY_CAT[g] ?? 'cards';
const styleOf = (g: string): Style => packDef(g)?.style ?? LEGACY_STYLE[g] ?? 'turns';
const isSpicyGame = (g: string) => SPICY_GAMES.includes(g as never) || !!packDef(g)?.spicy;
const ALL_GAMES: GameType[] = [...GAME_ORDER, ...PACK_DEFS.map((d) => d.type)];
const FAV_KEY = 'games.favs.v1';

export function GamesHome({ active }: { active: boolean }) {
  const s = useStrings();
  const { locale } = useSettings();
  const { top, bottom } = useChromeInsets();
  const { couple, userId, members, me, partner, sharedKey, spicyActive } = useSession();
  const { items, loading, error, reload } = useGameSessions();
  const { cards, decks } = useDecks();
  const { stats } = useGameStats(active);
  const [starting, setStarting] = useState<GameType | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [openDares, setOpenDares] = useState(0);
  const [filter, setFilter] = useState<Filter>('all');
  const [favs, setFavs] = useState<string[]>([]);
  const [picked, setPicked] = useState<GameType | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(FAV_KEY).then((v) => {
      if (!v) return;
      try {
        const arr: unknown = JSON.parse(v);
        if (Array.isArray(arr)) setFavs(arr.filter((x): x is string => typeof x === 'string'));
      } catch {
        /* ignore corrupt value */
      }
    }).catch(() => undefined);
  }, []);
  const toggleFav = useCallback((g: string) => {
    setFavs((cur) => {
      const next = cur.includes(g) ? cur.filter((x) => x !== g) : [...cur, g];
      AsyncStorage.setItem(FAV_KEY, JSON.stringify(next)).catch(() => undefined);
      return next;
    });
  }, []);

  const loadDares = useCallback(() => {
    if (sharedKey && userId) fetchDares(sharedKey, userId).then((d) => setOpenDares(d.filter((x) => isOpen(x)).length)).catch(() => undefined);
  }, [sharedKey, userId]);
  useEffect(() => {
    if (active) {
      reload();
      loadDares();
    }
  }, [active, reload, loadDares]);
  useFocusEffect(useCallback(() => { if (active) loadDares(); }, [active, loadDares]));

  const start = async (game: GameType) => {
    if (!couple || !userId || !sharedKey || starting) return;
    if (isSpicyGame(game) && !spicyActive) return;
    setStarting(game);
    setStartError(null);
    try {
      const dice = game === 'dice' ? diceDefs(cards, new Map(decks.map((d) => [d.id, d.name]))).filter((d) => d.id.startsWith('s:')).slice(0, 3) : undefined;
      const id = await startGame({ game, coupleId: couple.id, me: userId, members, key: sharedKey, heat: 1, dice });
      haptic.success();
      setPicked(null);
      router.push(`/games/${id}` as never);
    } catch (e) {
      haptic.error();
      setStartError(errorCode(e) === 'spicy_locked' ? s.games.spicyLocked : s.states.errorBody);
    } finally {
      setStarting(null);
    }
  };

  const infoOf = useCallback((g: GameType): CardInfo => ({
    type: g,
    emoji: gameEmoji(g, GAME_EMOJI),
    title: gameTitle(g, s, locale),
    blurb: gameBlurb(g, s, locale),
    styleLabel: s.games.hub.style[styleOf(g)],
    spicy: isSpicyGame(g),
    fav: favs.includes(g),
  }), [s, locale, favs]);

  const visible = useMemo(
    () => ALL_GAMES.filter((g) => {
      if (isSpicyGame(g) && !spicyActive) return false;
      if (filter === 'all') return true;
      if (filter === 'favs') return favs.includes(g);
      if (filter === 'spicy') return isSpicyGame(g);
      return homeCat(g) === filter && !isSpicyGame(g);
    }),
    [filter, favs, spicyActive],
  );
  const catCount = useMemo(() => {
    const m = new Map<HomeCat, number>();
    for (const g of ALL_GAMES) if (!isSpicyGame(g)) m.set(homeCat(g), (m.get(homeCat(g)) ?? 0) + 1);
    return m;
  }, []);
  const hasSpicy = ALL_GAMES.some(isSpicyGame);
  const cardInfos = useMemo(() => visible.map(infoOf), [visible, infoOf]);

  const surprise = () => {
    const pool = ALL_GAMES.filter((g) => !isSpicyGame(g));
    if (pool.length === 0) return;
    haptic.send();
    setStartError(null);
    setPicked(pool[Math.floor(Math.random() * pool.length)]);
  };

  const open = items.filter((g) => g.status === 'invited' || g.status === 'active');
  const recent = items.filter((g) => g.status === 'finished').slice(0, 5);
  const statusLabel = (st: GameStatus) => ({ invited: s.games.invited, active: s.games.playing, finished: s.games.finished, cancelled: s.games.cancelled })[st];
  const myName = me?.display_name || s.games.room.you;
  const partnerName = partner?.display_name || s.common.partner;

  const chips: { id: Filter; label: string }[] = [
    { id: 'all', label: s.games.hub.all },
    { id: 'favs', label: `⭐ ${s.games.hub.favs}` },
    ...CATS.filter((c) => (catCount.get(c) ?? 0) > 0).map((c) => ({ id: c as Filter, label: s.games.hub.cat[c] })),
    ...(hasSpicy ? [{ id: 'spicy' as Filter, label: `${spicyActive ? '🔥' : '🔒'} ${s.games.hub.cat.spicy}` }] : []),
  ];

  return (
    <ScrollView style={styles.flex} contentContainerStyle={[styles.content, { paddingTop: top + space.md, paddingBottom: bottom + space.xl }]}>
      <View style={styles.head}>
        <Txt variant="title">{s.games.title}</Txt>
        <Txt muted variant="small">{s.games.subtitle}</Txt>
      </View>

      <Pressy onPress={() => router.push('/games/history' as never)} accessibilityLabel={s.games.hub.statsEntry}>
        <Glass style={styles.score}>
          {stats && stats.overall.played > 0 ? (
            <>
              <View style={styles.scoreRow}>
                <View style={styles.scoreSide}>
                  <Txt variant="tiny" muted numberOfLines={1}>{myName}</Txt>
                  <Txt variant="hero" color={stats.overall.wins >= stats.overall.losses ? colors.text : colors.textMuted}>{num(stats.overall.wins)}</Txt>
                </View>
                <Txt variant="title" muted>–</Txt>
                <View style={styles.scoreSide}>
                  <Txt variant="tiny" muted numberOfLines={1}>{partnerName}</Txt>
                  <Txt variant="hero" color={stats.overall.losses >= stats.overall.wins ? colors.text : colors.textMuted}>{num(stats.overall.losses)}</Txt>
                </View>
              </View>
              <Txt variant="tiny" muted center>
                {fmt(s.games.hist.played, { n: stats.overall.played })} · {s.games.hub.statsEntry} ›
              </Txt>
            </>
          ) : stats ? (
            <View style={styles.scoreRow}>
              <Ionicons name="trophy-outline" size={22} color={colors.warning} />
              <Txt style={styles.flex}>{s.games.hub.scoreEmpty}</Txt>
            </View>
          ) : (
            <Skeleton height={56} />
          )}
        </Glass>
      </Pressy>

      {open.length > 0 && (
        <View style={styles.gap}>
          <Txt variant="heading">{s.games.hub.continueRow}</Txt>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hRow}>
            {open.map((g) => (
              <Pressy key={g.id} onPress={() => router.push(`/games/${g.id}` as never)}>
                <Glass style={styles.sessionCard}>
                  <Txt style={styles.emojiSm}>{gameEmoji(g.game_type, GAME_EMOJI)}</Txt>
                  <View>
                    <Txt numberOfLines={1}>{gameTitle(g.game_type, s, locale)}</Txt>
                    <Txt variant="tiny" muted>{`${statusLabel(g.status)} · ${relativeTime(new Date(g.updated_at), s)}`}</Txt>
                  </View>
                  <Txt variant="small" color={colors.rose}>{s.games.resume}</Txt>
                </Glass>
              </Pressy>
            ))}
          </ScrollView>
        </View>
      )}

      <View style={styles.gap}>
        <View style={styles.titleRow}>
          <Txt variant="heading" style={styles.flex}>{s.games.start}</Txt>
          <Pressy onPress={surprise} accessibilityLabel={s.games.hub.surprise} style={styles.surprise}>
            <Txt variant="small">{s.games.hub.surprise}</Txt>
          </Pressy>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hRow}>
          {chips.map((c) => (
            <Pressy
              key={c.id}
              hapticStyle="select"
              onPress={() => setFilter(c.id)}
              accessibilityState={{ selected: filter === c.id }}
              style={[styles.chip, filter === c.id && styles.chipOn]}
            >
              <Txt variant="small" color={filter === c.id ? colors.text : colors.textMuted}>{c.label}</Txt>
            </Pressy>
          ))}
        </ScrollView>
      </View>

      {startError && !picked ? <Txt color={colors.danger} variant="small">{startError}</Txt> : null}
      {filter === 'spicy' && !spicyActive ? (
        <Txt muted center>🔒 {s.games.spicyLocked}</Txt>
      ) : cardInfos.length === 0 ? (
        <Txt muted center>{filter === 'favs' ? s.games.hub.noFavs : s.games.noGames}</Txt>
      ) : (
        <View style={styles.grid}>
          {cardInfos.map((info) => (
            <View key={info.type} style={styles.cell}>
              <GameCard
                info={info}
                onOpen={(t) => { setStartError(null); setPicked(t as GameType); }}
                onToggleFav={toggleFav}
                favLabel={info.fav ? s.games.hub.unfav : s.games.hub.fav}
              />
            </View>
          ))}
        </View>
      )}
      {!spicyActive && filter !== 'spicy' && <Txt variant="tiny" muted center>🔒 {s.games.spicyLocked}</Txt>}

      <View style={styles.row}>
        <Pressy style={styles.flex} onPress={() => router.push('/games/dares' as never)}>
          <Glass style={styles.link}>
            <Ionicons name="flame-outline" size={22} color={colors.coral} />
            <Txt variant="heading">{s.games.dares.title}</Txt>
            <Txt variant="tiny" muted>{fmt(s.games.dares.openCount, { n: openDares })}</Txt>
          </Glass>
        </Pressy>
        <Pressy style={styles.flex} onPress={() => router.push('/decks' as never)}>
          <Glass style={styles.link}>
            <Ionicons name="albums-outline" size={22} color={colors.rose} />
            <Txt variant="heading">{s.games.decks.entry}</Txt>
            <Txt variant="tiny" muted>{s.games.decks.entryBody}</Txt>
          </Glass>
        </Pressy>
      </View>

      <View style={styles.gap}>
        <Txt variant="heading">{s.games.recent}</Txt>
        {loading ? (
          <><Skeleton height={56} /><Skeleton height={56} /></>
        ) : error ? (
          <ErrorState onRetry={reload} />
        ) : recent.length === 0 && open.length === 0 ? (
          <Txt muted center>{s.games.noGames}</Txt>
        ) : (
          recent.map((g) => (
            <Pressy key={g.id} onPress={() => router.push(`/games/${g.id}` as never)}>
              <View style={styles.recentRow}>
                <Txt>{gameEmoji(g.game_type, GAME_EMOJI)}</Txt>
                <Txt style={styles.flex}>{gameTitle(g.game_type, s, locale)}</Txt>
                <Txt variant="tiny" muted>{relativeTime(new Date(g.updated_at), s)}</Txt>
              </View>
            </Pressy>
          ))
        )}
      </View>

      <GameSheet
        info={picked ? infoOf(picked) : null}
        starting={!!starting}
        error={picked ? startError : null}
        onStart={() => picked && start(picked)}
        onToggleFav={() => picked && toggleFav(picked)}
        onClose={() => setPicked(null)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: space.lg, gap: space.lg },
  head: { gap: 2 },
  gap: { gap: space.sm },
  row: { flexDirection: 'row', gap: space.md },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  surprise: { paddingHorizontal: space.md, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.surfaceStrong, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  score: { gap: space.sm },
  scoreRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xl },
  scoreSide: { alignItems: 'center', minWidth: 90, maxWidth: 140 },
  hRow: { gap: space.sm, paddingEnd: space.lg },
  sessionCard: { flexDirection: 'row', alignItems: 'center', gap: space.md, minWidth: 250 },
  chip: { paddingHorizontal: space.md, paddingVertical: 7, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: 'transparent' },
  chipOn: { backgroundColor: 'rgba(255,77,109,0.18)', borderColor: colors.accent },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: space.md },
  cell: { width: '48.5%' },
  emojiSm: { fontSize: 26, lineHeight: 34 },
  link: { gap: 4, minHeight: 110 },
  recentRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
});
