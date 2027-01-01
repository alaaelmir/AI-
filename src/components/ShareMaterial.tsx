import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Field } from './Form';
import { tap } from '../lib/design';
import { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import { supabase } from '../lib/supabase';

type Share = { id: string; email: string; name: string };

export default function ShareMaterial({ documentId }: { documentId: string }) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [email, setEmail] = useState('');
  const [shares, setShares] = useState<Share[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error: failed } = await supabase.rpc('list_document_shares', { p_document_id: documentId });
    if (failed) { setError('Shares could not be loaded.'); return; }
    setShares((data ?? []) as Share[]);
  }, [documentId]);

  useEffect(() => { void load(); }, [load]);

  async function share() {
    setBusy(true);
    setError(null);
    const { error: failed } = await supabase.rpc('share_material', { p_document_id: documentId, p_email: email });
    setBusy(false);
    if (failed) { setError(failed.message); return; }
    setEmail('');
    await load();
  }

  async function revoke(id: string) {
    setError(null);
    const { error: failed } = await supabase.rpc('revoke_material', { p_share_id: id });
    if (failed) { setError('The share could not be revoked.'); return; }
    await load();
  }

  return (
    <View style={styles.box}>
      <Text accessibilityRole="header" style={styles.heading}>Share with a classmate</Text>
      <Text style={styles.meta}>They see the summary, quiz and flashcards. The original PDF stays private. You can revoke this later.</Text>
      <Field label="Classmate email" placeholder="friend@university.edu" autoCapitalize="none"
        keyboardType="email-address" value={email} onChangeText={setEmail} />
      <Pressable accessibilityRole="button" style={[styles.button, (busy || !email.trim()) && styles.disabled]}
        disabled={busy || !email.trim()} onPress={() => void share()}>
        <Text style={styles.buttonText}>{busy ? 'Sharing…' : 'Share'}</Text>
      </Pressable>
      {shares.length === 0 && <Text style={styles.meta}>Not shared with anyone.</Text>}
      {shares.map((s) => (
        <View key={s.id} style={styles.row}>
          <Text style={styles.name}>{s.name.trim() || s.email}</Text>
          <Pressable accessibilityRole="button" style={tap} onPress={() => void revoke(s.id)}>
            <Text style={styles.link}>Revoke</Text>
          </Pressable>
        </View>
      ))}
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

function makeStyles(colors: Colors) {
  return StyleSheet.create({
  box: { gap: 8, marginTop: 8 },
  heading: { fontWeight: '800', fontSize: 18, color: colors.ink, marginTop: 12 },
  meta: { color: colors.muted },
  button: { backgroundColor: colors.coral, borderRadius: 999, padding: 14, alignItems: 'center' },
  disabled: { opacity: 0.5 },
  buttonText: { color: colors.onAccent, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  name: { color: colors.ink, fontWeight: '700', flex: 1 },
  link: { color: colors.coral, fontWeight: '700' },
  error: { color: colors.danger },
});
}
