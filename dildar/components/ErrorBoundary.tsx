import React from 'react';
import { DevSettings, Platform, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, gradients, space } from '@/lib/theme';
import { currentStrings } from '@/lib/i18n';
import { Txt } from './Txt';
import { Button } from './Button';

type State = { failed: boolean };

function reload() {
  if (Platform.OS === 'web') window.location.reload();
  else {
    import('expo-updates').then((U) => U.reloadAsync()).catch(() => DevSettings.reload());
  }
}

/** Branded screen for render crashes ("Something went wrong — reload"). */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { failed: false };
  static getDerivedStateFromError(): State {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    console.warn('render crash', error.message);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    const s = currentStrings().polish;
    return (
      <View style={styles.root} accessibilityRole="alert">
        <LinearGradient colors={gradients.night} style={StyleSheet.absoluteFill} />
        <Txt style={styles.emoji}>🥀</Txt>
        <Txt variant="title" center>{s.crashTitle}</Txt>
        <Txt muted center>{s.crashBody}</Txt>
        <Button title={s.crashReload} onPress={reload} />
      </View>
    );
  }
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, alignItems: 'stretch', justifyContent: 'center', padding: space.xl, gap: space.lg },
  emoji: { fontSize: 64, lineHeight: 84, textAlign: 'center' },
});
