import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import { supabase } from '../lib/supabase';
import { Field } from './Form';
import Robot from './Robot';
import { BUSY_MESSAGE } from '../lib/provider';

const FAILURES: Record<string, string> = {
  ProviderBusy: BUSY_MESSAGE,
  RateLimited: 'You used all 10 questions for today. Try again tomorrow.',
  NothingToStudy: 'Add a deadline, a study session or a quiz result first.',
};

// "What should I study?" across courses (#114). Read-only: it answers and changes nothing.
export default function Copilot() {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [question, setQuestion] = useState('');
  const [reply, setReply] = useState<{ question: string; answer: string; refs: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canAsk = !busy && question.trim() !== '';
  // Shrinks the hint to stay on one line. It is about 29 ems wide; web has no adjustsFontSizeToFit.
  const [hintWidth, setHintWidth] = useState(0);
  const hintSize = hintWidth ? Math.min(13, hintWidth / 29.5) : 11;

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
      <Robot thinking={busy} />
      {/* The View carries the extra width: a one-line Text cannot be wider than its parent. */}
      <View style={styles.hintRow}>
        <Text style={[styles.hint, { fontSize: hintSize }]} numberOfLines={1} adjustsFontSizeToFit
          onLayout={(e) => setHintWidth(e.nativeEvent.layout.width)}>
          Ask about your deadlines, plan or quiz results. 10 questions a day.
        </Text>
      </View>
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
        {busy ? <ActivityIndicator color={colors.onAccent} /> : <Text style={styles.buttonText}>Ask</Text>}
      </Pressable>
    </View>
  );
}

function makeStyles(colors: Colors) {
  return StyleSheet.create({
  panel: { backgroundColor: colors.tint.blue, borderRadius: 22, padding: 18, gap: 10, boxShadow: colors.shadow },
  heading: { fontSize: 17, fontWeight: '800', color: colors.ink },
  reply: { gap: 6 },
  question: { fontWeight: '800', color: colors.ink },
  answer: { color: colors.ink },
  meta: { color: colors.muted, fontSize: 12 },
  // Wider than the other rows so the sentence can be larger.
  hintRow: { marginHorizontal: -10 },
  hint: { color: colors.ink, textAlign: 'center' },
  error: { color: colors.danger },
  button: { backgroundColor: colors.coral, borderRadius: 999, padding: 14, alignItems: 'center' },
  disabled: { opacity: 0.5 },
  buttonText: { color: colors.onAccent, fontWeight: '700' },
});
}
