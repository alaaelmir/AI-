import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { tap } from '../lib/design';
import { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import { supabase } from '../lib/supabase';
import { BUSY_MESSAGE } from '../lib/provider';

// Shown under a wrong quiz answer: asks why the correct one is correct (#126).
// It is never translated, so it stays in the language of the quiz.
export default function ExplainAnswer({ documentId, questionIndex }: { documentId: string; questionIndex: number }) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(true);

  async function explain() {
    setBusy(true);
    setError(null);
    const { data, error } = await supabase.functions.invoke('explain-answer', {
      body: { document_id: documentId, question_index: questionIndex },
    });
    if (error) {
      const code = await error.context?.json?.().then((b: { error?: string }) => b.error, () => undefined);
      setError(code === 'RateLimited'
        ? 'You reached the daily limit for lecture processing. Try again tomorrow.'
        : code === 'ProviderBusy' ? BUSY_MESSAGE : 'Could not explain this answer. Try again.');
    } else setText(data.explanation);
    setBusy(false);
  }

  if (text) return (
    <View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} aria-expanded={open} style={tap} onPress={() => setOpen((v) => !v)}>
        <Text style={styles.link}>{open ? '▾ Hide explanation' : '▸ Show explanation'}</Text>
      </Pressable>
      {open && <Text accessibilityLiveRegion="polite" style={styles.text}>{text}</Text>}
    </View>
  );
  return (
    <View>
      {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      <Pressable accessibilityRole="button" style={tap} onPress={explain} disabled={busy}>
        {busy ? <ActivityIndicator /> : <Text style={styles.link}>Why is that the answer?</Text>}
      </Pressable>
    </View>
  );
}

function makeStyles(colors: Colors) {
  return StyleSheet.create({
  text: { color: colors.ink, fontSize: 15, lineHeight: 24 },
  link: { color: colors.coral, fontWeight: '700' },
  error: { color: colors.danger },
});
}
