/**
 * Live game room. Compact, PiP/FaceTime-friendly layout: everything fits in
 * one scroll column so the call window can sit on top.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Platform, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { Screen } from '@/components/Screen';
import { Header } from '@/components/Header';
import { Button } from '@/components/Button';
import { Txt } from '@/components/Txt';
import { ErrorState, Skeleton } from '@/components/States';
import { colors, space } from '@/lib/theme';
import { fmt, useStrings } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useSettings } from '@/lib/settings';
import { postMessage } from '@/lib/messages';
import { haptic } from '@/lib/haptics';
import type { GameType } from '@/lib/database.types';
import { useScreenGuard } from '@/features/security/useScreenGuard';
import { useDecks } from '@/features/decks/useDecks';
import { diceDefs } from '@/features/decks/pools';
import { useGameRoom } from '@/features/games/engine';
import { SPICY_GAMES, type GameState } from '@/features/games/logic';
import { gameTitle, packDef, type PackState } from '@/features/games/registry';
import { TruthDareRoom } from '@/features/games/rooms/TruthDareRoom';
import { DiceRoom } from '@/features/games/rooms/DiceRoom';
import { WouldYouRatherRoom } from '@/features/games/rooms/WouldYouRatherRoom';
import { StripRoom } from '@/features/games/rooms/StripRoom';
import { RoleplayRoom } from '@/features/games/rooms/RoleplayRoom';
import { TeaseRoom } from '@/features/games/rooms/TeaseRoom';
import { KnowMeRoom } from '@/features/games/rooms/KnowMeRoom';
import { NeverHaveIRoom } from '@/features/games/rooms/NeverHaveIRoom';
import { WhoMoreRoom } from '@/features/games/rooms/WhoMoreRoom';
import { TwoTruthsRoom } from '@/features/games/rooms/TwoTruthsRoom';
import { TicTacToeRoom } from '@/features/games/rooms/TicTacToeRoom';
import { Connect4Room } from '@/features/games/rooms/Connect4Room';
import { DrawGuessRoom } from '@/features/games/rooms/DrawGuessRoom';
import { DateNightRoom } from '@/features/games/rooms/DateNightRoom';
import { dnBothCount } from '@/features/games/moreLogic';
import { planById } from '@/features/games/dateNights';
import { textOf } from '@/features/decks/text';
import type { RoomProps } from '@/features/games/rooms/types';
import { startGame } from '@/features/games/api';
import { outcomeFor } from '@/features/games/stats';
import { Reactions } from '@/features/games/Reactions';
import { PlayerStrip, ResultView } from '@/features/games/shell/RoomShell';

const turnOf = (st: unknown): string | null => {
  const t = (st as { turn?: unknown }).turn;
  return typeof t === 'string' ? t : null;
};

export default function GameRoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useStrings();
  const { locale } = useSettings();
  const { userId, partner, couple, members, sharedKey, spicyActive } = useSession();
  const room = useGameRoom(id);
  const { cards, decks } = useDecks({ refreshOnFocus: true });
  const joined = useRef(false);
  const [busy, setBusy] = useState(false);
  const [rematchError, setRematchError] = useState(false);
  const gameType = room.row?.game_type as GameType | undefined;
  const isSpicy = !!gameType && (SPICY_GAMES.includes(gameType) || !!packDef(gameType)?.spicy);
  useScreenGuard('game', id, isSpicy);

  // The invited partner opening the room flips it to "active".
  useEffect(() => {
    if (joined.current || !room.row || !room.state || !userId) return;
    if (room.status === 'invited' && room.row.created_by !== userId) {
      joined.current = true;
      haptic.success();
      room.apply((st) => st, { status: 'active' });
    }
  }, [room, userId]);

  const apply = useCallback(<S extends GameState>(m: (s: S) => S) => room.apply((st) => m(st as S)), [room]);

  /** Marks the game finished and posts the result card in the chat (once, by whoever finishes it). */
  const complete = async (): Promise<boolean> => {
    if (room.status === 'finished') return true;
    const st = room.state;
    const ok = await room.apply((x) => x, { status: 'finished' });
    if (ok && st && couple && userId && sharedKey && gameType) {
      const meScore = st.scores[userId] ?? 0;
      const themScore = partner ? st.scores[partner.user_id] ?? 0 : 0;
      const plan = st.game === 'date_night' ? planById(st.planId) : null;
      const def = packDef(gameType);
      const summary =
        def?.summary
          ? def.summary(st as never, userId, locale)
          : st.game === 'date_night' && plan
          ? fmt(s.games.dateNight.resultSummary, { plan: textOf(plan.title, locale), done: dnBothCount(st), total: plan.steps.length })
          : fmt(s.games.resultSummary, { game: gameTitle(gameType, s, locale), me: meScore, them: themScore });
      await postMessage({
        coupleId: couple.id,
        senderId: userId,
        key: sharedKey,
        type: 'game_result',
        body: { t: 'game_result', game: gameType, summary, sessionId: id },
        meta: { game_session: id },
      });
    }
    return ok;
  };

  const finish = async () => {
    const ok = await complete();
    if (ok) haptic.success();
  };
  const confirmFinish = () => {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(s.games.finishConfirm)) finish();
      return;
    }
    Alert.alert(s.games.finish, s.games.finishConfirm, [
      { text: s.common.cancel, style: 'cancel' },
      { text: s.games.finish, style: 'destructive', onPress: finish },
    ]);
  };

  const rematch = async () => {
    if (busy || !couple || !userId || !sharedKey || !gameType) return;
    setBusy(true);
    setRematchError(false);
    try {
      await complete();
      const dice = gameType === 'dice' ? diceDefs(cards, new Map(decks.map((d) => [d.id, d.name]))).filter((d) => d.id.startsWith('s:')).slice(0, 3) : undefined;
      const nid = await startGame({ game: gameType, coupleId: couple.id, me: userId, members, key: sharedKey, heat: 1, dice });
      haptic.success();
      router.replace(`/games/${nid}` as never);
    } catch {
      haptic.error();
      setRematchError(true);
    } finally {
      setBusy(false);
    }
  };

  const backToGames = async (decided: boolean) => {
    if (busy) return;
    if (decided && room.status !== 'finished') {
      setBusy(true);
      await complete().catch(() => false);
      setBusy(false);
    }
    router.back();
  };

  if (room.loading) {
    return (
      <Screen header={<Header title={s.games.title} />}>
        <View style={styles.pad}>
          <Skeleton height={40} />
          <Skeleton height={280} />
          <Skeleton height={54} />
        </View>
      </Screen>
    );
  }
  if (room.error === 'not_found' || !room.row || !gameType) {
    return (
      <Screen header={<Header title={s.games.title} />}>
        <ErrorState message={s.games.notFound} onRetry={room.reload} />
      </Screen>
    );
  }
  if (!room.state || !userId || !partner) {
    return (
      <Screen header={<Header title={gameTitle(gameType, s, locale)} />}>
        <ErrorState message={s.states.decryptFailed} onRetry={room.reload} />
      </Screen>
    );
  }

  const readOnly = room.status === 'finished' || room.status === 'cancelled' || (isSpicy && !spicyActive);
  const base = {
    sessionId: id,
    me: userId,
    partnerId: partner.user_id,
    partnerName: partner.display_name || s.common.partner,
    locale,
    spicyActive,
    cards,
    decks,
    readOnly,
  };
  const st = room.state;
  const props = <S extends GameState>(state: S): RoomProps<S> => ({ ...base, state, apply: apply as RoomProps<S>['apply'] });

  const def = packDef(gameType);
  const packRoom = def && st.game === def.type ? <def.Room {...props(st as PackState)} /> : null;

  const decided = packRoom ? def?.winner?.(st as PackState) ?? null : null;
  const isOver = room.status !== 'cancelled' && (room.status === 'finished' || decided !== null);
  const result = outcomeFor(st, userId, partner.user_id, decided);

  return (
    <Screen header={<Header title={gameTitle(gameType, s, locale)} />}>
      <View style={styles.flex}>
        <PlayerStrip scores={st.scores} partnerHere={room.partnerHere} partnerName={base.partnerName} turn={isOver ? null : turnOf(st)} />
        <KeyboardAwareScrollView
          style={styles.flex}
          contentContainerStyle={styles.pad}
          keyboardShouldPersistTaps="handled"
          bottomOffset={24}
          // the drawer's finger must draw, not scroll
          scrollEnabled={!(st.game === 'draw_guess' && st.phase === 'drawing' && st.drawer === userId)}
        >
          <View style={styles.status}>
            {room.syncing ? <Txt variant="tiny" muted>{s.games.syncing}</Txt> : <View />}
            {readOnly ? <Txt variant="tiny" color={colors.rose}>{room.status === 'cancelled' ? s.games.cancelled : s.games.finished}</Txt> : null}
          </View>
          {isOver && (
            <ResultView
              outcome={result.outcome}
              decisive={decided !== null || result.me + result.them > 0}
              meScore={result.me}
              themScore={result.them}
              partnerName={base.partnerName}
              busy={busy}
              onRematch={rematch}
              onBack={() => backToGames(decided !== null)}
            />
          )}
          {rematchError ? <Txt variant="small" color={colors.danger} center>{s.games.room.rematchFailed}</Txt> : null}
          {st.game === 'truth_dare' && <TruthDareRoom {...props(st)} />}
          {st.game === 'dice' && <DiceRoom {...props(st)} />}
          {st.game === 'would_you_rather' && <WouldYouRatherRoom {...props(st)} />}
          {st.game === 'strip' && <StripRoom {...props(st)} />}
          {st.game === 'roleplay' && <RoleplayRoom {...props(st)} />}
          {st.game === 'tease_timer' && <TeaseRoom {...props(st)} />}
          {st.game === 'know_me' && <KnowMeRoom {...props(st)} />}
          {st.game === 'never_have_i' && <NeverHaveIRoom {...props(st)} />}
          {st.game === 'who_more' && <WhoMoreRoom {...props(st)} />}
          {st.game === 'two_truths' && <TwoTruthsRoom {...props(st)} />}
          {st.game === 'tictactoe' && <TicTacToeRoom {...props(st)} />}
          {st.game === 'connect4' && <Connect4Room {...props(st)} />}
          {st.game === 'draw_guess' && <DrawGuessRoom {...props(st)} />}
          {st.game === 'date_night' && <DateNightRoom {...props(st)} />}
          {packRoom}
          {!readOnly && !isOver && <Button title={s.games.finish} variant="ghost" small onPress={confirmFinish} style={styles.finish} />}
        </KeyboardAwareScrollView>
        {!readOnly || isOver ? <Reactions sessionId={id} /> : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pad: { padding: space.lg, gap: space.lg, paddingBottom: space.xxl * 3 },
  status: { flexDirection: 'row', justifyContent: 'space-between', gap: space.sm },
  finish: { marginTop: space.lg },
});
