jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_SETTINGS, settingsStore, updateSettings } from '../lib/settings';
import { PLANS, MASTER_VOLUME, soundsSupported, sound, play } from '../lib/sounds';
import { ONBOARDING_KEY, shouldShowOnboarding, markOnboardingSeen, openOnboardingIfFirstRun, onboardingStore, closeOnboarding, openOnboarding } from '../features/onboarding/state';
import { ckb } from '../i18n/ckb';
import { en } from '../i18n/en';

describe('settings', () => {
  it('sounds default on, haptics on', () => {
    expect(DEFAULT_SETTINGS.sounds).toBe(true);
    expect(DEFAULT_SETTINGS.haptics).toBe(true);
  });
  it('updateSettings toggles sounds', () => {
    updateSettings({ sounds: false });
    expect(settingsStore.get().sounds).toBe(false);
    updateSettings({ sounds: true });
    expect(settingsStore.get().sounds).toBe(true);
  });
});

describe('sounds', () => {
  it('are no-ops on native', () => {
    expect(soundsSupported()).toBe(false);
    expect(() => { sound.tap(); sound.send(); sound.success(); sound.error(); sound.pop(); play('tap'); }).not.toThrow();
  });
  it('plans are short, quiet and valid', () => {
    expect(MASTER_VOLUME).toBeLessThanOrEqual(0.5);
    for (const notes of Object.values(PLANS)) {
      expect(notes.length).toBeGreaterThan(0);
      for (const n of notes) {
        expect(n.freq).toBeGreaterThan(50);
        expect(n.dur).toBeLessThan(0.6);
        expect(n.gain).toBeLessThan(0.2);
      }
    }
  });
});

describe('onboarding gating', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    onboardingStore.set({ open: false });
  });
  it('shows on first run and opens once', async () => {
    expect(await shouldShowOnboarding()).toBe(true);
    expect(await openOnboardingIfFirstRun()).toBe(true);
    expect(onboardingStore.get().open).toBe(true);
    closeOnboarding();
    await new Promise((r) => setTimeout(r, 0));
    expect(await AsyncStorage.getItem(ONBOARDING_KEY)).toBe('1');
    onboardingStore.set({ open: false });
    expect(await openOnboardingIfFirstRun()).toBe(false);
  });
  it('does not appear when the key is pre-set', async () => {
    await AsyncStorage.setItem(ONBOARDING_KEY, '1');
    expect(await shouldShowOnboarding()).toBe(false);
    expect(await openOnboardingIfFirstRun()).toBe(false);
    expect(onboardingStore.get().open).toBe(false);
  });
  it('can be re-opened manually after being seen', async () => {
    await markOnboardingSeen();
    openOnboarding();
    expect(onboardingStore.get().open).toBe(true);
  });
});

describe('polish strings', () => {
  it('both languages have four steps', () => {
    expect(ckb.polish.onboarding.steps).toHaveLength(4);
    expect(en.polish.onboarding.steps).toHaveLength(4);
  });
});
