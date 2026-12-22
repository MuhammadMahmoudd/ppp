/** Shown-once gating for the first-time walkthrough. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createStore, useStore } from '@/lib/store';

export const ONBOARDING_KEY = 'dildar.onboarding.v1';

export const onboardingStore = createStore<{ open: boolean }>({ open: false });

/** True when the walkthrough has never been completed or dismissed. */
export async function shouldShowOnboarding(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(ONBOARDING_KEY)) == null;
  } catch {
    return false; // never nag if storage is unavailable
  }
}

export async function markOnboardingSeen(): Promise<void> {
  try {
    await AsyncStorage.setItem(ONBOARDING_KEY, '1');
  } catch {
    // ignore
  }
}

/** Opens the walkthrough only on first run. Resolves to whether it opened. */
export async function openOnboardingIfFirstRun(): Promise<boolean> {
  if (!(await shouldShowOnboarding())) return false;
  onboardingStore.set({ open: true });
  return true;
}

/** Re-open on demand (Settings → About). */
export function openOnboarding(): void {
  onboardingStore.set({ open: true });
}

export function closeOnboarding(): void {
  onboardingStore.set({ open: false });
  void markOnboardingSeen();
}

export function useOnboardingOpen(): boolean {
  return useStore(onboardingStore, (s) => s.open);
}
