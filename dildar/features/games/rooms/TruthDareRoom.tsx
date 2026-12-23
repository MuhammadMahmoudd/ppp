import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Button } from '@/components/Button';
import { Txt } from '@/components/Txt';
import { colors, space } from '@/lib/theme';
import { fmt, useStrings } from '@/lib/i18n';
import { secureRandomInt } from '@/lib/crypto';
import { haptic } from '@/lib/haptics';
import { useSession } from '@/lib/session';
import type { Heat } from '@/lib/database.types';
import { poolFor } from '@/features/decks/pools';
import { textOf } from '@/features/decks/text';
import { todDraw, todResolve, todSetFilter, todSetHeat, todSurprise, type TodState } from '../logic';
import { sendDare } from '../dares';
import { FlipCard } from '../ui/FlipCard';
import { HeatPicker } from '../ui/HeatPicker';
import { Scoreboard } from '../ui/Scoreboard';
import { Segmented } from '../ui/Segmented';
import { Stage } from '../shell/Stage';
import type { RoomProps } from './types';

export function TruthDareRoom({ state, apply, me, partnerName, locale, spicyActive, cards, readOnly }: RoomProps<TodState>) {
  const s = useStrings();
  const { couple, sharedKey } = useSession();
  const [sent, setSent] = useState(false);
  const myTurn = state.turn === me;
  const maxHeat: Heat = spicyActive ? 4 : 2;
  const ld = state.filter === 'ld';
  const category = ld ? 'ld' : undefined;
  const pool = (kind: 'truth' | 'dare') => poolFor(kind, cards, { heat: state.heat, category });
  /** every level the couple has unlocked (3+ only while Spicy Mode is on for both) */
  const unlocked = (kind: 'truth' | 'dare') => poolFor(kind, cards, { maxHeat, category });
  const cur = state.current;

  const draw = (kind: 'truth' | 'dare') => {
    haptic.tap();
    apply((st) => todDraw(st, kind, pool(kind), secureRandomInt));
  };

  const surprise = () => {
    haptic.rigid();
    apply((st) => todSurprise(st, unlocked('truth'), unlocked('dare'), secureRandomInt));
  };

  const asDare = async () => {
    if (!cur || !couple || !sharedKey) return;
    await sendDare({ coupleId: couple.id, me, key: sharedKey, text: textOf(cur.card.text, locale), heat: cur.card.heat, proof: cur.card.proof ?? null, deadlineMs: 24 * 3600_000 });
    setSent(true);
    haptic.success();
    apply((st) => todResolve(st, false));
  };

  return (
    <Stage
      top={
        <>
          <Scoreboard scores={state.scores} turn={state.turn} round={state.round} />
          <Segmented
            value={ld ? 'ld' : 'all'}
            disabled={readOnly || !!cur}
            onChange={(v) => apply((st) => todSetFilter(st, v))}
            options={[{ value: 'all', label: s.games.tod.filterAll }, { value: 'ld', label: s.games.tod.filterLd }]}
          />
          <HeatPicker value={state.heat} maxHeat={maxHeat} disabled={readOnly || !!cur} onChange={(h) => apply((st) => todSetHeat(st, h))} />
        </>
      }
      footerHeight={106}
      footer={
        readOnly ? null : cur ? (
          <>
            <View style={styles.row}>
              <Button title={s.games.tod.done} onPress={() => { haptic.success(); apply((st) => todResolve(st, true)); }} style={styles.flex} />
              <Button title={s.games.tod.skip} onPress={() => apply((st) => todResolve(st, false))} style={styles.flex} variant="glass" />
            </View>
            {cur.kind === 'dare' ? (
              <View style={styles.row}>
                {cur.card.proof === 'snap' && <Button title={s.games.tod.sendProofSnap} onPress={() => router.push('/snap/compose' as never)} variant="glass" small style={styles.flex} />}
                {!sent && <Button title={cur.card.proof ? s.games.tod.sendAsDareProof : s.games.tod.sendAsDare} onPress={asDare} variant="ghost" small style={styles.flex} />}
              </View>
            ) : null}
          </>
        ) : !myTurn ? (
          <Txt muted center>{fmt(s.games.waitingPartner, { name: partnerName })}</Txt>
        ) : pool('truth').length + pool('dare').length === 0 ? (
          <Txt muted center>{s.games.tod.empty}</Txt>
        ) : (
          <>
            <View style={styles.row}>
              <Button title={s.games.tod.truth} onPress={() => draw('truth')} style={styles.flex} disabled={!pool('truth').length} />
              <Button title={s.games.tod.dare} onPress={() => draw('dare')} style={styles.flex} variant="glass" disabled={!pool('dare').length} />
            </View>
            <Button title={s.games.tod.surprise} onPress={surprise} variant="ghost" small disabled={!unlocked('truth').length && !unlocked('dare').length} />
          </>
        )
      }
    >
      {({ w, h }) => (
        <FlipCard
          size={{ width: Math.min(w, 420), height: Math.min(h, 440) }}
          faceKey={cur ? `${cur.card.id}:${state.round}` : null}
          title={cur ? `${cur.kind === 'truth' ? s.games.tod.truth : s.games.tod.dare}${cur.card.ld ? ` ${s.games.tod.ldBadge}` : ''}` : undefined}
          body={cur ? textOf(cur.card.text, locale) : undefined}
          heat={cur?.card.heat ?? state.heat}
          emoji="🎭"
          footer={
            sent ? (
              <Txt variant="small" color={colors.success} center>{s.games.dares.sent}</Txt>
            ) : cur?.kind === 'dare' && cur.card.proof ? (
              <Txt variant="small" center color={colors.coral}>{cur.card.proof === 'snap' ? s.games.tod.proofSnap : s.games.tod.voiceHint}</Txt>
            ) : state.heat === 4 ? (
              <Txt variant="tiny" muted center>{s.games.tod.level4Note}</Txt>
            ) : null
          }
        />
      )}
    </Stage>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md },
  flex: { flex: 1 },
});
