/**
 * Live game room: header, one score strip, then the game filling the rest of the
 * screen. The room itself never scrolls; each game lays itself out with Stage or
 * Page (features/games/shell/Stage.tsx).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Screen } from '@/components/Screen';
import { Header } from '@/components/Header';
import { Button } from '@/components/Button';
import { IconButton } from '@/components/IconButton';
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
import { PlayerStrip, ResultView, RoomOverlay } from '@/features/games/shell/RoomShell';
import { createRoomUi, RoomUiContext } from '@/features/games/shell/roomUi';
import { useKeyboardInset } from '@/lib/useKeyboardInset';
import { useStore } from '@/lib/store';

// A game is dragged, swiped and double-tapped: the browser must not pan or zoom the page under it.
const WEB_ROOM = (Platform.OS === 'web' ? { touchAction: 'pan-y', overscrollBehavior: 'none' } : {}) as ViewStyle;

export default function GameRoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useStrings();
  const { locale } = useSettings();
  const { userId, partner, couple, members, sharedKey, spicyActive } = useSession();
  const room = useGameRoom(id);
  const ui = useMemo(() => createRoomUi(), [id]); // eslint-disable-line react-hooks/exhaustive-deps -- a fresh store per session
  const roundResult = useStore(ui, (u) => u.result);
  const keyboard = useKeyboardInset();
  const [reactOpen, setReactOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [peek, setPeek] = useState(false);
  const { cards, decks } = useDecks({ refreshOnFocus: true });
  const joined = useRef(false);
  const [busy, setBusy] = useState(false);
  const [rematchError, setRematchError] = useState(false);
  const gameType = room.row?.game_type as GameType | undefined;
  const isSpicy = !!gameType && (SPICY_GAMES.includes(gameType) || !!packDef(gameType)?.spicy);
  useScreenGuard('game', id, isSpicy);

  // The invited partner opening the room flips it to "active".
  // a new round puts the result card back
  const hasResult = !!roundResult;
  useEffect(() => {
    if (!hasResult) setPeek(false);
  }, [hasResult]);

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
    setAsking(false);
    const ok = await complete();
    if (ok) haptic.success();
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
  const finished = room.status === 'finished';
  // a round that just ended (the room says so) or a session that was closed with "Finish"
  const showResult = !!roundResult || finished;
  const closing = outcomeFor(st, userId, partner.user_id, decided, def?.tally?.(st as PackState));
  const outcome = roundResult && !finished ? roundResult.outcome : closing.outcome;
  const nextRound = !finished ? roundResult?.rematch : undefined;

  return (
    <Screen
      header={
        <Header
          title={gameTitle(gameType, s, locale)}
          right={
            <View style={styles.actions}>
              {!readOnly ? <IconButton name={reactOpen ? 'close' : 'happy-outline'} label={s.games.room.react} onPress={() => setReactOpen((v) => !v)} /> : null}
              {!readOnly && !showResult ? <IconButton name="flag-outline" label={s.games.finish} onPress={() => setAsking(true)} /> : null}
            </View>
          }
        />
      }
    >
      <RoomUiContext.Provider value={ui}>
        <View testID="game-room" style={[styles.flex, WEB_ROOM, { paddingBottom: keyboard }]}>
          <PlayerStrip ui={ui} scores={st.scores} partnerHere={room.partnerHere} partnerName={base.partnerName} syncing={room.syncing} />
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
          {peek && showResult ? (
            <View style={styles.peekBar}>
              <Button title={s.games.room.rematch} small loading={busy} disabled={busy} onPress={() => { setPeek(false); if (nextRound) nextRound(); else rematch(); }} />
            </View>
          ) : null}
          {showResult && !peek ? (
            <RoomOverlay>
              <ResultView
                outcome={outcome}
                decisive={!!roundResult || decided !== null || closing.me + closing.them > 0}
                meScore={closing.me}
                themScore={closing.them}
                partnerName={base.partnerName}
                notes={roundResult?.notes}
                busy={busy}
                onRematch={nextRound ?? rematch}
                onBack={() => backToGames(!!roundResult)}
                onPeek={() => setPeek(true)}
              />
            </RoomOverlay>
          ) : null}
          {asking ? (
            <RoomOverlay onDismiss={() => setAsking(false)}>
              <View style={styles.ask}>
                <Txt variant="heading" center>{s.games.finishConfirm}</Txt>
                <Button title={s.games.finish} onPress={finish} />
                <Button title={s.common.cancel} variant="glass" small onPress={() => setAsking(false)} />
              </View>
            </RoomOverlay>
          ) : null}
          {!readOnly ? <Reactions sessionId={id} open={reactOpen} /> : null}
        </View>
      </RoomUiContext.Provider>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minHeight: 0 },
  pad: { padding: space.lg, gap: space.lg },
  actions: { flexDirection: 'row', gap: space.sm },
  ask: { gap: space.md },
  peekBar: { position: 'absolute', start: space.lg, end: space.lg, bottom: space.sm, zIndex: 15 },
});
