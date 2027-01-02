import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { CARD_PAD } from '../lib/layout';
import { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import { supabase } from '../lib/supabase';

type Share = { id: string; email: string; name: string; created_at: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// The messages share_material() raises on purpose; anything else gets a plain one.
const KNOWN = ['No account uses that email', 'You cannot share with yourself', 'Lecture not found'];

export default function ShareMaterial({ documentId }: { documentId: string }) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [email, setEmail] = useState('');
  const [shares, setShares] = useState<Share[] | null>(null); // null while loading
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null); // asked to confirm
  const [focused, setFocused] = useState(false);

  const load = useCallback(async () => {
    const { data, error: failed } = await supabase.rpc('list_document_shares', { p_document_id: documentId });
    if (failed) { setError('The list of people could not be loaded.'); return; }
    setShares((data ?? []) as Share[]);
  }, [documentId]);

  useEffect(() => { void load(); }, [load]);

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
    const { error: failed } = await supabase.rpc('revoke_material', { p_share_id: person.id });
    setRevoking(null);
    if (failed) return setError('Access could not be removed. Try again.');
    setDone(`${person.email} no longer has access.`);
    await load();
  }

  return (
    <View style={styles.box}>
      <View>
        <Text accessibilityRole="header" style={styles.heading}>Share your lecture</Text>
        <Text style={styles.meta}>Give a classmate your study materials. They sign in with their own account and read them in Companion. Your original file stays private.</Text>
      </View>

      <View style={styles.gap}>
          <View style={styles.card}>
            <Text accessibilityRole="header" style={styles.title}>Invite a classmate</Text>
            <Text style={styles.meta}>Use the email of their Companion account.</Text>
            <View style={styles.form}>
              <TextInput accessibilityLabel="Classmate email" placeholder="friend@university.edu" placeholderTextColor={colors.muted}
                autoCapitalize="none" autoCorrect={false} keyboardType="email-address" maxLength={254} value={email}
                onChangeText={(text) => { setEmail(text); setError(null); }} onSubmitEditing={share}
                onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
                style={[styles.input, focused && styles.inputFocused]} {...({ dataSet: { ringless: 'true' } } as object)} />
              <Pressable accessibilityRole="button" accessibilityState={{ busy, disabled: !canShare }} aria-busy={busy} disabled={!canShare}
                style={[styles.primary, !canShare && styles.disabled]} onPress={share}>
                {busy ? <ActivityIndicator color={colors.onPurple} /> : <Text style={styles.primaryText}>Share lecture</Text>}
              </Pressable>
            </View>
            {error && <Text accessibilityRole="alert" style={[styles.notice, styles.bad]}>{error}</Text>}
            {done && <Text accessibilityLiveRegion="polite" style={[styles.notice, styles.good]}>✓ {done}</Text>}
          </View>

          <View style={styles.card}>
            <Text accessibilityRole="header" style={styles.title}>People with access{shares?.length ? ` (${shares.length})` : ''}</Text>
            {shares === null && !error && <ActivityIndicator color={colors.ink} />}
            {shares?.length === 0 && (
              <View style={styles.empty}>
                <Text style={styles.strong}>Only you, for now</Text>
                <Text style={styles.meta}>People you share with appear here.</Text>
              </View>
            )}
            {shares?.map((s) => (
              <View key={s.id} style={styles.person}>
                <View style={styles.avatar}><Text style={styles.primaryText}>{(s.name.trim() || s.email)[0].toUpperCase()}</Text></View>
                <View style={styles.who}>
                  <Text style={styles.strong}>{s.name.trim() || s.email}</Text>
                  {s.name.trim() !== '' && <Text style={styles.meta}>{s.email}</Text>}
                  <Text style={styles.meta}>Has access since {new Date(s.created_at).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}</Text>
                </View>
                {revoking === s.id ? (
                  <View style={styles.confirm}>
                    <Pressable accessibilityRole="button" style={[styles.secondary, styles.danger]} onPress={() => void revoke(s)}>
                      <Text style={styles.dangerText}>Yes, remove</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" style={styles.secondary} onPress={() => setRevoking(null)}>
                      <Text style={styles.strong}>Keep</Text>
                    </Pressable>
                  </View>
                ) : (
                  <Pressable accessibilityRole="button" accessibilityLabel={`Remove access for ${s.email}`} style={styles.secondary}
                    onPress={() => setRevoking(s.id)}>
                    <Text style={styles.strong}>Remove access</Text>
                  </Pressable>
                )}
              </View>
            ))}
          </View>
      </View>
    </View>
  );
}

function makeStyles(c: Colors) {
  return StyleSheet.create({
  box: { gap: 12 },
  gap: { gap: 12 },
  heading: { fontWeight: '800', fontSize: 20, color: c.ink },
  title: { fontWeight: '800', fontSize: 16, color: c.ink },
  meta: { color: c.muted, lineHeight: 20 },
  strong: { color: c.ink, fontWeight: '700' },
  card: { backgroundColor: c.card, borderRadius: 18, borderWidth: 1, borderColor: c.line, padding: CARD_PAD, gap: 10, boxShadow: c.shadow },
  form: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: { flexGrow: 1, flexBasis: 240, minWidth: 0, minHeight: 48, paddingHorizontal: 14, borderRadius: 16, borderWidth: 2, borderColor: c.purple, backgroundColor: c.cream, color: c.ink },
  inputFocused: { borderColor: c.accent, boxShadow: '0 0 0 3px rgba(185, 154, 232, 0.4)' },
  primary: { flexGrow: 1, maxWidth: '100%', minHeight: 48, minWidth: 150, paddingHorizontal: 20, borderRadius: 16, backgroundColor: c.purple, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: c.onPurple, fontWeight: '700' },
  disabled: { opacity: 0.5 },
  notice: { borderRadius: 12, overflow: 'hidden', paddingHorizontal: 12, paddingVertical: 8, color: c.ink },
  good: { backgroundColor: c.chips[2].bg },
  bad: { backgroundColor: c.warm, color: c.danger },
  empty: { alignItems: 'center', gap: 4, paddingVertical: 18, borderRadius: 14, backgroundColor: c.cream },
  person: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, padding: 10, borderRadius: 14, backgroundColor: c.cream },
  avatar: { width: 38, height: 38, borderRadius: 999, backgroundColor: c.purple, alignItems: 'center', justifyContent: 'center' },
  who: { flexGrow: 1, flexShrink: 1, flexBasis: 160 },
  confirm: { flexDirection: 'row', gap: 8 },
  secondary: { minHeight: 44, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor: c.purple, justifyContent: 'center' },
  danger: { borderColor: c.danger, backgroundColor: c.warm },
  dangerText: { color: c.danger, fontWeight: '700' },
  });
}
