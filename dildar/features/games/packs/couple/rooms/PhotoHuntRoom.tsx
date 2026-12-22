import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { Button } from '@/components/Button';
import { Glass } from '@/components/Glass';
import { Pressy } from '@/components/Pressy';
import { Txt } from '@/components/Txt';
import { haptic } from '@/lib/haptics';
import { loadEncryptedImage, encryptAndUpload, type UploadResult } from '@/lib/media';
import { useSession } from '@/lib/session';
import { colors, radius, space } from '@/lib/theme';
import { secureRandomInt } from '@/lib/crypto';
import { saveSecret, newSalt } from '../../../secrets';
import { Scoreboard } from '../../../ui/Scoreboard';
import { localized, tpl, usePackText } from '../../../packText';
import type { PackState } from '../../../registry';
import type { RoomProps } from '../../../rooms/types';
import { huntPromptById } from '../huntBank';
import {
  HUNT_SECONDS, huntBothCommitted, huntCommit, huntMakeCommit, huntRemainingSec, huntReveal, huntStage, huntStart, huntVote,
  type HuntState,
} from '../huntLogic';
import { Waiting, useNow, useRetryTick, useSecret } from '../ui';

type Secret = { path: string; nonce: string; salt: string };
type Draft = { uri: string; up: UploadResult | null; salt: string | null; busy: boolean; err: 'upload' | 'sync' | 'late' | 'perm' | null };

const TEXT = {
  ckb: {
    intro: 'ڕاوی وێنە: پرسیارێک دەردەکەوێت و هەردووکتان لە ٣ خولەکدا وێنەیەک دەگرن. دواتر پێکەوە دەردەکەون و دەنگ بۆ باشترینیان دەدەن.',
    start: 'دەستپێبکە', camera: '📷 وێنە بگرە', gallery: '🖼️ لە گاڵەری', sending: 'وێنە دەنێردرێت…', retry: 'دووبارە هەوڵ بدەرەوە',
    errUpload: 'وێنەکە نەنێردرا. هێڵی ئینتەرنێت بپشکنە.', errSync: 'نەتوانرا لەگەڵ هاوبەش هاوکات بکرێت.', errLate: 'کات تەواو بوو.', errPerm: 'مۆڵەتی کامێرا نەدراوە.',
    sent: 'وێنەکەت نێردرا ✓', waitName: 'چاوەڕێی وێنەی {name}ین…', timeUp: 'کات تەواو بوو!', noPhoto: 'وێنەی نەنارد', opening: 'کردنەوە…', loadFail: 'وێنەکە نەکرایەوە',
    you: 'تۆ', vote: '👍 ئەمە باشترە', voted: 'دەنگت درا', next: 'ئامانجی دواتر', skip: 'تێپەڕاندن', reload: 'دووبارە', votes: '{n} 👍', again: 'ئاگادار بە: کاتەکە دەڕوات',
  },
  en: {
    intro: 'Photo hunt: a prompt appears and you both take a photo within 3 minutes. Then both photos show side by side and you vote for the better one.',
    start: 'Start', camera: '📷 Take photo', gallery: '🖼️ Choose photo', sending: 'Sending your photo…', retry: 'Try again',
    errUpload: 'The photo did not upload. Check your connection.', errSync: 'Could not sync with your partner.', errLate: 'Time is up.', errPerm: 'Camera permission was not granted.',
    sent: 'Your photo is sent ✓', waitName: 'Waiting for {name}’s photo…', timeUp: 'Time is up!', noPhoto: 'did not send a photo', opening: 'Opening…', loadFail: 'Could not open the photo',
    you: 'You', vote: '👍 This one is better', voted: 'Vote cast', next: 'Next prompt', skip: 'Skip', reload: 'Reload', votes: '{n} 👍', again: 'Hurry, the clock is ticking',
  },
};

const fmtClock = (sec: number): string => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

/** Decrypts a photo into a data URI (with retry). */
function PhotoView({ path, nonce, t }: { path: string; nonce: string; t: typeof TEXT.en }) {
  const { sharedKey } = useSession();
  const [uri, setUri] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    setFailed(false);
    if (!sharedKey) return;
    loadEncryptedImage('chat-media', path, nonce, sharedKey)
      .then((u) => live && setUri(u))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [path, nonce, sharedKey, n]);
  if (uri) return <Image source={{ uri }} style={styles.photo} resizeMode="cover" />;
  return (
    <View style={[styles.photo, styles.photoEmpty]}>
      {failed ? (
        <>
          <Txt variant="small" muted center>{t.loadFail}</Txt>
          <Button small variant="glass" title={t.reload} onPress={() => setN((x) => x + 1)} />
        </>
      ) : (
        <ActivityIndicator color={colors.rose} />
      )}
    </View>
  );
}

export function PhotoHuntRoom({ sessionId, state, apply, me, partnerId, partnerName, locale, readOnly }: RoomProps<PackState>) {
  const t = usePackText(TEXT);
  const { couple, sharedKey } = useSession();
  const s = state as HuntState;
  const stateRef = useRef(s);
  stateRef.current = s;
  const prompt = s.prompt ? huntPromptById(s.prompt) : undefined;
  const slot = s.prompt ? `hunt.${s.round}.${s.prompt}` : '';
  const [mine, setMine] = useSecret<Secret>(sessionId, slot);
  const [draft, setDraft] = useState<Draft | null>(null);
  const draftRef = useRef<Draft | null>(null);
  const patchDraft = useCallback((p: Partial<Draft> | null) => {
    draftRef.current = p === null ? null : ({ ...(draftRef.current as Draft), ...p });
    setDraft(draftRef.current);
  }, []);
  const revealing = useRef(false);
  const [tick, retryLater] = useRetryTick();

  const nowTick = useNow(!!s.prompt);
  const stage = huntStage(s, nowTick);
  const remaining = huntRemainingSec(s, nowTick);
  const iCommitted = !!s.commits[me];

  useEffect(() => {
    patchDraft(null);
  }, [slot, patchDraft]);

  // open my photo once the round is over for both
  useEffect(() => {
    if (readOnly || !s.prompt || !mine || revealing.current || !s.commits[me] || s.reveals[me]) return;
    if (huntStage(s, Date.now()) !== 'reveal') return;
    revealing.current = true;
    const round = s.round;
    apply((x) => huntReveal(x as HuntState, me, mine.path, mine.nonce, mine.salt, Date.now(), round))
      .then((ok) => !ok && retryLater())
      .finally(() => {
        revealing.current = false;
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, mine, me, apply, readOnly, tick, stage]);

  /** upload (once) and commit */
  const submit = useCallback(async () => {
    const d = draftRef.current;
    const cur = stateRef.current;
    if (!d || !cur.prompt || !couple || !sharedKey || d.busy) return;
    const promptId = cur.prompt;
    const round = cur.round;
    patchDraft({ busy: true, err: null });
    try {
      let up = d.up;
      if (!up) {
        up = await encryptAndUpload('chat-media', couple.id, d.uri, sharedKey);
        patchDraft({ up });
      }
      const salt = d.salt ?? newSalt();
      patchDraft({ salt });
      await saveSecret(sessionId, `hunt.${round}.${promptId}`, { path: up.path, nonce: up.nonce, salt } satisfies Secret);
      setMine({ path: up.path, nonce: up.nonce, salt });
      const c = huntMakeCommit(promptId, up.path, up.nonce, salt);
      const ok = await apply((x) => huntCommit(x as HuntState, me, c, Date.now(), round));
      if (!ok) {
        patchDraft({ busy: false, err: 'sync' });
      } else if (!stateRef.current.commits[me] && stateRef.current.round === round) {
        patchDraft({ busy: false, err: 'late' });
      } else {
        haptic.success();
        patchDraft({ busy: false });
      }
    } catch {
      patchDraft({ busy: false, err: draftRef.current?.up ? 'sync' : 'upload' });
    }
  }, [apply, couple, me, patchDraft, sessionId, setMine, sharedKey]);

  const pick = async (source: 'camera' | 'library') => {
    if (iCommitted || readOnly || draftRef.current?.busy) return;
    try {
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          patchDraft({ uri: '', up: null, salt: null, busy: false, err: 'perm' });
          return;
        }
      }
      const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6, exif: false };
      const r = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      const a = r.canceled ? null : r.assets[0];
      if (!a) return;
      draftRef.current = { uri: a.uri, up: null, salt: null, busy: false, err: null };
      setDraft(draftRef.current);
      submit();
    } catch {
      patchDraft({ uri: '', up: null, salt: null, busy: false, err: 'perm' });
    }
  };

  const start = (force = false) => {
    haptic.send();
    const round = s.round;
    apply((x) => huntStart(x as HuntState, secureRandomInt, Date.now(), round, force));
  };

  // ── lobby ────────────────────────────────────────────────────────────────
  if (!s.prompt || !prompt) {
    return (
      <View style={styles.gap}>
        <Scoreboard scores={s.scores} />
        <Glass style={styles.center}>
          <Txt variant="hero" center>📸</Txt>
          <Txt center muted>{t.intro}</Txt>
        </Glass>
        {!readOnly && <Button title={t.start} onPress={() => start()} />}
      </View>
    );
  }

  const header = (
    <>
      <Scoreboard scores={s.scores} round={s.round} />
      <Animated.View key={s.prompt} entering={FadeIn}>
        <Glass style={styles.center}>
          <Txt variant="title" center>{localized(prompt.text, locale)}</Txt>
        </Glass>
      </Animated.View>
    </>
  );

  // ── shooting ─────────────────────────────────────────────────────────────
  if (stage === 'shoot') {
    const frac = Math.min(1, remaining / HUNT_SECONDS);
    const urgent = remaining <= 30;
    const err = draft?.err;
    return (
      <View style={styles.gap}>
        {header}
        <View style={styles.timer}>
          <Txt variant="hero" center color={urgent ? colors.danger : colors.text}>{fmtClock(remaining)}</Txt>
          <View style={styles.bar}>
            <View style={[styles.barFill, { width: `${frac * 100}%`, backgroundColor: urgent ? colors.danger : colors.rose }]} />
          </View>
        </View>
        {iCommitted ? (
          <Animated.View entering={ZoomIn.springify()} style={styles.gap}>
            {draft?.uri ? <Image source={{ uri: draft.uri }} style={styles.preview} resizeMode="cover" /> : null}
            <Txt center color={colors.success}>{t.sent}</Txt>
            {!huntBothCommitted(s) && <Waiting text={tpl(t.waitName, { name: partnerName })} />}
          </Animated.View>
        ) : readOnly ? null : (
          <View style={styles.gap}>
            {draft?.uri ? <Image source={{ uri: draft.uri }} style={styles.preview} resizeMode="cover" /> : null}
            {draft?.busy && <Waiting text={t.sending} />}
            {err && !draft?.busy && (
              <Animated.View entering={FadeIn} style={styles.gap}>
                <Txt center color={colors.danger} variant="small">
                  {err === 'upload' ? t.errUpload : err === 'sync' ? t.errSync : err === 'late' ? t.errLate : t.errPerm}
                </Txt>
                {(err === 'upload' || err === 'sync') && <Button title={t.retry} onPress={submit} />}
              </Animated.View>
            )}
            {!draft?.busy && (
              <View style={styles.row}>
                <Button variant="glass" title={t.camera} onPress={() => pick('camera')} style={styles.flex} />
                <Button variant="glass" title={t.gallery} onPress={() => pick('library')} style={styles.flex} />
              </View>
            )}
          </View>
        )}
      </View>
    );
  }

  // ── reveal + vote ────────────────────────────────────────────────────────
  const myVote = s.votes[me];
  const tally = (uid: string) => Object.values(s.votes).filter((v) => v === uid).length;
  const cell = (uid: string, name: string, delay: number) => {
    const r = s.reveals[uid];
    const waitingOpen = !!s.commits[uid] && !r;
    const count = tally(uid);
    return (
      <Animated.View entering={ZoomIn.delay(delay).springify()} style={styles.col}>
        <Txt variant="small" muted center>{name}</Txt>
        {r?.ok ? (
          <PhotoView path={r.path} nonce={r.nonce} t={t} />
        ) : (
          <View style={[styles.photo, styles.photoEmpty]}>
            {waitingOpen ? <ActivityIndicator color={colors.rose} /> : <Txt variant="small" muted center>{t.noPhoto}</Txt>}
            {waitingOpen ? <Txt variant="tiny" muted center>{t.opening}</Txt> : null}
          </View>
        )}
        {r?.ok && (
          myVote ? (
            <View style={[styles.voteBtn, myVote === uid && styles.voteOn]}>
              <Txt variant="small">{tpl(t.votes, { n: count })}</Txt>
            </View>
          ) : (
            <Pressy disabled={readOnly} onPress={() => { haptic.success(); const round = s.round; apply((x) => huntVote(x as HuntState, me, uid, round)); }} style={styles.voteBtn}>
              <Txt variant="small">{t.vote}</Txt>
            </Pressy>
          )
        )}
      </Animated.View>
    );
  };

  return (
    <View style={styles.gap}>
      {header}
      {remaining === 0 && !huntBothCommitted(s) && <Txt center color={colors.warning}>{t.timeUp}</Txt>}
      <View style={styles.row}>
        {cell(me, t.you, 0)}
        {cell(partnerId, partnerName, 150)}
      </View>
      {!readOnly && <Button title={t.next} onPress={() => start(true)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.md },
  center: { alignItems: 'center', gap: space.sm },
  row: { flexDirection: 'row', gap: space.md },
  flex: { flex: 1 },
  col: { flex: 1, gap: space.sm },
  timer: { gap: space.sm },
  bar: { height: 6, borderRadius: radius.pill, backgroundColor: colors.surface, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: radius.pill },
  preview: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.lg, backgroundColor: colors.surface },
  photo: { width: '100%', aspectRatio: 3 / 4, borderRadius: radius.lg, backgroundColor: colors.surface },
  photoEmpty: { alignItems: 'center', justifyContent: 'center', gap: space.sm, padding: space.sm, borderWidth: 1, borderColor: colors.border },
  voteBtn: { minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, paddingHorizontal: space.sm },
  voteOn: { borderColor: colors.accent, backgroundColor: 'rgba(255,77,109,0.18)' },
});
