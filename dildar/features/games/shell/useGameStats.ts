/**
 * Loads the latest finished games, decrypts them lazily (once per session id,
 * kept in memory) and turns them into stats. Reopening the screen is instant.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { decodeRow } from '../engine';
import { packDef } from '../registry';
import { computeStats, legacyCategory, outcomeFor, type GameRecord, type Stats } from '../stats';

const LIMIT = 300;
const CHUNK = 25;

type Cached = { rec: GameRecord | null; updatedAt: string };
// per couple: finished sessions never change, so decrypt each only once
const records = new Map<string, Cached>();
type Result = { stats: Stats; recent: GameRecord[] };
const results = new Map<string, Result>();
let owner: string | null = null;

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

export function useGameStats(enabled = true) {
  const { couple, userId, partner, sharedKey } = useSession();
  const coupleId = couple?.id ?? null;
  const partnerId = partner?.user_id ?? null;
  const [result, setResult] = useState<Result | null>(() => (coupleId ? results.get(coupleId) ?? null : null));
  const [loading, setLoading] = useState(!result);
  const [error, setError] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    if (!coupleId || !userId || !partnerId || !sharedKey) return;
    if (owner !== coupleId) {
      records.clear();
      results.clear();
      owner = coupleId;
    }
    const { data, error: e } = await api
      .from('game_sessions')
      .select('*')
      .eq('status', 'finished')
      .order('updated_at', { ascending: false })
      .limit(LIMIT);
    if (!alive.current) return;
    if (e || !data) {
      setError(true);
      setLoading(false);
      return;
    }
    setError(false);
    let n = 0;
    for (const row of data) {
      const hit = records.get(row.id);
      if (hit && hit.updatedAt === row.updated_at) continue;
      const st = decodeRow(row, sharedKey);
      let rec: GameRecord | null = null;
      if (st) {
        const def = packDef(row.game_type);
        const o = outcomeFor(st, userId, partnerId, def?.winner?.(st as never), def?.tally?.(st as never));
        const at = new Date(row.updated_at);
        rec = {
          id: row.id, type: row.game_type, cat: def?.category ?? legacyCategory(row.game_type),
          at: at.getTime(), hour: at.getHours(), outcome: o.outcome, me: o.me, them: o.them,
        };
      }
      records.set(row.id, { rec, updatedAt: row.updated_at });
      if (++n % CHUNK === 0) {
        await tick();
        if (!alive.current) return;
      }
    }
    const list = data.map((r) => records.get(r.id)?.rec).filter((r): r is GameRecord => !!r);
    const next: Result = { stats: computeStats(list), recent: list.slice(0, 20) };
    results.set(coupleId, next);
    setResult(next);
    setLoading(false);
  }, [coupleId, userId, partnerId, sharedKey]);

  useEffect(() => {
    if (enabled) load();
  }, [enabled, load]);

  return { stats: result?.stats ?? null, recent: result?.recent ?? [], loading, error, reload: load };
}
