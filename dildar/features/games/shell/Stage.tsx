/**
 * The two layouts every game room uses.
 *  • Stage: never scrolls. `children` gets the exact free area in pixels and
 *    sizes its board to it. `footer` keeps a constant height so the board does
 *    not jump when a button appears.
 *  • Page: for cards and text. Content is centred, scrolls only when it is
 *    really longer than the screen, and the main buttons stay pinned below it.
 */
import React, { useState } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { space } from '@/lib/theme';

/** swipes on a board belong to the game, never to the page */
const WEB_STILL = (Platform.OS === 'web' ? { touchAction: 'none', userSelect: 'none' } : {}) as ViewStyle;

export type Area = { w: number; h: number };

export function Stage({ children, top, footer, footerHeight = 0, style }: {
  children: React.ReactNode | ((area: Area) => React.ReactNode);
  top?: React.ReactNode;
  footer?: React.ReactNode;
  footerHeight?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const [area, setArea] = useState<Area | null>(null);
  return (
    <View style={[styles.stage, WEB_STILL, style]}>
      {top}
      <View
        style={styles.area}
        onLayout={(e) => {
          const w = Math.floor(e.nativeEvent.layout.width);
          const h = Math.floor(e.nativeEvent.layout.height);
          setArea((a) => (a && a.w === w && a.h === h ? a : { w, h }));
        }}
      >
        {typeof children === 'function' ? (area && area.h > 0 ? children(area) : null) : children}
      </View>
      {footer || footerHeight ? <View style={[styles.footer, { minHeight: footerHeight }]}>{footer}</View> : null}
    </View>
  );
}

export function Page({ children, footer, scrollEnabled }: { children: React.ReactNode; footer?: React.ReactNode; scrollEnabled?: boolean }) {
  return (
    <View style={styles.page}>
      <KeyboardAwareScrollView
        style={styles.flex}
        contentContainerStyle={styles.pageContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        alwaysBounceVertical={false}
        overScrollMode="never"
        scrollEnabled={scrollEnabled}
        bottomOffset={24}
      >
        {children}
      </KeyboardAwareScrollView>
      {footer ? <View style={styles.pageFooter}>{footer}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  stage: { flex: 1, minHeight: 0, paddingHorizontal: space.md, paddingBottom: space.sm, gap: space.sm },
  area: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minHeight: 0, alignItems: 'center', justifyContent: 'center' },
  footer: { justifyContent: 'center', gap: space.sm },
  page: { flex: 1, minHeight: 0 },
  pageContent: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: space.lg, paddingVertical: space.sm, gap: space.md },
  pageFooter: { paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.sm, gap: space.sm },
});
