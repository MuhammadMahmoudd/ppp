import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button } from '@/components/Button';
import { Glass } from '@/components/Glass';
import { Pressy } from '@/components/Pressy';
import { Txt } from '@/components/Txt';
import { colors, fonts, radius, space } from '@/lib/theme';
import { haptic } from '@/lib/haptics';
import { pressNow } from '@/lib/pressNow';
import { newSeed } from '../../packKit';
import { usePackText } from '../../packText';
import type { PackState } from '../../registry';
import type { RoomProps } from '../../rooms/types';
import { Stage } from '../../shell/Stage';
import { Scoreboard } from '../../ui/Scoreboard';
import { Segmented } from '../../ui/Segmented';
import { LEVELS, completion, generateSudoku, isSolvedFrom, sudokuProgress, sudokuSolved, sudokuStart, sudokuWinner, type Grid, type Level, type SudokuState } from './sudokuLogic';
import { Progress, ResultCard, ltr, useCommon, useKeys, useThrottled } from './ui';

const text = {
  ckb: {
    levels: { easy: 'ئاسان', medium: 'ناوەند', hard: 'قورس' } as Record<Level, string>,
    pickLevel: 'ئاستی سودوکو',
    mistakes: 'هەڵەکان نیشان بدە',
    on: 'بەڵێ',
    off: 'نەخێر',
    intro: 'هەمان پەزڵ بۆ هەردووکتان. یەکەم کەس بە ڕاستی تەواوی بکات دەبات. هیچ ڕێنمایی نییە.',
    notes: 'تێبینی',
    erase: 'سڕینەوە',
    lost: 'کۆتایی هات',
    solved: 'تەواوت کرد! 🧩',
  },
  en: {
    levels: { easy: 'Easy', medium: 'Medium', hard: 'Hard' } as Record<Level, string>,
    pickLevel: 'Sudoku level',
    mistakes: 'Show mistakes',
    on: 'On',
    off: 'Off',
    intro: 'Same puzzle for both of you. First to complete it correctly wins. No hints.',
    notes: 'Notes',
    erase: 'Erase',
    lost: 'Game over',
    solved: 'Solved! 🧩',
  },
};

type Local = { values: Grid; notes: number[] };
const LOCAL = new Map<string, Local>();
const peers = (a: number, b: number) => {
  const ra = Math.floor(a / 9), ca = a % 9, rb = Math.floor(b / 9), cb = b % 9;
  return ra === rb || ca === cb || (Math.floor(ra / 3) === Math.floor(rb / 3) && Math.floor(ca / 3) === Math.floor(cb / 3));
};

/** One square. Memoised: a tap only redraws the squares whose look changed, not all 81. */
const Cell = memo(function Cell({ i, size, v, nb, given, wrong, look, onPick }: {
  i: number; size: number; v: number; nb: number; given: boolean; wrong: boolean; look: 'sel' | 'same' | 'rel' | null; onPick: (i: number) => void;
}) {
  const r = Math.floor(i / 9);
  const col = i % 9;
  return (
    <Pressable
      {...pressNow}
      onPressIn={() => onPick(i)}
      accessibilityRole="button"
      accessibilityLabel={`${r + 1}-${col + 1}`}
      style={[
        styles.cell,
        { width: size, height: size, borderRightWidth: col === 8 ? 0 : col % 3 === 2 ? 2 : StyleSheet.hairlineWidth, borderBottomWidth: r === 8 ? 0 : r % 3 === 2 ? 2 : StyleSheet.hairlineWidth },
        look === 'rel' && styles.related,
        look === 'same' && styles.same,
        wrong && styles.wrong,
        look === 'sel' && styles.selected,
      ]}
    >
      {v ? (
        <Txt style={[styles.digit, ltr, { fontSize: size * 0.56, lineHeight: size * 0.8 }, given ? styles.given : styles.mine, wrong && { color: colors.danger }]}>{String(v)}</Txt>
      ) : nb ? (
        <View style={styles.notes}>
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
            <View key={d} style={styles.noteCell}>
              <Txt style={[styles.note, { fontSize: size * 0.24, lineHeight: size * 0.3 }]}>{nb & (1 << d) ? String(d) : ' '}</Txt>
            </View>
          ))}
        </View>
      ) : null}
    </Pressable>
  );
});

export function SudokuRoom({ sessionId, state, apply, me, partnerId, partnerName, readOnly }: RoomProps<PackState>) {
  const s = state as SudokuState;
  const t = usePackText(text);
  const c = useCommon();
  const [level, setLevel] = useState<Level>(s.level);
  const [show, setShow] = useState(s.showMistakes);
  const [sel, setSel] = useState<number | null>(null);
  const [noteMode, setNoteMode] = useState(false);
  const key = `${sessionId}|${s.seed}|${s.level}`;
  const puzzle = useMemo(() => (s.seed ? generateSudoku(s.seed, s.level) : null), [s.seed, s.level]);
  const blank = (): Local => ({ values: puzzle ? puzzle.puzzle.slice() : new Array(81).fill(0), notes: new Array(81).fill(0) });
  const [local, setLocal] = useState<Local>(() => LOCAL.get(key) ?? blank());
  const ref = useRef(local);
  const sent = useRef(false);

  useEffect(() => {
    const l = LOCAL.get(key) ?? blank();
    LOCAL.set(key, l);
    ref.current = l;
    sent.current = false;
    setLocal(l);
    setSel(null);
  }, [key, puzzle]);

  const sendProgress = useThrottled<number>((pct) => { apply((x) => sudokuProgress(x as SudokuState, me, pct)); }, 2000);
  const playing = s.phase === 'play' && !readOnly && !!puzzle;

  const commit = (next: Local) => {
    ref.current = next;
    LOCAL.set(key, next);
    setLocal(next);
    if (!puzzle) return;
    if (isSolvedFrom(puzzle.puzzle, next.values)) {
      if (!sent.current) {
        sent.current = true;
        haptic.success();
        apply((x) => sudokuSolved(x as SudokuState, me));
      }
    } else {
      sendProgress(completion(puzzle.puzzle, next.values, puzzle.solution));
    }
  };

  const enter = (d: number) => {
    if (!playing || sel === null || !puzzle || puzzle.puzzle[sel]) return;
    const cur = ref.current;
    const values = cur.values.slice();
    const notes = cur.notes.slice();
    if (noteMode && d > 0) {
      if (values[sel]) return;
      notes[sel] ^= 1 << d;
      haptic.select();
    } else {
      values[sel] = d;
      notes[sel] = 0;
      if (d > 0) {
        for (let i = 0; i < 81; i++) if (peers(i, sel)) notes[i] &= ~(1 << d);
        haptic.tap();
      } else haptic.select();
    }
    commit({ values, notes });
  };

  const moveSel = (dr: number, dc: number) => {
    setSel((p) => {
      const cur = p ?? 40;
      const r = Math.min(8, Math.max(0, Math.floor(cur / 9) + dr));
      const col = Math.min(8, Math.max(0, (cur % 9) + dc));
      return r * 9 + col;
    });
  };

  useKeys((e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^[1-9]$/.test(e.key)) enter(Number(e.key));
    else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') enter(0);
    else if (e.key === 'n' || e.key === 'N') setNoteMode((v) => !v);
    else if (e.key === 'ArrowLeft') { e.preventDefault(); moveSel(0, -1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); moveSel(0, 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); moveSel(-1, 0); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); moveSel(1, 0); }
  }, s.phase === 'play');

  const pick = useCallback((i: number) => { setSel(i); haptic.select(); }, []);
  const myPct = puzzle ? (s.phase === 'done' && s.solvedBy === me ? 100 : completion(puzzle.puzzle, local.values, puzzle.solution)) : 0;
  const selVal = sel !== null ? local.values[sel] : 0;
  const counts = useMemo(() => {
    const n = new Array(10).fill(0) as number[];
    local.values.forEach((v, i) => { if (v) n[v]++; });
    return n;
  }, [local.values, puzzle]);

  if (s.phase === 'setup' || !puzzle) {
    return (
      <Stage>
        <Scoreboard scores={s.scores} />
        <Glass style={styles.setup}>
          <Txt variant="heading" center>{t.pickLevel}</Txt>
          <Segmented value={level} disabled={readOnly} onChange={setLevel} options={LEVELS.map((l) => ({ value: l, label: t.levels[l] }))} />
          <Txt variant="small" muted center>{t.mistakes}</Txt>
          <Segmented value={show ? 'on' : 'off'} disabled={readOnly} onChange={(v) => setShow(v === 'on')} options={[{ value: 'on', label: t.on }, { value: 'off', label: t.off }]} />
          <Txt variant="small" muted center>{t.intro}</Txt>
          {!readOnly && <Button title={c.start} onPress={() => { haptic.success(); apply((x) => sudokuStart(x as SudokuState, level, show, newSeed())); }} />}
        </Glass>
      </Stage>
    );
  }

  return (
    <Stage
      top={<Progress mine={myPct} theirs={s.progress[partnerId] ?? 0} name={partnerName} />}
      footer={
        <>
          <View style={styles.padRow}>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
              <Pressy key={d} hapticStyle="none" disabled={!playing} onPress={() => enter(d)} accessibilityLabel={String(d)} style={[styles.num, counts[d] >= 9 && styles.numDone]}>
                <Txt style={[styles.numText, ltr]}>{String(d)}</Txt>
                <Txt style={[styles.numLeft, ltr]}>{counts[d] >= 9 ? '✓' : String(9 - counts[d])}</Txt>
              </Pressy>
            ))}
          </View>
          <View style={styles.padRow}>
            <Pressy hapticStyle="none" disabled={!playing} onPress={() => setNoteMode((v) => !v)} accessibilityState={{ selected: noteMode }} style={[styles.tool, noteMode && styles.toolOn]}>
              <Txt variant="small" center>✏️ {t.notes}</Txt>
            </Pressy>
            <Pressy hapticStyle="none" disabled={!playing} onPress={() => enter(0)} style={styles.tool}>
              <Txt variant="small" center>⌫ {t.erase}</Txt>
            </Pressy>
          </View>
        </>
      }
    >
      {({ w, h }) => {
        const cell = Math.floor((Math.min(w, h, 460) - 4) / 9);
        return (
          <View style={[styles.board, { width: cell * 9 + 4, height: cell * 9 + 4 }]}>
            <Scoreboard scores={s.scores} />
            {local.values.map((v, i) => {
              const given = puzzle.puzzle[i] !== 0;
              return (
                <Cell
                  key={i}
                  i={i}
                  size={cell}
                  v={v}
                  nb={local.notes[i]}
                  given={given}
                  wrong={s.showMistakes && !given && v !== 0 && v !== puzzle.solution[i]}
                  look={sel === null ? null : sel === i ? 'sel' : selVal !== 0 && v === selVal ? 'same' : peers(sel, i) ? 'rel' : null}
                  onPick={pick}
                />
              );
            })}
            {s.phase === 'done' && (
              <ResultCard
                winner={sudokuWinner(s)}
                me={me}
                readOnly={readOnly}
                notes={[s.solvedBy === me ? t.solved : t.lost]}
                onRematch={() => apply((x) => ({ ...(x as SudokuState), phase: 'setup', seed: '', progress: {}, solvedBy: null, round: (x as SudokuState).round + 1, updatedAt: new Date().toISOString() }))}
              />
            )}
          </View>
        );
      }}
    </Stage>
  );
}

const styles = StyleSheet.create({
  setup: { alignSelf: 'stretch', gap: space.md },
  board: { flexDirection: 'row', flexWrap: 'wrap', direction: 'ltr', borderRadius: radius.sm, overflow: 'hidden', borderWidth: 2, borderColor: colors.textFaint },
  cell: { alignItems: 'center', justifyContent: 'center', borderColor: colors.textFaint, backgroundColor: 'rgba(255,255,255,0.03)' },
  related: { backgroundColor: 'rgba(255,255,255,0.09)' },
  same: { backgroundColor: 'rgba(255,138,101,0.25)' },
  selected: { backgroundColor: 'rgba(255,77,109,0.38)' },
  wrong: { backgroundColor: 'rgba(255,90,95,0.22)' },
  digit: { fontFamily: fonts.semibold },
  given: { color: colors.text, fontFamily: fonts.bold },
  mine: { color: colors.ice },
  notes: { flexDirection: 'row', flexWrap: 'wrap', width: '100%', height: '100%', padding: 1 },
  noteCell: { width: '33.33%', height: '33.33%', alignItems: 'center', justifyContent: 'center' },
  note: { color: colors.textMuted, textAlign: 'center', fontFamily: fonts.regular },
  padRow: { flexDirection: 'row', gap: 4, direction: 'ltr' },
  num: { flex: 1, height: 50, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: colors.surfaceStrong, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  numText: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 28, color: colors.text },
  numLeft: { fontFamily: fonts.regular, fontSize: 10, lineHeight: 13, color: colors.textMuted },
  numDone: { opacity: 0.3 },
  tool: { flex: 1, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  toolOn: { borderColor: colors.accent, backgroundColor: 'rgba(255,77,109,0.18)' },
});
