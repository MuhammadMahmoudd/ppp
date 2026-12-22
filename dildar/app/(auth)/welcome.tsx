import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Animated, { Easing, FadeInDown, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ambient } from '@/components/Ambient';
import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { Txt } from '@/components/Txt';
import { colors, gradients, space } from '@/lib/theme';
import { useStrings } from '@/lib/i18n';
import { api, errorCode } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { useReducedMotion } from '@/lib/settings';

export default function Welcome() {
  const s = useStrings();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const reduce = useReducedMotion();
  const beat = useSharedValue(1);
  useEffect(() => {
    if (reduce) return;
    beat.value = withRepeat(withSequence(withTiming(1.07, { duration: 700, easing: Easing.out(Easing.quad) }), withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) })), -1);
  }, [reduce, beat]);
  const beatStyle = useAnimatedStyle(() => ({ transform: [{ scale: beat.value }] }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (!username.trim() || !password) return setError(s.auth.errors.invalid);
    setBusy(true);
    try {
      const { error: e } = await api.auth.signInWithPassword({ email: username.trim(), password });
      if (e) throw e;
      haptic.success();
    } catch (e) {
      haptic.error();
      const code = errorCode(e);
      const map: Record<string, string> = {
        invalid_login: s.auth.errors.invalid,
        too_many_attempts: s.auth.errors.tooMany,
        network: s.auth.errors.network,
      };
      setError(map[code] ?? s.auth.errors.generic);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.root}>
      <LinearGradient colors={['#2A0E18', colors.bg]} style={StyleSheet.absoluteFill} />
      <Ambient count={9} />
      <SafeAreaView style={styles.flex}>
        <KeyboardAwareScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" bottomOffset={24}>
          <Animated.View entering={FadeInDown.springify()} style={styles.hero}>
            <Animated.View style={[styles.logoGlow, beatStyle]}>
              <LinearGradient colors={gradients.accent} style={styles.logo}>
                <Ionicons name="heart" size={48} color={colors.text} />
              </LinearGradient>
            </Animated.View>
            <Txt variant="hero" center>{s.auth.welcomeTitle}</Txt>
            <Txt muted center>{s.auth.welcomeSubtitle}</Txt>
          </Animated.View>

          <Animated.View entering={FadeInDown.delay(120).springify()} style={styles.form}>
            <Input label={s.auth.username} value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} autoComplete="username" textContentType="username" />
            <Input label={s.auth.password} value={password} onChangeText={setPassword} secureTextEntry textContentType="password" onSubmitEditing={submit} />
            {error ? <Txt color={colors.danger} center>{error}</Txt> : null}
            <Button title={s.auth.signIn} onPress={submit} loading={busy} />
          </Animated.View>
        </KeyboardAwareScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center', padding: space.xl, gap: space.xxl, width: '100%', maxWidth: 460, alignSelf: 'center' },
  hero: { alignItems: 'center', gap: space.md },
  logoGlow: { borderRadius: 36, marginBottom: space.md, ...(Platform.OS === 'web' ? ({ boxShadow: '0 12px 48px rgba(255,77,109,0.38)' } as object) : { shadowColor: colors.accent, shadowOpacity: 0.45, shadowRadius: 24, shadowOffset: { width: 0, height: 10 } }) },
  logo: { width: 104, height: 104, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  form: { gap: space.md },
});
