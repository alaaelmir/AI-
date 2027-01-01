import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import { supabase } from '../lib/supabase';
import { Field } from './Form';
import { BUSY_MESSAGE } from '../lib/provider';

type Exchange = { question: string; answer: string; covered: boolean; pages: number[] };

const NOT_COVERED = 'This lecture does not cover that. Try asking about something in the summary.';
const FAILURES: Record<string, string> = {
  ProviderBusy: BUSY_MESSAGE,
  RateLimited: 'You used all 10 questions for today. Try again tomorrow.',
  NotReady: 'This lecture is still being prepared. Try again in a minute.',
};

// Questions about one lecture (#108). The conversation lives only as long as this screen.
export default function StudyBuddy({ documentId }: { documentId: string }) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [question, setQuestion] = useState('');
  const [chat, setChat] = useState<Exchange[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canAsk = !busy && question.trim() !== '';

  async function ask() {
    if (!canAsk) return;
    const asked = question.trim();
    setBusy(true);
    setError(null);
    const history = chat.filter((x) => x.covered).slice(-2).map((x) => ({ question: x.question, answer: x.answer }));
    const { data, error } = await supabase.functions.invoke('ask-lecture', {
      body: { document_id: documentId, question: asked, history },
    });
    if (error) {
      const code = await error.context?.json?.().then((b: { error?: string }) => b.error, () => undefined);
      // The question stays in the box so it can be sent again.
      setError(FAILURES[code ?? ''] ?? 'Could not answer. Try again in a minute.');
    } else {
      setChat((cur) => [...cur, { question: asked, ...data }]);
      setQuestion('');
    }
    setBusy(false);
  }

  return (
    <View style={styles.box}>
      <Text accessibilityRole="header" style={styles.heading}>Study Buddy</Text>
      <Text style={styles.meta}>Ask about this lecture. 10 questions a day. The chat is not saved.</Text>
      {chat.map((x, i) => (
        <View key={i} accessibilityLiveRegion="polite" style={styles.card}>
          <Text style={styles.question}>{x.question}</Text>
          <Text style={styles.answer}>{x.covered ? x.answer : NOT_COVERED}</Text>
          {x.covered && <Text style={styles.meta}>{x.pages.length === 1 ? 'Page' : 'Pages'} {x.pages.join(', ')}</Text>}
        </View>
      ))}
      <Field label="Your question" placeholder="What does this mean?" value={question} onChangeText={setQuestion}
        maxLength={500} returnKeyType="send" onSubmitEditing={ask} />
      {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      <Pressable accessibilityRole="button" style={[styles.button, !canAsk && styles.disabled]} onPress={ask} disabled={!canAsk}>
        {busy ? <ActivityIndicator color={colors.onAccent} /> : <Text style={styles.buttonText}>Ask</Text>}
      </Pressable>
    </View>
  );
}

function makeStyles(colors: Colors) {
  return StyleSheet.create({
  box: { gap: 10, marginTop: 12 },
  heading: { fontWeight: '800', fontSize: 18, color: colors.ink },
  card: { gap: 6, backgroundColor: colors.card, borderRadius: 18, padding: 14, boxShadow: colors.shadow },
  question: { fontWeight: '800', color: colors.ink },
  answer: { color: colors.ink },
  meta: { color: colors.muted, fontSize: 12 },
  error: { color: colors.danger },
  button: { backgroundColor: colors.coral, borderRadius: 999, padding: 14, alignItems: 'center' },
  disabled: { opacity: 0.5 },
  buttonText: { color: colors.onAccent, fontWeight: '700' },
});
}
