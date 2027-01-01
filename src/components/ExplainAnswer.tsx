import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { tap } from '../lib/design';
import { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import { supabase } from '../lib/supabase';
import Translated, { Language } from './Translated';
import { BUSY_MESSAGE } from '../lib/provider';

// Shown under a wrong quiz answer: asks why the correct one is correct (#126).
export default function ExplainAnswer({ documentId, questionIndex, language }: { documentId: string; questionIndex: number; language: Language }) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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

  if (text) return <Translated documentId={documentId} questionIndex={questionIndex} language={language} original={text} />;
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
  link: { color: colors.coral, fontWeight: '700' },
  error: { color: colors.danger },
});
}
