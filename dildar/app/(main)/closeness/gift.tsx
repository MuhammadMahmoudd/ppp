/** Write a gift (e.g. a birthday letter). It is encrypted and appears as a 🎁 button on your partner's screen. */
import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { Screen } from '@/components/Screen';
import { Header } from '@/components/Header';
import { Glass } from '@/components/Glass';
import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { Txt } from '@/components/Txt';
import { colors, space } from '@/lib/theme';
import { useStrings } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { api } from '@/lib/api';
import { sealString } from '@/lib/crypto';
import { postMessage } from '@/lib/messages';
import { haptic } from '@/lib/haptics';
import { withGiftPrefix } from '@/features/closeness/gift';

export default function NewGift() {
  const s = useStrings();
  const g = s.closeness.gift;
  const { couple, userId, sharedKey, partner } = useSession();
  const [title, setTitle] = useState(g.defaultTitle);
  const [letter, setLetter] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const send = async () => {
    if (!couple || !userId || !sharedKey || !letter.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      const finalTitle = withGiftPrefix(title || g.defaultTitle);
      const t = sealString(finalTitle, sharedKey);
      const { data, error } = await api
        .from('envelopes')
        .insert({ couple_id: couple.id, kind: 'when', title_ciphertext: t.c, title_nonce: t.n, unlock_at: null })
        .select('id')
        .single();
      if (error || !data) throw error ?? new Error('insert');
      const l = sealString(letter, sharedKey);
      const c = await api.from('envelope_contents').insert({ envelope_id: data.id, couple_id: couple.id, ciphertext: l.c, nonce: l.n });
      if (c.error) {
        await api.from('envelopes').delete().eq('id', data.id);
        throw c.error;
      }
      await postMessage({ coupleId: couple.id, senderId: userId, key: sharedKey, type: 'envelope', body: { t: 'envelope', envelopeId: data.id, title: finalTitle } });
      haptic.success();
      router.replace('/');
    } catch {
      haptic.error();
      setErr(s.auth.errors.generic);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen scroll header={<Header title={g.title} />}>
      <Txt muted center>{`${g.intro} ${partner?.display_name ?? ''}`}</Txt>
      <Glass style={styles.gap}>
        <Input label={g.titleLabel} value={title} onChangeText={setTitle} maxLength={80} />
        <Input label={g.letterLabel} value={letter} onChangeText={setLetter} multiline style={styles.letter} placeholder={g.letterPh} />
        {err ? <Txt color={colors.danger}>{err}</Txt> : null}
        <Button title={g.send} onPress={send} loading={busy} disabled={!letter.trim()} />
      </Glass>
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.md },
  letter: { minHeight: 260, textAlignVertical: 'top' },
});
