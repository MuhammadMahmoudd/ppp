/**
 * Tiny UI sounds generated with the Web Audio API — no audio files, no
 * dependencies. Web only; on native every call is a no-op (haptics cover it).
 * Browsers block audio until a user gesture, so the context is created and
 * resumed on the first pointer/key/touch event.
 */
import { Platform } from 'react-native';
import { settingsStore } from './settings';

export type SoundName = 'tap' | 'send' | 'success' | 'error' | 'pop';

type Note = { freq: number; endFreq?: number; at: number; dur: number; gain: number; type: OscillatorType };

/** Master volume — deliberately quiet. */
export const MASTER_VOLUME = 0.35;

/** Pure note plans so they can be unit-tested without audio. */
export const PLANS: Record<SoundName, Note[]> = {
  tap: [{ freq: 1100, endFreq: 760, at: 0, dur: 0.045, gain: 0.07, type: 'sine' }],
  pop: [{ freq: 480, endFreq: 900, at: 0, dur: 0.07, gain: 0.1, type: 'sine' }],
  send: [
    { freq: 320, endFreq: 980, at: 0, dur: 0.16, gain: 0.08, type: 'sine' },
    { freq: 640, endFreq: 1500, at: 0.02, dur: 0.14, gain: 0.035, type: 'triangle' },
  ],
  success: [
    { freq: 784, at: 0, dur: 0.16, gain: 0.09, type: 'sine' },
    { freq: 988, at: 0.09, dur: 0.16, gain: 0.09, type: 'sine' },
    { freq: 1319, at: 0.18, dur: 0.3, gain: 0.08, type: 'sine' },
  ],
  error: [
    { freq: 247, endFreq: 196, at: 0, dur: 0.18, gain: 0.09, type: 'triangle' },
    { freq: 196, endFreq: 165, at: 0.11, dur: 0.22, gain: 0.08, type: 'triangle' },
  ],
};

type AudioCtor = typeof AudioContext;
let ctx: AudioContext | null = null;
let unlockBound = false;

export function soundsSupported(): boolean {
  if (Platform.OS !== 'web') return false;
  const g = globalThis as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
  return !!(g.AudioContext ?? g.webkitAudioContext);
}

function getCtx(): AudioContext | null {
  if (ctx) return ctx;
  if (!soundsSupported()) return null;
  try {
    const g = globalThis as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
    const C = (g.AudioContext ?? g.webkitAudioContext) as AudioCtor;
    ctx = new C();
  } catch {
    ctx = null;
  }
  return ctx;
}

/** Call once at startup: unlocks audio on the first user gesture (autoplay policy). */
export function bindAudioUnlock(): void {
  if (unlockBound || !soundsSupported() || typeof document === 'undefined') return;
  unlockBound = true;
  const events = ['pointerdown', 'touchend', 'keydown', 'click'] as const;
  const unlock = () => {
    const c = getCtx();
    if (c && c.state === 'suspended') c.resume().catch(() => undefined);
    if (c && c.state !== 'closed') events.forEach((e) => document.removeEventListener(e, unlock, true));
  };
  events.forEach((e) => document.addEventListener(e, unlock, { capture: true, passive: true }));
}

export function play(name: SoundName): void {
  if (Platform.OS !== 'web') return;
  if (!settingsStore.get().sounds) return;
  const c = getCtx();
  if (!c) return;
  try {
    if (c.state === 'suspended') c.resume().catch(() => undefined);
    if (c.state !== 'running' && c.state !== 'suspended') return;
    const t0 = c.currentTime + 0.005;
    for (const n of PLANS[name]) {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = n.type;
      const start = t0 + n.at;
      osc.frequency.setValueAtTime(n.freq, start);
      if (n.endFreq) osc.frequency.exponentialRampToValueAtTime(n.endFreq, start + n.dur);
      const peak = n.gain * MASTER_VOLUME * 2;
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(peak, start + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, start + n.dur);
      osc.connect(g).connect(c.destination);
      osc.start(start);
      osc.stop(start + n.dur + 0.02);
    }
  } catch {
    // audio is never essential
  }
}

export const sound = {
  tap: () => play('tap'),
  send: () => play('send'),
  success: () => play('success'),
  error: () => play('error'),
  pop: () => play('pop'),
};
