import '@/lib/polyfills';
import React, { useEffect, useRef, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { Stack, router, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import {
  useFonts,
  IBMPlexSansArabic_400Regular,
  IBMPlexSansArabic_600SemiBold,
  IBMPlexSansArabic_700Bold,
} from '@expo-google-fonts/ibm-plex-sans-arabic';
import { DevSettings, Platform, StyleSheet } from 'react-native';
import { loadSettings } from '@/lib/settings';
import { applyDirection } from '@/lib/i18n';
import { startQueue } from '@/lib/offlineQueue';
import { wipeTemp } from '@/lib/media';
import { colors } from '@/lib/theme';
import { SessionProvider, useSession, type Stage } from '@/lib/session';
import { AppLockGate } from '@/features/lock/AppLockGate';
import { AppServices } from '@/features/home/AppServices';
import { NotConfigured } from '@/features/home/NotConfigured';
import { TonightGlow } from '@/features/spicy/TonightGlow';
import { IncomingOverlay } from '@/features/closeness/IncomingOverlay';
import { GameInviteBanner } from '@/features/games/GameInviteBanner';
import { AppFrame } from '@/components/AppFrame';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { OnboardingHost } from '@/features/onboarding/Walkthrough';
import { bindAudioUnlock } from '@/lib/sounds';
import { ScreenshotWatch } from '@/features/security/ScreenshotWatch';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

const ROUTE_FOR: Record<Exclude<Stage, 'loading' | 'unconfigured'>, string> = {
  signedOut: '/(auth)/welcome',
  needsKeys: '/setup/keys',
  needsPairing: '/setup/pair',
  needsProfile: '/setup/profile',
  ready: '/',
};
const GROUP_FOR: Record<Exclude<Stage, 'loading' | 'unconfigured'>, string> = {
  signedOut: '(auth)',
  needsKeys: 'setup',
  needsPairing: 'setup',
  needsProfile: 'setup',
  ready: '(main)',
};

function StageRouter() {
  const { stage } = useSession();
  const segments = useSegments() as string[];
  useEffect(() => {
    if (stage === 'loading' || stage === 'unconfigured') return;
    const group = segments[0];
    const leaf = segments[1];
    const want = ROUTE_FOR[stage];
    if (group !== GROUP_FOR[stage]) router.replace(want as never);
    else if (group === 'setup' && `/setup/${leaf}` !== want) router.replace(want as never);
    SplashScreen.hideAsync().catch(() => undefined);
  }, [stage, segments]);
  return null;
}

const SETUP_STAGES: Stage[] = ['signedOut', 'needsKeys', 'needsPairing', 'needsProfile'];

function Shell() {
  const { stage } = useSession();
  // If the user just went through sign-in/setup, don't ask for Face ID again
  // right away; the lock applies from the next open / 60s in background.
  const didSetup = useRef(false);
  if (SETUP_STAGES.includes(stage)) didSetup.current = true;
  if (stage === 'unconfigured') return <NotConfigured />;
  return (
    <AppLockGate enabled={stage === 'ready'} skipInitialLock={didSetup.current}>
      <StageRouter />
      {stage === 'ready' && <AppServices />}
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'fade', animationDuration: 220 }}>
        <Stack.Screen name="(main)" />
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="setup" />
      </Stack>
      {stage === 'ready' && (
        <>
          {/* app-wide incoming moments: touches, miss-you, Tonight?, game invites */}
          <IncomingOverlay />
          <TonightGlow />
          <GameInviteBanner />
          <ScreenshotWatch />
          <OnboardingHost />
        </>
      )}
    </AppLockGate>
  );
}

/** Fades out the pure-CSS heart splash from public/index.html (web only). */
function hideBootSplash() {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const el = document.getElementById('boot');
  if (!el) return;
  el.classList.add('boot-done');
  setTimeout(() => el.remove(), 400);
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ IBMPlexSansArabic_400Regular, IBMPlexSansArabic_600SemiBold, IBMPlexSansArabic_700Bold });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    bindAudioUnlock();
    loadSettings().then((s) => {
      if (applyDirection(s.locale)) {
        // RTL/LTR switch only takes effect after a reload.
        import('expo-updates')
          .then((U) => U.reloadAsync())
          .catch(() => (Platform.OS === 'web' ? window.location.reload() : DevSettings.reload()));
        return;
      }
      wipeTemp();
      startQueue();
      setReady(true);
    });
  }, []);

  const booted = fontsLoaded && ready;
  useEffect(() => {
    if (booted) hideBootSplash();
  }, [booted]);

  if (!booted) return null;
  return (
    <GestureHandlerRootView style={styles.root}>
      <AppFrame>
        <ErrorBoundary>
          <SafeAreaProvider>
            <KeyboardProvider statusBarTranslucent>
              <StatusBar style="light" />
              <SessionProvider>
                <Shell />
              </SessionProvider>
            </KeyboardProvider>
          </SafeAreaProvider>
        </ErrorBoundary>
      </AppFrame>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: colors.bg } });
