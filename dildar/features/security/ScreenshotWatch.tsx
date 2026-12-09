/**
 * App-wide screenshot awareness, like Snapchat:
 *  • iPhone app: any screenshot, on any screen, is reported to the partner
 *    (chat card + push + instant banner).
 *  • Website: browsers cannot see screenshots. Best effort only: desktop
 *    shortcuts (PrintScreen, Cmd+Shift+3/4/5, Win+Shift+S) are noticed.
 *  • The banner shows when the PARTNER takes one while you are in the app.
 */
import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import * as ScreenCapture from 'expo-screen-capture';
import { usePathname } from 'expo-router';
import Animated, { FadeInDown, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Txt } from '@/components/Txt';
import { colors, radius, space } from '@/lib/theme';
import { fmt, useStrings } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { getPresenceScreen, onBroadcast } from '@/lib/realtime';
import { haptic } from '@/lib/haptics';
import type { ScreenshotContext } from '@/lib/database.types';
import { reportScreenshot } from './useScreenGuard';

/** Which part of the app was on screen. */
function contextFor(path: string, pagerScreen: string): ScreenshotContext {
  if (path.startsWith('/vault')) return 'vault';
  if (path.startsWith('/spicy')) return 'spicy';
  if (path.startsWith('/snap')) return 'snap';
  if (path.startsWith('/games')) return 'game';
  if (path === '/' || path === '') return pagerScreen === 'camera' ? 'snap' : pagerScreen === 'games' ? 'game' : 'chat';
  return 'chat';
}

function isScreenshotShortcut(e: KeyboardEvent): boolean {
  if (e.key === 'PrintScreen') return true;
  if (e.metaKey && e.shiftKey && ['3', '4', '5'].includes(e.key)) return true; // macOS
  if (e.metaKey && e.shiftKey && e.key.toLowerCase() === 's') return true; // Windows snipping tool
  return false;
}

export function ScreenshotWatch() {
  const s = useStrings();
  const insets = useSafeAreaInsets();
  const { couple, sharedKey, partner } = useSession();
  const path = usePathname();
  const [banner, setBanner] = useState<string | null>(null);
  const coupleId = couple?.id ?? null;

  // my own screenshots → tell my partner
  useEffect(() => {
    if (!coupleId) return;
    const report = () => reportScreenshot(coupleId, sharedKey, contextFor(path, getPresenceScreen())).catch(() => undefined);
    if (Platform.OS === 'web') {
      const onKey = (e: KeyboardEvent) => isScreenshotShortcut(e) && report();
      window.addEventListener('keyup', onKey);
      return () => window.removeEventListener('keyup', onKey);
    }
    const sub = ScreenCapture.addScreenshotListener(report);
    return () => sub.remove();
  }, [coupleId, sharedKey, path]);

  // my partner took one while I'm here → live banner
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const off = onBroadcast('screenshot', () => {
      haptic.warning();
      setBanner(fmt(s.screenshot.banner, { name: partner?.display_name || s.common.partner }));
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setBanner(null), 5000);
    });
    return () => {
      off();
      if (timer) clearTimeout(timer);
    };
  }, [partner?.display_name, s]);

  if (!banner) return null;
  return (
    <Animated.View entering={FadeInDown.springify()} exiting={FadeOutUp} style={[styles.wrap, { top: insets.top + space.sm }]} pointerEvents="none">
      <View style={styles.pill}>
        <Txt variant="heading">{banner}</Txt>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', start: space.lg, end: space.lg, alignItems: 'center', zIndex: 900 },
  pill: { backgroundColor: colors.warning, paddingHorizontal: space.lg, paddingVertical: space.sm, borderRadius: radius.pill },
});
