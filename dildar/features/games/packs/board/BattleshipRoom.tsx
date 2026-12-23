import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { Button } from '@/components/Button';
import { Pressy } from '@/components/Pressy';
import { Txt } from '@/components/Txt';
import { commit } from '@/lib/crypto';
import { colors, radius, space } from '@/lib/theme';
import { haptic } from '@/lib/haptics';
import { rng } from '../../packKit';
import { tpl, usePackText } from '../../packText';
import { loadSecret, newSalt, saveSecret } from '../../secrets';
import { Segmented } from '../../ui/Segmented';
import type { RoomProps } from '../../rooms/types';
import { Stage } from '../../shell/Stage';
import { sideOf } from './boardKit';
import {
  bsAnswer, bsAnswerShot, bsAudit, bsCommit, bsEmptyLayout, bsFire, bsFleet, bsPending, bsPlace, bsPlacedAll, bsRandomLayout, bsRematch,
  bsRemoveShip, bsReveal, bsSetSize, bsShipCells, type BattleshipState, type BsShot,
} from './battleshipLogic';
import { Hint, THEIRS, useBoardShell } from './ui';

type Secret = { layout: string; salt: string };
const slotOf = (round: number) => `bs.${round}`;
const SHIP = 'rgba(143,211,255,0.55)';

function Mark({ shot, big }: { shot: BsShot | undefined; big: number }) {
  if (!shot) return null;
  if (shot.res === null) return <Animated.View entering={FadeIn} style={[styles.pulse, { width: big * 0.4, height: big * 0.4, borderRadius: big * 0.2 }]} />;
  if (shot.res === 'miss') return <Animated.View entering={ZoomIn.springify()} style={[styles.miss, { width: big * 0.26, height: big * 0.26, borderRadius: big * 0.13 }]} />;
  return (
    <Animated.View entering={ZoomIn.springify().damping(8)}>
      <Txt style={{ fontSize: big * 0.55, lineHeight: big * 0.7 }}>{shot.res === 'sunk' ? '🔥' : '💥'}</Txt>
    </Animated.View>
  );
}

export function BattleshipRoom({ sessionId, state, apply, me, partnerId, partnerName, readOnly }: RoomProps<BattleshipState>) {
  const t = usePackText({
    ckb: {
      quick: 'خێرا ٨×٨', classic: 'کلاسیک ١٠×١٠', place: 'کەشتییەکانت دابنێ', placeHint: 'کەشتییەک هەڵبژێرە و لە تۆڕەکە لێی بدە بۆ دانان. بۆ هەڵگرتنەوە لە کەشتییەکە بدە.',
      rotate: 'سووڕاندن', random: 'هەڕەمەکی', clear: 'پاککردنەوە', ready: 'ئامادەم ✓', locked: 'کەشتییەکانت قفڵ کران 🔒', waitPlace: 'چاوەڕێی {name} بۆ دانانی کەشتییەکانی…',
      enemy: 'ئاوەکانی {name}', yours: 'کەشتییەکانی تۆ', fire: 'شوێنێک هەڵبژێرە و بسووتێنە!', waitAnswer: 'چاوەڕێی وەڵامی {name}…', aiming: '{name} ئامانج دەگرێت…',
      youHit: 'ئامانجت پێکا! 💥', youMiss: 'بەتاڵ بوو 💦', youSunk: 'کەشتییەکت نوقم کرد! 🔥', theyHit: '{name} کەشتییەکی پێکای 💥', theyMiss: '{name} بەتاڵی پێکا 💦', theySunk: '{name} کەشتییەکی نوقم کردی 🔥',
      enemyLeft: 'کەشتی دوژمن: {n}', yourLeft: 'کەشتییەکانت: {n}', lost: 'نەخشەی کەشتییەکانت لەم ئامێرەدا نەماوە، بۆیە ناتوانرێت وەڵامی تیرەکان بدرێتەوە.',
      verifying: 'پشکنینی دادپەروەری…', fair: '✅ یارییەکی دادپەروەرانە بوو — هەردوو نەخشە پشکنران', cheatYou: '⚠️ پشکنین دەریخست وەڵامەکانی تۆ لەگەڵ کەشتییەکانت نەدەگونجان', cheatThem: '⚠️ {name} فێڵی کردووە',
      rCommit: 'کەشتییەکان دوای دەستپێکردن گۆڕدرابوون', rLayout: 'نەخشەی کەشتییەکان ڕێگەپێدراو نەبوو', rAnswer: 'وەڵامەکان لەگەڵ کەشتییەکان نەدەگونجان',
    },
    en: {
      quick: 'Quick 8×8', classic: 'Classic 10×10', place: 'Place your fleet', placeHint: 'Pick a ship, then tap the grid to place it. Tap a placed ship to pick it up.',
      rotate: 'Rotate', random: 'Randomize', clear: 'Clear', ready: "I'm ready ✓", locked: 'Fleet locked in 🔒', waitPlace: 'Waiting for {name} to place their fleet…',
      enemy: "{name}'s waters", yours: 'Your fleet', fire: 'Tap a square to fire!', waitAnswer: 'Waiting for {name}…', aiming: '{name} is aiming…',
      youHit: 'Hit! 💥', youMiss: 'Miss 💦', youSunk: 'You sank a ship! 🔥', theyHit: '{name} hit your ship 💥', theyMiss: '{name} missed 💦', theySunk: '{name} sank one of your ships 🔥',
      enemyLeft: 'Enemy ships: {n}', yourLeft: 'Your ships: {n}', lost: "Your fleet layout is missing on this device, so shots can't be answered.",
      verifying: 'Verifying fair play…', fair: '✅ Fair game — both fleets verified', cheatYou: "⚠️ The check found your answers didn't match your fleet", cheatThem: '⚠️ {name} cheated',
      rCommit: 'the fleet was changed after the game began', rLayout: 'the fleet layout was not allowed', rAnswer: "answers didn't match the fleet",
    },
  });
  const size = state.size;
  const fleet = bsFleet(size);
  const mySide = sideOf(state.players, me);
  const theirSide = mySide === '1' ? '2' : '1';

  // ── my private fleet ────────────────────────────────────────────────────
  const [mine, setMine] = useState<Secret | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState(() => bsEmptyLayout(size));
  const [sel, setSel] = useState<number | null>(0);
  const [horizontal, setHorizontal] = useState(true);
  const slot = slotOf(state.round);

  useEffect(() => {
    let live = true;
    setLoaded(false);
    setMine(null);
    loadSecret<Secret>(sessionId, slot).then((v) => {
      if (!live) return;
      if (v && typeof v.layout === 'string') {
        setMine(v);
        setDraft(v.layout);
      }
      setLoaded(true);
    });
    return () => { live = false; };
  }, [sessionId, slot]);

  // a different board size invalidates a half-finished draft
  useEffect(() => {
    if (!mine) {
      setDraft(bsEmptyLayout(size));
      setSel(0);
    }
  }, [size, state.round, mine]);

  const myLayout = mine && mine.layout.length === size * size ? mine.layout : draft;
  const committed = !!state.commits[me];

  const commitFleet = async () => {
    if (readOnly || committed || !bsPlacedAll(draft, size)) return;
    const sec: Secret = mine ?? { layout: draft, salt: newSalt() };
    haptic.send();
    await saveSecret(sessionId, slot, sec);
    setMine(sec);
    const h = commit(sec.layout, sec.salt);
    apply((x) => bsCommit(x, me, h));
  };

  const tapPlace = (i: number) => {
    if (committed || readOnly || mine) return;
    const ch = draft[i];
    if (ch !== '0') {
      const k = Number(ch) - 1;
      const cells = bsShipCells(draft, k);
      setHorizontal(cells.length < 2 || cells[1] - cells[0] === 1);
      setDraft(bsRemoveShip(draft, k));
      setSel(k);
      haptic.select();
      return;
    }
    if (sel === null) return;
    // keep the ship on the board by sliding the anchor back if it would overhang
    const r = Math.floor(i / size);
    const c = i % size;
    const len = fleet[sel];
    const anchor = horizontal ? r * size + Math.min(c, size - len) : Math.min(r, size - len) * size + c;
    const next = bsPlace(draft, size, sel, anchor, horizontal);
    if (!next) {
      haptic.error();
      return;
    }
    haptic.tap();
    setDraft(next);
    const nextShip = fleet.findIndex((l, k) => bsShipCells(next, k).length !== l);
    setSel(nextShip < 0 ? null : nextShip);
  };

  // ── answering shots automatically (the defender's phone holds the layout) ─
  const answered = useRef('');
  const pending = bsPending(state);
  useEffect(() => {
    if (readOnly || state.phase !== 'battle' || !pending || pending.by === mySide || !mine) return;
    const idx = state.shots.length - 1;
    const key = `${state.round}:${idx}`;
    if (answered.current === key) return;
    answered.current = key;
    const prior = state.shots.slice(0, idx).filter((x) => x.by === pending.by).map((x) => x.at);
    const ans = bsAnswer(mine.layout, size, prior, pending.at);
    apply((x) => bsAnswerShot(x, me, idx, ans.res, ans.cells)).then((ok) => {
      if (!ok) answered.current = '';
    });
  }, [state, pending, mine, readOnly, mySide, me, size, apply]);

  // ── end of game: reveal the fleet so both phones can verify ─────────────
  const revealing = useRef(false);
  useEffect(() => {
    if (readOnly || (state.phase !== 'reveal' && state.phase !== 'done') || !mine || state.reveals[me] || revealing.current) return;
    revealing.current = true;
    apply((x) => bsReveal(x, me, mine.layout, mine.salt)).finally(() => { revealing.current = false; });
  }, [state.phase, state.reveals, mine, me, readOnly, apply]);

  const audit = useMemo(() => (state.phase === 'done' ? bsAudit(state) : null), [state]);

  const over = state.phase === 'reveal' || state.phase === 'done';
  const verdict = audit === null || (audit.status !== 'ok' && audit.status !== 'cheat')
    ? [t.verifying]
    : audit.status === 'ok'
      ? [t.fair]
      : [audit.cheater === me ? t.cheatYou : tpl(t.cheatThem, { name: partnerName }), audit.reason === 'commit' ? t.rCommit : audit.reason === 'layout' ? t.rLayout : t.rAnswer];
  useBoardShell({
    me, partnerId, points: state.scores, turn: state.phase === 'battle' ? state.turn : null, winner: over ? state.winner : null, readOnly, tint: false, delayMs: 1400,
    notes: over ? verdict : undefined, rematch: state.phase === 'done' ? () => apply((x) => bsRematch(x)) : undefined,
  });

  const fire = useCallback((i: number) => {
    haptic.send();
    apply((x) => bsFire(x, me, i));
  }, [apply, me]);

  // ═══ placement phase ═══════════════════════════════════════════════════
  if (state.phase === 'place') {
    const partnerReady = !!state.commits[partnerId];
    const canSize = !readOnly && !committed && !partnerReady && !mine;
    const allPlaced = bsPlacedAll(draft, size);
    const editing = !committed && !mine && !readOnly;
    return (
      <Stage
        top={canSize ? <Segmented value={String(size)} onChange={(v) => apply((x) => bsSetSize(x, v === '10' ? 10 : 8))} options={[{ value: '8', label: t.quick }, { value: '10', label: t.classic }]} /> : <Txt variant="heading" center>{t.place}</Txt>}
        footerHeight={106}
        footer={
          editing ? (
            <>
              {/* the tray turns into the Ready button once every ship is down */}
              {allPlaced ? (
                <Button title={t.ready} disabled={!loaded} onPress={commitFleet} />
              ) : (
                <View style={styles.tray}>
                  {fleet.map((len, k) => {
                    const placed = bsShipCells(draft, k).length === len;
                    return (
                      <Pressy key={k} hapticStyle="select" disabled={placed} onPress={() => setSel(k)} accessibilityLabel={`${len}`} style={[styles.chipShip, sel === k && styles.chipSel, placed && styles.chipDone]}>
                        <View style={styles.blocks}>
                          {Array.from({ length: len }, (_, b) => <View key={b} style={styles.block} />)}
                        </View>
                      </Pressy>
                    );
                  })}
                </View>
              )}
              <View style={styles.row}>
                <Button small variant="glass" style={styles.flex} title={`${horizontal ? '↔' : '↕'} ${t.rotate}`} onPress={() => setHorizontal((h) => !h)} />
                <Button small variant="glass" style={styles.flex} title={t.random} onPress={() => { haptic.tap(); setDraft(bsRandomLayout(size, rng)); setSel(null); }} />
                <Button small variant="glass" style={styles.flex} title={t.clear} onPress={() => { setDraft(bsEmptyLayout(size)); setSel(0); }} />
              </View>
            </>
          ) : committed ? (
            <Hint>{partnerReady ? t.locked : `${t.locked}  ·  ${tpl(t.waitPlace, { name: partnerName })}`}</Hint>
          ) : !readOnly ? (
            <Button title={t.ready} onPress={commitFleet} />
          ) : null
        }
      >
        {({ w, h }) => {
          const cell = Math.floor((Math.min(w, h, 460) - 2) / size);
          return (
            <View style={[styles.grid, { width: cell * size + 2, height: cell * size + 2 }]}>
              {Array.from({ length: size * size }, (_, i) => {
                const ch = myLayout[i];
                return (
                  <Pressable key={i} disabled={!editing} onPress={() => tapPlace(i)} style={[styles.water, { width: cell, height: cell }, ch !== '0' && styles.ship]} accessibilityLabel={`${i + 1}`} />
                );
              })}
              {editing && !/[1-9]/.test(draft) ? (
                <View style={styles.coach}><Txt variant="small" center>{t.placeHint}</Txt></View>
              ) : null}
            </View>
          );
        }}
      </Stage>
    );
  }

  // ═══ battle / reveal / done ═══════════════════════════════════════════
  const myShots = new Map<number, BsShot>();
  const theirShots = new Map<number, BsShot>();
  state.shots.forEach((s) => (s.by === mySide ? myShots : theirShots).set(s.at, s));
  const sunkEnemy = new Set<number>();
  state.shots.forEach((s) => { if (s.by === mySide && s.res === 'sunk') s.cells?.forEach((c) => sunkEnemy.add(c)); });
  const enemyLeft = fleet.length - state.shots.filter((s) => s.by === mySide && s.res === 'sunk').length;
  const yourLeft = fleet.length - state.shots.filter((s) => s.by === theirSide && s.res === 'sunk').length;
  const enemyReveal = state.reveals[partnerId]?.layout;
  const lastShot = state.shots[state.shots.length - 1];
  const lastDone = [...state.shots].reverse().find((s) => s.res !== null);
  const myTurn = state.phase === 'battle' && state.turn === me && !pending && !readOnly;
  const mini = Math.floor(120 / size);
  const lastMsg = lastDone
    ? lastDone.by === mySide
      ? lastDone.res === 'sunk' ? t.youSunk : lastDone.res === 'hit' ? t.youHit : t.youMiss
      : tpl(lastDone.res === 'sunk' ? t.theySunk : lastDone.res === 'hit' ? t.theyHit : t.theyMiss, { name: partnerName })
    : '';

  return (
    <Stage
      footer={
        <View style={styles.dock}>
          <View style={[styles.grid, { width: mini * size + 2, height: mini * size + 2 }]} accessibilityLabel={t.yours}>
            {Array.from({ length: size * size }, (_, i) => {
              const shot = theirShots.get(i);
              const mineShip = !!mine && myLayout[i] !== '0';
              return (
                <View key={i} style={[styles.water, { width: mini, height: mini }, mineShip && styles.ship, shot?.res && shot.res !== 'miss' && styles.hitBg]}>
                  <Mark shot={shot?.res ? shot : undefined} big={mini} />
                </View>
              );
            })}
          </View>
          <View style={styles.info}>
            <Txt variant="heading" key={state.shots.length} numberOfLines={2} color={lastDone?.by === mySide ? colors.rose : colors.text}>
              {lastMsg || (myTurn ? t.fire : tpl(t.aiming, { name: partnerName }))}
            </Txt>
            {!over && loaded && !mine && !readOnly ? (
              <Txt variant="tiny" color={colors.warning}>{t.lost}</Txt>
            ) : !over && lastMsg ? (
              <Txt variant="small" muted numberOfLines={1}>{myTurn ? t.fire : pending && pending.by === mySide ? tpl(t.waitAnswer, { name: partnerName }) : tpl(t.aiming, { name: partnerName })}</Txt>
            ) : null}
            <Txt variant="tiny" muted>{tpl(t.enemyLeft, { n: enemyLeft })}</Txt>
            <Txt variant="tiny" muted>{tpl(t.yourLeft, { n: yourLeft })}</Txt>
          </View>
        </View>
      }
    >
      {({ w, h }) => {
        const cell = Math.floor((Math.min(w, h, 460) - 2) / size);
        return (
          <View style={[styles.grid, myTurn && styles.gridOn, { width: cell * size + 2, height: cell * size + 2 }]} accessibilityLabel={tpl(t.enemy, { name: partnerName })}>
            {Array.from({ length: size * size }, (_, i) => {
              const shot = myShots.get(i);
              const hidden = enemyReveal && enemyReveal[i] !== '0' && !shot;
              const isLast = lastShot && lastShot.by === mySide && lastShot.at === i;
              return (
                <Pressable
                  key={i}
                  disabled={!myTurn || !!shot}
                  onPress={() => fire(i)}
                  accessibilityLabel={`${i + 1}`}
                  style={({ pressed }) => [styles.water, { width: cell, height: cell }, pressed && styles.aim, hidden && styles.revealed, shot?.res === 'hit' && styles.hitBg, (shot?.res === 'sunk' || sunkEnemy.has(i)) && styles.sunkBg, isLast && styles.lastRing]}
                >
                  <Mark shot={shot} big={cell} />
                </Pressable>
              );
            })}
          </View>
        );
      }}
    </Stage>
  );
}

const styles = StyleSheet.create({
  dock: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  info: { flex: 1, gap: 2 },
  coach: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', padding: space.lg, pointerEvents: 'none' },
  gridOn: { borderColor: colors.accent },
  aim: { backgroundColor: 'rgba(255,200,97,0.45)' },
  row: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  flex: { flex: 1 },
  grid: { alignSelf: 'center', flexDirection: 'row', flexWrap: 'wrap', borderRadius: radius.sm, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, backgroundColor: 'rgba(143,211,255,0.05)' },
  water: { alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(143,211,255,0.22)' },
  ship: { backgroundColor: SHIP },
  revealed: { backgroundColor: 'rgba(143,211,255,0.28)' },
  hitBg: { backgroundColor: 'rgba(255,77,109,0.35)' },
  sunkBg: { backgroundColor: 'rgba(128,15,47,0.7)' },
  lastRing: { borderWidth: 2, borderColor: colors.warning },
  miss: { backgroundColor: THEIRS, opacity: 0.55 },
  pulse: { backgroundColor: colors.warning, opacity: 0.8 },
  tray: { flexDirection: 'row', gap: 6, justifyContent: 'center', height: 54, alignItems: 'center' },
  chipShip: { paddingHorizontal: 7, height: 44, justifyContent: 'center', borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface },
  chipSel: { borderColor: colors.accent, backgroundColor: 'rgba(255,77,109,0.15)' },
  chipDone: { opacity: 0.35 },
  blocks: { flexDirection: 'row', gap: 2 },
  block: { width: 10, height: 14, borderRadius: 3, backgroundColor: SHIP },
});
