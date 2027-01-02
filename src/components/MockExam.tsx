import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ErrorNotice } from './Form';
import { hoverCard } from '../lib/hover-card';
import { tap } from '../lib/design';
import { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import { supabase } from '../lib/supabase';
import { BUSY_MESSAGE } from '../lib/provider';

type Question = { position: number; kind: 'mcq' | 'true_false' | 'short'; prompt: string; choices: string[] };
type ReportItem = {
  position: number; prompt: string; given: string; correct: boolean; estimate: boolean; expected: string; explanation: string;
};
type Report = { score: number; total: number; report: { items: ReportItem[]; short_answers_are_estimates: boolean } };

const FAILURES: Record<string, string> = {
  ProviderBusy: BUSY_MESSAGE,
  RateLimited: 'You used all 5 mock exams for the last 24 hours. Try again later.',
  NotReady: 'Add a lecture first, and wait until it is ready.',
  // The deployed function before it accepted "all courses".
  'course_id required': 'An exam from all courses is not available yet. Pick one course.',
};

// courseId null means every course. onOpenChange tells the page while an exam is on screen.
export default function MockExam({ courseId, ready, onOpenChange }: {
  courseId: string | null;
  ready: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [examId, setExamId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [result, setResult] = useState<Report | null>(null);

  useEffect(() => { onOpenChange?.(!!examId); }, [examId]);
  useEffect(() => { setError(null); }, [courseId]);

  const start = async () => {
    setBusy(true); setError(null); setResult(null);
    const { data, error: fnError } = await supabase.functions.invoke('generate-exam', { body: courseId ? { course_id: courseId } : {} });
    setBusy(false);
    if (fnError || !data?.exam_id) {
      const code = await fnError?.context?.json?.().then((b: { error?: string }) => b.error, () => undefined);
      setError(FAILURES[code ?? ''] ?? 'Could not make a mock exam. Try again in a minute.');
      return;
    }
    setExamId(data.exam_id);
    setQuestions(data.questions ?? []);
    setAnswers({});
  };

  const submit = async () => {
    if (!examId) return;
    setBusy(true); setError(null);
    const { data, error: fnError } = await supabase.functions.invoke('submit-exam', {
      body: { exam_id: examId, answers: questions.map((q) => ({ position: q.position, answer: answers[q.position] ?? '' })) },
    });
    setBusy(false);
    if (fnError || data?.score == null) { setError(await fnError?.context?.json?.().then((b: { error?: string }) => b.error, () => undefined) === 'ProviderBusy' ? BUSY_MESSAGE : 'Could not grade the exam.'); return; }
    setResult(data as Report);
  };

  return (
    <View {...hoverCard} style={styles.card}>
      <Text accessibilityRole="header" style={styles.section}>Mock exam</Text>
      <Text style={styles.meta}>A practice exam from {courseId ? 'this course\'s' : 'all your'} ready lectures. Answers stay hidden until you submit.</Text>
      {!ready && <Text style={styles.meta}>Upload and process a lecture first.</Text>}
      {error && <ErrorNotice message={error} />}
      {ready && !examId && (
        <Pressable accessibilityRole="button" disabled={busy} onPress={start} style={styles.btn}>
          <Text style={styles.btnText}>{busy ? 'Making exam…' : 'Start mock exam'}</Text>
        </Pressable>
      )}
      {examId && !result && questions.map((q) => (
        <View key={q.position} style={styles.q}>
          <Text style={styles.prompt}>{q.position}. {q.prompt}</Text>
          {q.kind === 'short' ? (
            <TextInput
              accessibilityLabel={`Answer for question ${q.position}`}
              value={answers[q.position] ?? ''}
              onChangeText={(text) => setAnswers((cur) => ({ ...cur, [q.position]: text }))}
              style={styles.input}
              multiline
            />
          ) : q.choices.map((choice) => {
            const on = answers[q.position] === choice;
            return (
              <Pressable key={choice} accessibilityRole="button" accessibilityState={{ selected: on }}
                onPress={() => setAnswers((cur) => ({ ...cur, [q.position]: choice }))}
                style={[styles.choice, on && styles.choiceOn]}>
                <Text style={[styles.choiceText, on && styles.choiceTextOn]}>{choice}</Text>
              </Pressable>
            );
          })}
        </View>
      ))}
      {examId && !result && (
        <Pressable accessibilityRole="button" disabled={busy} onPress={submit} style={styles.btn}>
          <Text style={styles.btnText}>{busy ? 'Grading…' : 'Submit exam'}</Text>
        </Pressable>
      )}
      {result && (
        <View style={styles.q}>
          <Text style={styles.prompt}>Score: {result.score} of {result.total}</Text>
          {result.report.short_answers_are_estimates && (
            <Text style={styles.meta}>Short-answer marks are AI estimates.</Text>
          )}
          {result.report.items.map((item) => (
            <View key={item.position} style={styles.q}>
              <Text style={styles.prompt}>{item.position}. {item.correct ? 'Correct' : 'Incorrect'}{item.estimate ? ' (AI estimate)' : ''}</Text>
              <Text style={styles.meta}>Your answer: {item.given || '—'}</Text>
              <Text style={styles.meta}>Expected: {item.expected}</Text>
              <Text style={styles.body}>{item.explanation}</Text>
            </View>
          ))}
          <Pressable accessibilityRole="button" onPress={() => { setExamId(null); setQuestions([]); setResult(null); }} style={styles.btn}>
            <Text style={styles.btnText}>New mock exam</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

function makeStyles(colors: Colors) {
  return StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 20, borderWidth: 1, borderColor: colors.blueLine, padding: 18, gap: 10, boxShadow: colors.shadow },
  section: { fontSize: 17, fontWeight: '800', color: colors.ink },
  meta: { color: colors.muted },
  body: { color: colors.ink, lineHeight: 22 },
  prompt: { fontWeight: '700', color: colors.ink },
  q: { gap: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.line },
  btn: { ...tap, backgroundColor: colors.purple, borderRadius: 12, alignItems: 'center', paddingHorizontal: 14 },
  btnText: { color: colors.onPurple, fontWeight: '800' },
  choice: { ...tap, borderWidth: 1, borderColor: colors.line, borderRadius: 12, paddingHorizontal: 12 },
  choiceOn: { borderColor: colors.accent, backgroundColor: colors.wash },
  choiceText: { color: colors.ink, fontWeight: '600' },
  choiceTextOn: { color: colors.accent },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 10, minHeight: 72, color: colors.ink, textAlignVertical: 'top' },
});
}
