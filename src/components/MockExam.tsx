import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ErrorNotice } from './Form';
import { accent, card, cardShadow, coral, ink, line, muted, tap } from '../lib/design';
import { supabase } from '../lib/supabase';

type Question = { position: number; kind: 'mcq' | 'true_false' | 'short'; prompt: string; choices: string[] };
type ReportItem = {
  position: number; prompt: string; given: string; correct: boolean; estimate: boolean; expected: string; explanation: string;
};
type Report = { score: number; total: number; report: { items: ReportItem[]; short_answers_are_estimates: boolean } };

export default function MockExam({ courseId, ready }: { courseId: string; ready: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [examId, setExamId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [result, setResult] = useState<Report | null>(null);

  const start = async () => {
    setBusy(true); setError(null); setResult(null);
    const { data, error: fnError } = await supabase.functions.invoke('generate-exam', { body: { course_id: courseId } });
    setBusy(false);
    if (fnError || !data?.exam_id) { setError(fnError?.message ?? 'Could not make a mock exam.'); return; }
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
    if (fnError || data?.score == null) { setError(fnError?.message ?? 'Could not grade the exam.'); return; }
    setResult(data as Report);
  };

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.section}>Mock exam</Text>
      <Text style={styles.meta}>A practice exam from this course's ready lectures. Answers stay hidden until you submit.</Text>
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

const styles = StyleSheet.create({
  card: { backgroundColor: card, borderRadius: 20, padding: 18, gap: 10, boxShadow: cardShadow },
  section: { fontSize: 17, fontWeight: '800', color: ink },
  meta: { color: muted },
  body: { color: ink, lineHeight: 22 },
  prompt: { fontWeight: '700', color: ink },
  q: { gap: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: line },
  btn: { ...tap, backgroundColor: accent, borderRadius: 12, alignItems: 'center', paddingHorizontal: 14 },
  btnText: { color: '#fff', fontWeight: '800' },
  choice: { ...tap, borderWidth: 1, borderColor: line, borderRadius: 12, paddingHorizontal: 12 },
  choiceOn: { borderColor: accent, backgroundColor: '#efeaff' },
  choiceText: { color: ink, fontWeight: '600' },
  choiceTextOn: { color: accent },
  input: { borderWidth: 1, borderColor: line, borderRadius: 12, padding: 10, minHeight: 72, color: ink, textAlignVertical: 'top' },
});
