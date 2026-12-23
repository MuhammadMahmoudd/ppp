import React, { createContext, useContext, useMemo } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, layout } from '@/lib/theme';
import { Ambient } from './Ambient';

type Frame = { width: number; height: number; framed: boolean };
const FrameCtx = createContext<Frame | null>(null);

/**
 * Size of the area the app actually renders in. On phones this is the window;
 * on wide web screens it is the centered column. Use this instead of
 * useWindowDimensions() for anything that must fit inside the app.
 */
export function useFrame(): Frame {
  const f = useContext(FrameCtx);
  const w = useWindowDimensions();
  return f ?? { width: w.width, height: w.height, framed: false };
}

// A transform makes the column the containing block for position: fixed
// descendants, so overlays can never escape it. (Web-only style.)
const WEB_COLUMN = (Platform.OS === 'web' ? { transform: 'translateZ(0)', isolation: 'isolate' } : {}) as unknown as ViewStyle;

/** Renders the whole app in a phone-width column over an elegant backdrop on wide web screens. */
export function AppFrame({ children }: { children: React.ReactNode }) {
  const win = useWindowDimensions();
  const wide = Platform.OS === 'web' && win.width > layout.breakpoint;
  const margin = wide && win.height > 760 ? 16 : 0;
  const width = Math.min(layout.columnMax, win.width);
  const height = win.height - margin * 2;
  const value = useMemo<Frame>(
    () => (wide ? { width, height, framed: true } : { width: win.width, height: win.height, framed: false }),
    [wide, width, height, win.width, win.height],
  );

  // One tree for both layouts: turning the phone sideways must not remount the app and end a running game.
  return (
    <FrameCtx.Provider value={value}>
      <View style={wide ? styles.backdrop : styles.fill}>
        {wide ? (
          <View style={[StyleSheet.absoluteFill, styles.noTouch]}>
            <LinearGradient colors={['#2A0E18', '#150A10', colors.bg]} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={StyleSheet.absoluteFill} />
            <Ambient count={9} />
          </View>
        ) : null}
        <View key="app" style={wide ? [styles.column, WEB_COLUMN, { width, height, borderRadius: margin ? 32 : 0 }] : styles.fill}>{children}</View>
      </View>
    </FrameCtx.Provider>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  noTouch: { pointerEvents: 'none' },
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  column: {
    overflow: 'hidden',
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 30px 90px rgba(0,0,0,0.65), 0 0 120px rgba(201,24,74,0.12)' } as object) : {}),
  },
});
