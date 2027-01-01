import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import ExplainAnswer from '../components/ExplainAnswer';
import Flashcards from '../components/Flashcards';
import ShareMaterial from '../components/ShareMaterial';
import StudyBuddy from '../components/StudyBuddy';
import Translated, { Language, LANGUAGE_OPTIONS } from '../components/Translated';
import { tap } from '../lib/design';
import { useTheme } from '../lib/ThemeProvider';
import type { Colors } from '../lib/theme';
import { downloadTextFile, summaryExport, type SummaryKind } from '../lib/export-summary';
import { offlineCache } from '../lib/offline';
import { scoreQuiz } from '../lib/quiz';
import { supabase } from '../lib/supabase';
import { Doc } from '../lib/types';

// Summary and quiz for one READY document (FR-3.9).
export default function DocumentScreen({ doc, onBack }: { doc: Doc; onBack: () => void }) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  const quiz = doc.quiz ?? [];
  const [answers, setAnswers] = useState<(number | null)[]>(() => quiz.map(() => null));
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choosingFormat, setChoosingFormat] = useState(false);
  const [language, setLanguage] = useState<Language>('original');

  // The choice is kept on the account, so it follows the student to other lectures and devices.
  useEffect(() => {
    void supabase.auth.getUser().then(({ data }) => {
      const saved = data.user?.user_metadata?.language;
      if (LANGUAGE_OPTIONS.some((o) => o.id === saved)) setLanguage(saved);
    });
  }, []);

  async function chooseLanguage(next: Language) {
    setLanguage(next);
    setError(null);
    const { error } = await supabase.auth.updateUser({ data: { language: next } });
    if (error) setError('Your language choice was not saved.');
  }

  // Opening a lecture keeps a copy for reading offline (#121). Failing to is not an error.
  useEffect(() => {
    offlineCache.save({ id: doc.id, title: doc.title, page_count: doc.page_count, summary: doc.summary ?? '' })
      .catch(() => {});
  }, [doc.id, doc.title, doc.page_count, doc.summary]);

  // Lectures processed before page text was stored get it filled in quietly (ADR 0009).
  // Nothing on this screen depends on it, so a failure is retried on the next visit.
  useEffect(() => {
    void (async () => {
      const { count, error } = await supabase
        .from('document_pages')
        .select('page_number', { count: 'exact', head: true })
        .eq('document_id', doc.id);
      if (!error && count === 0) {
        await supabase.functions.invoke('process-document', { body: { document_id: doc.id } });
      }
    })();
  }, [doc.id]);

  // The stored score comes from the database (#105); the local one covers the wait and a failed save.
  const [savedScore, setSavedScore] = useState<number | null>(null);
  const score = savedScore ?? scoreQuiz(quiz, answers);
  const allAnswered = answers.every((a) => a !== null);

  async function submit() {
    setError(null);
    setSubmitted(true);
    const { data, error } = await supabase
      .from('quiz_attempts')
      .insert({ document_id: doc.id, answers })
      .select('score')
      .single();
    if (error) setError(`Score shown, but it was not saved: ${error.message}`);
    else setSavedScore(data.score);
  }

  function retake() {
    setAnswers(quiz.map(() => null));
    setSubmitted(false);
    setSavedScore(null);
    setError(null);
  }

  function saveSummary(kind: SummaryKind) {
    if (!doc.summary?.trim()) {
      setError('This lecture has no summary to export.');
      return;
    }
    const file = summaryExport(doc.title, doc.summary, kind);
    setChoosingFormat(false);
    if (!downloadTextFile(file.name, file.body, file.mime)) {
      setError('Open the app in a browser to download the summary.');
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <Pressable accessibilityRole="button" style={tap} onPress={onBack}><Text style={styles.link}>‹ Back</Text></Pressable>
      <Text accessibilityRole="header" style={styles.title}>{doc.title}</Text>
      {doc.page_count != null && <Text style={styles.meta}>{doc.page_count} page(s)</Text>}
      {doc.sampled && (
        <Text style={styles.meta}>Long recording: the summary and quiz use parts taken from across it, not every word.</Text>
      )}

      <Text accessibilityRole="header" style={styles.heading}>Summary</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="Summary language" style={styles.exports}>
        {LANGUAGE_OPTIONS.map((o) => (
          <Pressable key={o.id} accessibilityRole="radio" accessibilityState={{ checked: language === o.id }}
            style={[styles.choice, language === o.id && styles.optionOn]} onPress={() => chooseLanguage(o.id)}>
            <Text style={styles.choiceText}>{language === o.id ? '● ' : ''}{o.label}</Text>
          </Pressable>
        ))}
      </View>
      <Translated documentId={doc.id} language={language} original={doc.summary} />
      <Pressable accessibilityRole="button" style={styles.button} onPress={() => { setError(null); setChoosingFormat((open) => !open); }}>
        <Text style={styles.buttonText}>Save</Text>
      </Pressable>
      {choosingFormat && (
        <View style={styles.exports}>
          <Text style={styles.meta}>Choose a file type</Text>
          <Pressable accessibilityRole="button" style={styles.choice} onPress={() => saveSummary('md')}>
            <Text style={styles.choiceText}>.md</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.choice} onPress={() => saveSummary('txt')}>
            <Text style={styles.choiceText}>.txt</Text>
          </Pressable>
        </View>
      )}

      <StudyBuddy documentId={doc.id} />

      <Flashcards documentId={doc.id} />

      <Text accessibilityRole="header" style={styles.heading}>Quiz</Text>
      {quiz.map((q, qi) => (
        <View key={qi} accessibilityRole="radiogroup" style={styles.question}>
          <Text style={styles.q}>{qi + 1}. {q.question}</Text>
          {q.options.map((opt, oi) => {
            const chosen = answers[qi] === oi;
            const isCorrect = q.correct_index === oi;
            // Text marker so right/wrong/chosen never rely on colour alone.
            const mark = submitted
              ? (isCorrect ? (chosen ? '✓ Your answer, correct' : '✓ Correct answer') : chosen ? '✗ Your answer, wrong' : null)
              : (chosen ? '● Selected' : null);
            return (
              <Pressable
                key={oi}
                accessibilityRole="radio"
                accessibilityState={{ checked: chosen, disabled: submitted }}
                disabled={submitted}
                onPress={() => setAnswers((cur) => cur.map((a, i) => (i === qi ? oi : a)))}
                style={[
                  styles.option,
                  chosen && styles.optionOn,
                  submitted && isCorrect && styles.correct,
                  submitted && chosen && !isCorrect && styles.wrong,
                ]}
              >
                <Text style={styles.optionText}>{opt}</Text>
                {mark && <Text style={styles.mark}>{mark}</Text>}
              </Pressable>
            );
          })}
          {submitted && answers[qi] !== q.correct_index && <ExplainAnswer documentId={doc.id} questionIndex={qi} language={language} />}
        </View>
      ))}

      {submitted ? (
        <>
          <Text style={styles.score}>Score: {score} / {quiz.length}</Text>
          <Pressable accessibilityRole="button" style={styles.button} onPress={retake}><Text style={styles.buttonText}>Retake</Text></Pressable>
        </>
      ) : (
        <Pressable accessibilityRole="button" style={[styles.button, !allAnswered && styles.disabled]} onPress={submit} disabled={!allAnswered}>
          <Text style={styles.buttonText}>Submit answers</Text>
        </Pressable>
      )}
      <ShareMaterial documentId={doc.id} />
      {error && <Text style={styles.error}>{error}</Text>}
    </ScrollView>
  );
}

function makeStyles(c: Colors) {
  return StyleSheet.create({
  pad: { gap: 10, paddingBottom: 24 },
  title: { fontSize: 24, fontWeight: '800', color: c.ink },
  heading: { fontWeight: '800', fontSize: 18, color: c.ink, marginTop: 12 },
  meta: { color: c.muted },
  link: { color: c.coral, fontWeight: '700' },
  question: { gap: 8, marginTop: 8, backgroundColor: c.card, borderRadius: 18, padding: 14, boxShadow: c.shadow },
  q: { fontWeight: '800', color: c.ink },
  option: { backgroundColor: c.cream, borderRadius: 14, padding: 12, minHeight: 44, justifyContent: 'center' },
  optionText: { color: c.ink },
  optionOn: { backgroundColor: c.chips[1].bg },
  correct: { backgroundColor: c.chips[2].bg },
  wrong: { backgroundColor: c.chips[0].bg },
  score: { fontSize: 18, fontWeight: '800', marginTop: 12, color: c.green },
  mark: { color: c.ink, fontWeight: '700', fontSize: 12, marginTop: 4 },
  exports: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  choice: { backgroundColor: c.cream, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 10 },
  choiceText: { color: c.ink, fontWeight: '700' },
  button: { backgroundColor: c.coral, borderRadius: 999, padding: 14, alignItems: 'center', marginTop: 8 },
  disabled: { opacity: 0.5 },
  buttonText: { color: c.onAccent, fontWeight: '700' },
  error: { color: c.danger },
  });
}
