import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { Txt } from '@/components/Txt';
import { colors, gradients, space } from '@/lib/theme';
import { useStrings } from '@/lib/i18n';
import { api, errorCode } from '@/lib/api';
import { haptic } from '@/lib/haptics';

export default function Welcome() {
  const s = useStrings();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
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
      <SafeAreaView style={styles.flex}>
        <KeyboardAwareScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" bottomOffset={24}>
          <Animated.View entering={FadeInDown.springify()} style={styles.hero}>
            <LinearGradient colors={gradients.accent} style={styles.logo}>
              <Ionicons name="heart" size={48} color={colors.text} />
            </LinearGradient>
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
  content: { flexGrow: 1, justifyContent: 'center', padding: space.xl, gap: space.xxl },
  hero: { alignItems: 'center', gap: space.md },
  logo: { width: 104, height: 104, borderRadius: 36, alignItems: 'center', justifyContent: 'center', marginBottom: space.md },
  form: { gap: space.md },
});
