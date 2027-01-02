import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { CARD_PAD } from '../lib/layout';
import { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import { supabase } from '../lib/supabase';
import { hoverCard } from '../lib/hover-card';
import { ShareIcon, UserIcon } from './ActionIcons';

type Share = { id: string; email: string; name: string; created_at: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// The messages share_material() raises on purpose; anything else gets a plain one.
const KNOWN = ['No account uses that email', 'You cannot share with yourself', 'Lecture not found'];

const data = (name: string) => ({ dataSet: { [name]: 'true' } } as object);

// Up to two letters for the avatar: from the name, or from the email without one.
function initials(s: Share) {
  const words = s.name.trim().split(/\s+/).filter(Boolean);
  return (words.length ? words.slice(0, 2).map((w) => w[0]).join('') : s.email[0]).toUpperCase();
}

export default function ShareMaterial({ documentId }: { documentId: string }) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [email, setEmail] = useState('');
  const [shares, setShares] = useState<Share[] | null>(null); // null while loading
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [revoking, setRevoking] = useState<Share | null>(null); // asked to confirm
  const [removing, setRemoving] = useState(false);
  const [focused, setFocused] = useState(false);

  const load = useCallback(async () => {
    const { data, error: failed } = await supabase.rpc('list_document_shares', { p_document_id: documentId });
    if (failed) { setError('The list of people could not be loaded.'); return; }
    setShares((data ?? []) as Share[]);
  }, [documentId]);

  useEffect(() => { void load(); }, [load]);

  // Web rules for this tab and its dialog: hover and focus, which React Native styles cannot express.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const here = ':is(#lecture [data-share], [data-share-dialog])';
    const style = document.createElement('style');
    style.textContent = `
      ${here} [role="button"]{transition:background-color 200ms,border-color 200ms,box-shadow 200ms,filter 200ms,transform 150ms;}
      #lecture [data-share] [role="button"]:hover{filter:none;}
      ${here} [role="button"]:focus:not(:focus-visible){outline:none;}
      #lecture [data-share] [data-send]:not([aria-disabled="true"]):hover{filter:brightness(1.05);box-shadow:0 8px 18px rgba(185, 154, 232, 0.5);}
      #lecture [data-share] [data-person]{transition:background-color 200ms,border-color 200ms;}
      #lecture [data-share] [data-person]:hover{background-color:${colors.blueWash};border-color:${colors.blue};}
      #lecture [data-share] [data-remove]:hover{border-color:${colors.danger};background-color:${colors.warm};}
      #lecture [data-share] [data-field]{transition:border-color 200ms,box-shadow 200ms;}
      @media (prefers-reduced-motion:reduce){${here} *{transition:none !important;}}`;
    document.head.appendChild(style);
    return () => { style.remove(); };
  }, [colors]);

  const address = email.trim();
  const canShare = !busy && address !== '';

  async function share() {
    if (!canShare) return;
    setError(null);
    setDone(null);
    if (!EMAIL.test(address)) return setError('Enter a full email address, like name@university.edu.');
    if (shares?.some((s) => s.email.toLowerCase() === address.toLowerCase())) return setError(`${address} already has access.`);
    setBusy(true);
    const { error: failed } = await supabase.rpc('share_material', { p_document_id: documentId, p_email: address });
    setBusy(false);
    if (failed) return setError(KNOWN.includes(failed.message) ? failed.message : 'The lecture could not be shared. Try again.');
    setEmail('');
    setDone(`${address} can now open it under Lectures, “Shared with me”. No email is sent, so let them know.`);
    await load();
  }

  async function revoke(person: Share) {
    setError(null);
    setDone(null);
    setRemoving(true);
    const { error: failed } = await supabase.rpc('revoke_material', { p_share_id: person.id });
    setRemoving(false);
    setRevoking(null);
    if (failed) return setError('Access could not be removed. Try again.');
    setDone(`${person.email} no longer has access.`);
    await load();
  }

  const off = !canShare && !busy;

  return (
    <View style={styles.box} {...data('share')}>
      <View style={styles.header}>
        <View aria-hidden style={styles.mark}><ShareIcon color={colors.onPurple} /></View>
        <View style={styles.headerText}>
          <Text accessibilityRole="header" style={styles.heading}>Share your lecture</Text>
          <Text style={styles.meta}>Give a classmate your study materials. They sign in with their own account and read them in Companion. Your original file stays private.</Text>
        </View>
      </View>

      <View {...hoverCard} style={styles.card}>
        <View>
          <Text accessibilityRole="header" style={styles.title}>Invite a classmate</Text>
          <Text style={styles.meta}>Use the email of their Companion account.</Text>
        </View>
        {/* One frame around the field and its button, so they read as a single control. */}
        <View {...data('field')} style={[styles.form, focused && styles.formFocused, error !== null && address !== '' && styles.formBad]}>
          <TextInput accessibilityLabel="Classmate email" placeholder="friend@university.edu" placeholderTextColor={colors.muted}
            autoCapitalize="none" autoCorrect={false} keyboardType="email-address" maxLength={254} value={email}
            onChangeText={(text) => { setEmail(text); setError(null); }} onSubmitEditing={share}
            onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
            style={styles.input} {...data('ringless')} />
          <Pressable accessibilityRole="button" accessibilityState={{ busy, disabled: !canShare }} aria-busy={busy} disabled={!canShare}
            {...data('send')} style={({ pressed }) => [styles.primary, off && styles.off, pressed && styles.pressed]} onPress={share}>
            {busy && <ActivityIndicator size="small" color={colors.onPurple} />}
            <Text style={off ? styles.offText : styles.primaryText}>{busy ? 'Sharing…' : 'Share lecture'}</Text>
          </Pressable>
        </View>
        {error && <Text accessibilityRole="alert" style={[styles.notice, styles.bad]}>{error}</Text>}
        {done && <Text accessibilityLiveRegion="polite" style={[styles.notice, styles.good]}>✓ {done}</Text>}
      </View>

      <View {...hoverCard} style={styles.card}>
        <View style={styles.titleRow}>
          <Text accessibilityRole="header" style={styles.title}>People with access</Text>
          {!!shares?.length && <Text style={styles.count}>{shares.length}</Text>}
        </View>
        {shares === null && !error && <ActivityIndicator color={colors.ink} />}
        {shares?.length === 0 && (
          <View style={styles.empty}>
            <View aria-hidden style={styles.emptyMark}><UserIcon color={colors.ink} size={20} /></View>
            <Text style={styles.strong}>Only you, for now</Text>
            <Text style={styles.meta}>People you share with appear here.</Text>
          </View>
        )}
        {shares?.map((s) => (
          <View key={s.id} {...data('person')} style={styles.person}>
            <View aria-hidden style={styles.avatar}><Text style={styles.primaryText}>{initials(s)}</Text></View>
            <View style={styles.who}>
              <Text style={styles.name}>{s.name.trim() || s.email}</Text>
              {s.name.trim() !== '' && <Text style={styles.email}>{s.email}</Text>}
              <Text style={styles.since}>Has access since {new Date(s.created_at).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}</Text>
            </View>
            <View style={styles.badge}>
              <View style={styles.badgeDot} />
              <Text style={styles.badgeText}>Has access</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={`Remove access for ${s.email}`} {...data('remove')}
              style={({ pressed }) => [styles.remove, pressed && styles.pressed]} onPress={() => setRevoking(s)}>
              <Text style={styles.removeText}>Remove access</Text>
            </Pressable>
          </View>
        ))}
      </View>

      <Modal visible={!!revoking} transparent animationType="fade" onRequestClose={() => { if (!removing) setRevoking(null); }}>
        <View style={styles.backdrop} {...data('shareDialog')}>
          <View accessibilityRole="alert" style={styles.dialog}>
            <Text accessibilityRole="header" style={styles.dialogTitle}>Remove access?</Text>
            <Text style={styles.meta}>
              <Text style={styles.strong}>{revoking?.name.trim() ? `${revoking.name.trim()} (${revoking.email})` : revoking?.email}</Text>
              {' '}will no longer be able to open this lecture’s study materials. You can share it again later.
            </Text>
            <View style={styles.choices}>
              <Pressable accessibilityRole="button" disabled={removing} style={styles.cancel} onPress={() => setRevoking(null)}>
                <Text style={styles.strong}>Cancel</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityState={{ busy: removing }} disabled={removing} style={styles.confirm}
                onPress={() => { if (revoking) void revoke(revoking); }}>
                {removing && <ActivityIndicator size="small" color={colors.card} />}
                <Text style={styles.confirmText}>{removing ? 'Removing…' : 'Remove access'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function makeStyles(c: Colors) {
  return StyleSheet.create({
  box: { gap: 14, width: '100%', maxWidth: 820, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  mark: { width: 48, height: 48, borderRadius: 16, backgroundColor: c.purple, alignItems: 'center', justifyContent: 'center', boxShadow: '0 8px 18px rgba(185, 154, 232, 0.4)' },
  headerText: { flex: 1, gap: 4 },
  heading: { fontWeight: '800', fontSize: 22, lineHeight: 28, color: c.ink },
  title: { fontWeight: '800', fontSize: 16, color: c.ink },
  meta: { color: c.muted, lineHeight: 20 },
  strong: { color: c.ink, fontWeight: '700' },
  card: { backgroundColor: c.card, borderRadius: 20, borderWidth: 1, borderColor: c.blueLine, padding: CARD_PAD, gap: 14, boxShadow: c.shadow },
  form: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, padding: 5, borderRadius: 18, borderWidth: 1.5, borderColor: c.blue, backgroundColor: c.cream },
  formFocused: { borderColor: c.purple, boxShadow: '0 0 0 3px rgba(185, 154, 232, 0.35)' },
  formBad: { borderColor: c.danger },
  input: { flexGrow: 1, flexBasis: 220, minWidth: 0, minHeight: 46, paddingHorizontal: 12, color: c.ink, fontSize: 15 },
  primary: { flexGrow: 1, flexDirection: 'row', gap: 8, maxWidth: '100%', minHeight: 46, minWidth: 160, paddingHorizontal: 20, borderRadius: 13, backgroundColor: c.purple, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: c.onPurple, fontWeight: '800' },
  off: { backgroundColor: c.wash },
  offText: { color: c.muted, fontWeight: '700' },
  pressed: { opacity: 0.75, transform: [{ scale: 0.98 }] },
  notice: { borderRadius: 12, overflow: 'hidden', paddingHorizontal: 12, paddingVertical: 8, color: c.ink },
  good: { backgroundColor: c.chips[2].bg },
  bad: { backgroundColor: c.warm, color: c.danger },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  count: { overflow: 'hidden', minWidth: 24, textAlign: 'center', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: c.blueWash, color: c.ink, fontSize: 12, fontWeight: '800' },
  empty: { alignItems: 'center', gap: 6, paddingVertical: 20, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.blue },
  emptyMark: { width: 40, height: 40, borderRadius: 999, backgroundColor: c.blueWash, alignItems: 'center', justifyContent: 'center' },
  person: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1, borderColor: c.line, backgroundColor: c.cream },
  avatar: { width: 42, height: 42, borderRadius: 999, backgroundColor: c.purple, alignItems: 'center', justifyContent: 'center' },
  who: { flexGrow: 1, flexShrink: 1, flexBasis: 180 },
  name: { color: c.ink, fontWeight: '800', fontSize: 15, lineHeight: 21 },
  email: { color: c.ink, fontSize: 13, lineHeight: 19 },
  since: { color: c.muted, fontSize: 12, lineHeight: 18 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: c.chips[2].bg },
  badgeDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: c.chips[2].fg },
  badgeText: { color: c.chips[2].fg, fontSize: 12, fontWeight: '800' },
  remove: { minHeight: 44, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: c.line, justifyContent: 'center' },
  removeText: { color: c.danger, fontWeight: '700', fontSize: 13 },
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20, backgroundColor: 'rgba(0, 0, 0, 0.4)' },
  dialog: { width: '100%', maxWidth: 420, gap: 12, padding: 22, borderRadius: 20, backgroundColor: c.card, boxShadow: '0 20px 50px rgba(0, 0, 0, 0.25)' },
  dialogTitle: { color: c.ink, fontSize: 18, fontWeight: '800' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 10, marginTop: 4 },
  cancel: { minHeight: 44, paddingHorizontal: 18, borderRadius: 999, borderWidth: 1, borderColor: c.purple, alignItems: 'center', justifyContent: 'center' },
  confirm: { minHeight: 44, flexDirection: 'row', gap: 8, paddingHorizontal: 18, borderRadius: 999, backgroundColor: c.danger, alignItems: 'center', justifyContent: 'center' },
  confirmText: { color: c.card, fontWeight: '800' },
  });
}
