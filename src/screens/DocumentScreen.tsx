import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { scoreQuiz } from '../lib/quiz';
import { supabase } from '../lib/supabase';
import { Doc } from '../lib/types';

// Summary and quiz for one READY document (FR-3.9).
export default function DocumentScreen({ doc, onBack }: { doc: Doc; onBack: () => void }) {
  const quiz = doc.quiz ?? [];
  const [answers, setAnswers] = useState<(number | null)[]>(() => quiz.map(() => null));
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const score = scoreQuiz(quiz, answers);
  const allAnswered = answers.every((a) => a !== null);

  async function submit() {
    setError(null);
    setSubmitted(true);
    const { error } = await supabase.from('quiz_attempts').insert({
      document_id: doc.id,
      answers,
      score,
      total: quiz.length,
    });
    if (error) setError(`Score shown, but it was not saved: ${error.message}`);
  }

  function retake() {
    setAnswers(quiz.map(() => null));
    setSubmitted(false);
    setError(null);
  }

  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <Pressable onPress={onBack}><Text style={styles.link}>‹ Back</Text></Pressable>
      <Text style={styles.title}>{doc.title}</Text>
      {doc.page_count != null && <Text style={styles.meta}>{doc.page_count} page(s)</Text>}

      <Text style={styles.heading}>Summary</Text>
      <Text>{doc.summary}</Text>

      <Text style={styles.heading}>Quiz</Text>
      {quiz.map((q, qi) => (
        <View key={qi} style={styles.question}>
          <Text style={styles.q}>{qi + 1}. {q.question}</Text>
          {q.options.map((opt, oi) => {
            const chosen = answers[qi] === oi;
            const isCorrect = q.correct_index === oi;
            return (
              <Pressable
                key={oi}
                disabled={submitted}
                onPress={() => setAnswers((cur) => cur.map((a, i) => (i === qi ? oi : a)))}
                style={[
                  styles.option,
                  chosen && styles.optionOn,
                  submitted && isCorrect && styles.correct,
                  submitted && chosen && !isCorrect && styles.wrong,
                ]}
              >
                <Text>{opt}</Text>
              </Pressable>
            );
          })}
        </View>
      ))}

      {submitted ? (
        <>
          <Text style={styles.score}>Score: {score} / {quiz.length}</Text>
          <Pressable style={styles.button} onPress={retake}><Text style={styles.buttonText}>Retake</Text></Pressable>
        </>
      ) : (
        <Pressable style={[styles.button, !allAnswered && styles.disabled]} onPress={submit} disabled={!allAnswered}>
          <Text style={styles.buttonText}>Submit answers</Text>
        </Pressable>
      )}
      {error && <Text style={styles.error}>{error}</Text>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 16, gap: 8 },
  title: { fontSize: 20, fontWeight: '700' },
  heading: { fontWeight: '700', fontSize: 16, marginTop: 12 },
  meta: { color: '#666' },
  link: { color: '#2563eb' },
  question: { gap: 6, marginTop: 8 },
  q: { fontWeight: '600' },
  option: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 10 },
  optionOn: { borderColor: '#2563eb', backgroundColor: '#eaf1ff' },
  correct: { borderColor: '#15803d', backgroundColor: '#e7f6ec' },
  wrong: { borderColor: '#b00020', backgroundColor: '#fdecee' },
  score: { fontSize: 18, fontWeight: '700', marginTop: 12 },
  button: { backgroundColor: '#2563eb', borderRadius: 8, padding: 12, alignItems: 'center', marginTop: 8 },
  disabled: { opacity: 0.5 },
  buttonText: { color: '#fff', fontWeight: '600' },
  error: { color: '#b00020' },
});
