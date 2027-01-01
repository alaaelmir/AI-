import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { card, cardShadow, coral, ink, muted } from '../lib/design';
import { supabase } from '../lib/supabase';
import { Field } from './Form';

const FAILURES: Record<string, string> = {
  RateLimited: 'You used all 10 questions for today. Try again tomorrow.',
  NothingToStudy: 'Add a deadline, a study session or a quiz result first.',
};

// "What should I study?" across courses (#114). Read-only: it answers and changes nothing.
export default function Copilot() {
  const [question, setQuestion] = useState('');
  const [reply, setReply] = useState<{ question: string; answer: string; refs: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canAsk = !busy && question.trim() !== '';

  async function ask() {
    if (!canAsk) return;
    const asked = question.trim();
    setBusy(true);
    setError(null);
    const { data, error } = await supabase.functions.invoke('ask-copilot', {
      body: { question: asked, tz_offset_minutes: new Date().getTimezoneOffset() },
    });
    if (error) {
      const code = await error.context?.json?.().then((b: { error?: string }) => b.error, () => undefined);
      // The question stays in the box so it can be sent again.
      setError(FAILURES[code ?? ''] ?? 'Could not answer. Try again in a minute.');
    } else {
      setReply({ question: asked, ...data });
      setQuestion('');
    }
    setBusy(false);
  }

  return (
    <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.heading}>Ask your copilot</Text>
      <Text style={styles.meta}>Answers from your deadlines, plan and quiz results. It changes nothing. 10 questions a day.</Text>
      {reply && (
        <View accessibilityLiveRegion="polite" style={styles.reply}>
          <Text style={styles.question}>{reply.question}</Text>
          <Text style={styles.answer}>{reply.answer}</Text>
          {reply.refs.length > 0 && <Text style={styles.meta}>Based on: {reply.refs.join(', ')}</Text>}
        </View>
      )}
      <Field label="Your question" placeholder="What should I study tonight?" value={question} onChangeText={setQuestion}
        maxLength={500} returnKeyType="send" onSubmitEditing={ask} />
      {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      <Pressable accessibilityRole="button" accessibilityLabel="Ask your copilot" style={[styles.button, !canAsk && styles.disabled]}
        onPress={ask} disabled={!canAsk}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Ask</Text>}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { backgroundColor: card, borderRadius: 22, padding: 18, gap: 10, boxShadow: cardShadow },
  heading: { fontSize: 17, fontWeight: '800', color: ink },
  reply: { gap: 6 },
  question: { fontWeight: '800', color: ink },
  answer: { color: ink },
  meta: { color: muted, fontSize: 12 },
  error: { color: '#b00020' },
  button: { backgroundColor: coral, borderRadius: 999, padding: 14, alignItems: 'center' },
  disabled: { opacity: 0.5 },
  buttonText: { color: '#fff', fontWeight: '700' },
});
