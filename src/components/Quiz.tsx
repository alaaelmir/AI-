import { useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { CARD_PAD } from '../lib/layout';
import { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import { scoreQuiz } from '../lib/quiz';
import { supabase } from '../lib/supabase';
import { Doc } from '../lib/types';
import QuizResults from './QuizResults';

type Props = {
  documentId: string;
  title: string;
  quiz: NonNullable<Doc['quiz']>;
  onTop: () => void; // scrolls the lecture page back up
  onBack: () => void; // returns to the lecture summary
};

// The quiz of one lecture (FR-3.9): one question at a time, then the results.
export default function Quiz({ documentId, title, quiz, onTop, onBack }: Props) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  const wide = useWindowDimensions().width >= 900;
  const [answers, setAnswers] = useState<(number | null)[]>(() => quiz.map(() => null));
  const [index, setIndex] = useState(0); // position in the round
  const all = quiz.map((_, i) => i);
  // The questions being answered: the whole quiz, or only the missed ones when practising.
  const [round, setRound] = useState<number[]>(all);
  const [practice, setPractice] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  // The stored score comes from the database (#105); the local one covers the wait and a failed save.
  const [savedScore, setSavedScore] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const total = round.length;
  const answered = round.filter((i) => answers[i] !== null).length;
  const allAnswered = answered === total;
  const inRound = scoreQuiz(round.map((i) => quiz[i]), round.map((i) => answers[i]));
  const score = practice ? inRound : savedScore ?? inRound;
  const current = round[index];
  const q = quiz[current];

  function go(next: number) {
    setConfirming(false);
    setIndex(Math.min(Math.max(next, 0), total - 1));
  }

  async function submit() {
    setError(null);
    setConfirming(false);
    setSubmitted(true);
    onTop();
    // A practice round covers part of the quiz, so it is not stored as an attempt.
    if (practice) return;
    const { data, error } = await supabase
      .from('quiz_attempts')
      .insert({ document_id: documentId, answers })
      .select('score')
      .single();
    if (error) setError(`Score shown, but it was not saved: ${error.message}`);
    else setSavedScore(data.score);
  }

  function start(questions: number[], isPractice: boolean) {
    setAnswers(quiz.map(() => null));
    setRound(questions);
    setPractice(isPractice);
    setIndex(0);
    onTop();
    setSubmitted(false);
    setSavedScore(null);
    setError(null);
  }

  if (!q) return <Text style={styles.meta}>This lecture has no quiz.</Text>;

  const heading = (
    <View>
      <Text accessibilityRole="header" style={styles.heading}>{submitted ? 'Quiz results' : practice ? 'Practice: missed questions' : 'Quiz'}</Text>
      <Text style={styles.meta} numberOfLines={1}>{title}</Text>
    </View>
  );

  if (submitted) {
    return (
      <View style={styles.box}>
        {heading}
        <QuizResults documentId={documentId} quiz={quiz} answers={answers} round={round} score={score} practice={practice}
          error={error} onRetake={() => start(all, false)} onPractice={(missed) => start(missed, true)} onBack={onBack} />
      </View>
    );
  }

  return (
    <View style={styles.box}>
      {heading}
      <View style={styles.progress}>
        <View style={styles.between}>
          <Text style={styles.count}>Question {index + 1} of {total}</Text>
          <Text style={styles.meta}>{answered} of {total} answered</Text>
        </View>
        <View accessibilityRole="progressbar" accessibilityLabel="Questions answered" style={styles.track}
          aria-valuemin={0} aria-valuemax={total} aria-valuenow={answered}>
          <View style={[styles.fill, { width: `${(answered / total) * 100}%` }]} />
        </View>
      </View>

      <View style={styles.dots}>
        {round.map((n, i) => (
          <Pressable key={n} accessibilityRole="button"
            accessibilityLabel={`Question ${i + 1}, ${answers[n] === null ? 'not answered' : 'answered'}`}
            aria-current={i === index ? 'step' : undefined}
            style={(s) => [styles.dot, answers[n] !== null && styles.dotDone, i === index && styles.dotOn, hover(s, styles)]}
            onPress={() => go(i)}>
            <Text style={i === index ? styles.primaryText : styles.dotText}>{i + 1}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>QUESTION {index + 1}</Text>
        <Text style={styles.question}>{q.question}</Text>
        <View accessibilityRole="radiogroup" accessibilityLabel={q.question} style={styles.options}>
          {q.options.map((option, oi) => {
            const chosen = answers[current] === oi;
            return (
              <Pressable key={`${index}-${oi}`} accessibilityRole="radio" accessibilityState={{ checked: chosen }}
                accessibilityLabel={option} aria-checked={chosen}
                onPress={() => setAnswers((cur) => cur.map((a, i) => (i === current ? oi : a)))}
                style={(s) => [styles.option, wide && styles.half, hover(s, styles), chosen && styles.optionOn]}>
                <View style={[styles.letter, chosen && styles.letterOn]}>
                  {/* A check mark as well as colour, so the choice never rests on colour alone. */}
                  <Text style={chosen ? styles.primaryText : styles.dotText}>{chosen ? '✓' : String.fromCharCode(65 + oi)}</Text>
                </View>
                <Text style={[styles.optionText, styles.grow]}>{option}</Text>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.nav}>
          <Pressable accessibilityRole="button" accessibilityLabel="Previous question" disabled={index === 0}
            style={(s) => [styles.secondary, index === 0 && styles.disabled, hover(s, styles)]} onPress={() => go(index - 1)}>
            <Text style={styles.dotText}>‹ Previous</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Next question" disabled={index === total - 1}
            style={(s) => [styles.secondary, index === total - 1 && styles.disabled, hover(s, styles)]} onPress={() => go(index + 1)}>
            <Text style={styles.dotText}>Next ›</Text>
          </Pressable>
        </View>
      </View>

      {confirming ? (
        <View accessibilityLiveRegion="polite" style={[styles.card, styles.summary]}>
          <Text style={styles.question}>Submit your answers?</Text>
          <Text style={styles.meta}>You cannot change them after submitting.</Text>
          <View style={styles.nav}>
            <Pressable accessibilityRole="button" style={(s) => [styles.secondary, hover(s, styles)]} onPress={() => setConfirming(false)}>
              <Text style={styles.dotText}>Keep checking</Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={(s) => [styles.primary, hover(s, styles)]} onPress={submit}>
              <Text style={styles.primaryText}>Yes, submit</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={styles.submitRow}>
          <Pressable accessibilityRole="button" disabled={!allAnswered} onPress={() => setConfirming(true)}
            style={(s) => [styles.primary, !allAnswered && styles.disabled, hover(s, styles)]}>
            <Text style={styles.primaryText}>Submit Quiz</Text>
          </Pressable>
          {!allAnswered && <Text style={styles.meta}>Answer every question to submit.</Text>}
        </View>
      )}
    </View>
  );
}

// "hovered" exists on web only.
function hover(state: { pressed: boolean }, styles: ReturnType<typeof makeStyles>) {
  if (state.pressed) return styles.pressed;
  return (state as { hovered?: boolean }).hovered ? styles.hovered : null;
}

function makeStyles(c: Colors) {
  return StyleSheet.create({
  box: { gap: 12 },
  heading: { fontWeight: '800', fontSize: 20, color: c.ink },
  meta: { color: c.muted },
  card: { backgroundColor: c.card, borderRadius: 18, borderWidth: 1, borderColor: c.line, padding: CARD_PAD, gap: 12, boxShadow: c.shadow },
  summary: { alignItems: 'center' },
  between: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  progress: { gap: 6 },
  count: { color: c.ink, fontWeight: '800' },
  track: { alignSelf: 'stretch', height: 6, borderRadius: 999, backgroundColor: c.line, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 999, backgroundColor: c.purple },
  dots: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  dot: { width: 44, height: 44, borderRadius: 999, borderWidth: 1, borderColor: c.line, backgroundColor: c.cream, alignItems: 'center', justifyContent: 'center' },
  dotDone: { borderWidth: 2, borderColor: c.purple, backgroundColor: 'rgba(185, 154, 232, 0.25)' },
  dotOn: { backgroundColor: c.purple, borderColor: c.purple },
  dotText: { color: c.ink, fontWeight: '700' },
  label: { color: c.muted, fontSize: 12, fontWeight: '700', letterSpacing: 1.2 },
  question: { color: c.ink, fontSize: 18, lineHeight: 26, fontWeight: '800' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  option: { width: '100%', minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, borderWidth: 2, borderColor: c.line, backgroundColor: c.cream },
  half: { width: 'auto', flexBasis: '48%', flexGrow: 1 },
  optionOn: { borderColor: c.purple, backgroundColor: 'rgba(185, 154, 232, 0.3)' },
  optionText: { color: c.ink, lineHeight: 21 },
  grow: { flex: 1 },
  letter: { width: 30, height: 30, borderRadius: 999, backgroundColor: c.card, borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center' },
  letterOn: { backgroundColor: c.purple, borderColor: c.purple },
  nav: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12 },
  secondary: { minHeight: 44, minWidth: 120, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor: c.purple, alignItems: 'center', justifyContent: 'center' },
  primary: { minHeight: 48, minWidth: 180, paddingHorizontal: 24, borderRadius: 999, backgroundColor: c.purple, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: c.onPurple, fontWeight: '700' },
  submitRow: { alignItems: 'center', gap: 6 },
  hovered: { borderColor: c.purple, boxShadow: c.shadow },
  pressed: { opacity: 0.75, transform: [{ scale: 0.99 }] },
  disabled: { opacity: 0.45 },
  error: { color: c.danger },
  });
}
