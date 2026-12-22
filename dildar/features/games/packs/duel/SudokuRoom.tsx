import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '@/components/Button';
import { Glass } from '@/components/Glass';
import { Pressy } from '@/components/Pressy';
import { Txt } from '@/components/Txt';
import { colors, fonts, radius, space } from '@/lib/theme';
import { haptic } from '@/lib/haptics';
import { newSeed } from '../../packKit';
import { usePackText } from '../../packText';
import type { PackState } from '../../registry';
import type { RoomProps } from '../../rooms/types';
import { Scoreboard } from '../../ui/Scoreboard';
import { Segmented } from '../../ui/Segmented';
import { LEVELS, completion, generateSudoku, isSolvedFrom, sudokuProgress, sudokuSolved, sudokuStart, sudokuWinner, type Grid, type Level, type SudokuState } from './sudokuLogic';
import { Bar, ResultCard, ltr, useCommon, useKeys, useThrottled } from './ui';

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
    pct: 'تەواوبوون',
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
    pct: 'Complete',
  },
};

type Local = { values: Grid; notes: number[] };
const LOCAL = new Map<string, Local>();
const peers = (a: number, b: number) => {
  const ra = Math.floor(a / 9), ca = a % 9, rb = Math.floor(b / 9), cb = b % 9;
  return ra === rb || ca === cb || (Math.floor(ra / 3) === Math.floor(rb / 3) && Math.floor(ca / 3) === Math.floor(cb / 3));
};

export function SudokuRoom({ sessionId, state, apply, me, partnerId, partnerName, readOnly }: RoomProps<PackState>) {
  const s = state as SudokuState;
  const t = usePackText(text);
  const c = useCommon();
  const [level, setLevel] = useState<Level>(s.level);
  const [show, setShow] = useState(s.showMistakes);
  const [sel, setSel] = useState<number | null>(null);
  const [noteMode, setNoteMode] = useState(false);
  const [width, setWidth] = useState(320);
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

  const bs = Math.min(width, 380);
  const cell = Math.floor(bs / 9);
  const size = cell * 9;
  const myPct = puzzle ? (s.phase === 'done' && s.solvedBy === me ? 100 : completion(puzzle.puzzle, local.values, puzzle.solution)) : 0;
  const selVal = sel !== null ? local.values[sel] : 0;
  const counts = useMemo(() => {
    const n = new Array(10).fill(0) as number[];
    local.values.forEach((v, i) => { if (v && puzzle && v === puzzle.solution[i]) n[v]++; });
    return n;
  }, [local.values, puzzle]);

  return (
    <View style={styles.gap} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <Scoreboard scores={s.scores} />

      {s.phase === 'setup' && (
        <Glass style={styles.gap}>
          <Txt variant="heading" center>{t.pickLevel}</Txt>
          <Segmented value={level} disabled={readOnly} onChange={setLevel} options={LEVELS.map((l) => ({ value: l, label: t.levels[l] }))} />
          <Txt variant="small" muted center>{t.mistakes}</Txt>
          <Segmented value={show ? 'on' : 'off'} disabled={readOnly} onChange={(v) => setShow(v === 'on')} options={[{ value: 'on', label: t.on }, { value: 'off', label: t.off }]} />
          <Txt variant="small" muted center>{t.intro}</Txt>
          {!readOnly && <Button title={c.start} onPress={() => { haptic.success(); apply((x) => sudokuStart(x as SudokuState, level, show, newSeed())); }} />}
        </Glass>
      )}

      {s.phase !== 'setup' && puzzle && (
        <>
          <Bar pct={myPct} label={`${c.you} · ${t.pct}`} color={colors.rose} />
          <Bar pct={s.progress[partnerId] ?? 0} label={`${partnerName} · ${t.pct}`} color={colors.coral} />

          {!readOnly && (
            <View style={[styles.board, { width: size, height: size }]}>
              {Array.from({ length: 9 }, (_, r) => (
                <View key={r} style={styles.row}>
                  {Array.from({ length: 9 }, (_, col) => {
                    const i = r * 9 + col;
                    const given = puzzle.puzzle[i] !== 0;
                    const v = local.values[i];
                    const wrong = s.showMistakes && !given && v !== 0 && v !== puzzle.solution[i];
                    const isSel = sel === i;
                    const related = sel !== null && !isSel && peers(sel, i);
                    const same = selVal !== 0 && v === selVal && !isSel;
                    const nb = local.notes[i];
                    return (
                      <Pressy
                        key={col}
                        hapticStyle="none"
                        scaleTo={0.92}
                        disabled={s.phase !== 'play'}
                        onPress={() => { setSel(i); haptic.select(); }}
                        accessibilityLabel={`${r + 1}-${col + 1}`}
                        style={[
                          styles.cell,
                          { width: cell, height: cell, borderEndWidth: col % 3 === 2 && col < 8 ? 2 : StyleSheet.hairlineWidth, borderBottomWidth: r % 3 === 2 && r < 8 ? 2 : StyleSheet.hairlineWidth },
                          related && styles.related,
                          same && styles.same,
                          wrong && styles.wrong,
                          isSel && styles.selected,
                        ]}
                      >
                        {v ? (
                          <Txt style={[styles.digit, ltr, { fontSize: cell * 0.5, lineHeight: cell * 0.7 }, given ? styles.given : styles.mine, wrong && { color: colors.danger }]}>{String(v)}</Txt>
                        ) : nb ? (
                          <View style={styles.notes}>
                            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
                              <View key={d} style={styles.noteCell}>
                                <Txt style={[styles.note, { fontSize: cell * 0.24, lineHeight: cell * 0.3 }]}>{nb & (1 << d) ? String(d) : ' '}</Txt>
                              </View>
                            ))}
                          </View>
                        ) : null}
                      </Pressy>
                    );
                  })}
                </View>
              ))}
            </View>
          )}

          {playing && (
            <View style={styles.gap}>
              <View style={styles.padRow}>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
                  <Pressy key={d} hapticStyle="none" onPress={() => enter(d)} style={[styles.num, counts[d] >= 9 && styles.numDone]}>
                    <Txt variant="title" style={ltr}>{String(d)}</Txt>
                  </Pressy>
                ))}
              </View>
              <View style={styles.padRow}>
                <Pressy hapticStyle="none" onPress={() => setNoteMode((v) => !v)} style={[styles.tool, noteMode && styles.toolOn]}>
                  <Txt variant="small" center>✏️ {t.notes}</Txt>
                </Pressy>
                <Pressy hapticStyle="none" onPress={() => enter(0)} style={styles.tool}>
                  <Txt variant="small" center>⌫ {t.erase}</Txt>
                </Pressy>
              </View>
            </View>
          )}
        </>
      )}

      {s.phase === 'done' && (
        <ResultCard winner={sudokuWinner(s)} me={me} partnerName={partnerName} readOnly={readOnly} onRematch={() => apply((x) => ({ ...(x as SudokuState), phase: 'setup', seed: '', progress: {}, solvedBy: null, round: (x as SudokuState).round + 1, updatedAt: new Date().toISOString() }))}>
          <Txt variant="small" muted center>{s.solvedBy === me ? t.solved : t.lost}</Txt>
        </ResultCard>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.md },
  board: { alignSelf: 'center', direction: 'ltr', borderRadius: radius.sm, overflow: 'hidden', borderWidth: 2, borderColor: colors.textFaint },
  row: { flexDirection: 'row' },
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
  num: { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: colors.surfaceStrong, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  numDone: { opacity: 0.3 },
  tool: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  toolOn: { borderColor: colors.accent, backgroundColor: 'rgba(255,77,109,0.18)' },
});
