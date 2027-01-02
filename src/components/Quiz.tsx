import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { CARD_PAD } from '../lib/layout';
import { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import { scoreQuiz } from '../lib/quiz';
import { supabase } from '../lib/supabase';
import { Doc } from '../lib/types';
import QuizResults from './QuizResults';
import { hoverCard } from '../lib/hover-card';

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
  const width = useWindowDimensions().width;
  const wide = width >= 900;
  const phone = width < 520;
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
  const [saving, setSaving] = useState<'saving' | 'saved' | null>(null);
  const attempt = useRef(0); // a reply that arrives after a retake is ignored

  // Web rules for this tab alone: smooth changes, no page glow and no dark outline after a click.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const here = '#lecture [data-quiz]';
    const style = document.createElement('style');
    style.textContent = `
      ${here} :is([role="button"],[role="radio"]){transition:background-color 200ms,border-color 200ms,box-shadow 200ms,color 200ms,transform 150ms;}
      ${here} [role="button"]:hover{filter:none;}
      ${here} :is([role="button"],[role="radio"]):focus:not(:focus-visible){outline:none;}
      ${here} [data-fill]{transition:width 350ms cubic-bezier(0.2,0.7,0.3,1);}
      @media (prefers-reduced-motion:reduce){${here} *{transition:none !important;}}`;
    document.head.appendChild(style);
    return () => { style.remove(); };
  }, []);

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
    const mine = ++attempt.current;
    setSaving('saving');
    const { data, error } = await supabase
      .from('quiz_attempts')
      .insert({ document_id: documentId, answers })
      .select('score')
      .single();
    if (mine !== attempt.current) return;
    setSaving(error ? null : 'saved');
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
    setSaving(null);
    attempt.current += 1;
  }

  const page = { dataSet: { quiz: 'true' } } as object;
  const left = total - answered;

  if (!q) return <Text style={styles.meta}>This lecture has no quiz.</Text>;

  const heading = (
    <View>
      <Text accessibilityRole="header" style={styles.heading}>{submitted ? 'Quiz results' : practice ? 'Practice: missed questions' : 'Quiz'}</Text>
      <Text style={styles.meta} numberOfLines={1}>{title}</Text>
    </View>
  );

  if (submitted) {
    return (
      <View style={styles.box} {...page}>
        {heading}
        <QuizResults saving={saving} documentId={documentId} quiz={quiz} answers={answers} round={round} score={score} practice={practice}
          error={error} onRetake={() => start(all, false)} onPractice={(missed) => start(missed, true)} onBack={onBack} />
      </View>
    );
  }

  return (
    <View style={styles.box} {...page}>
      {heading}
      <View style={styles.progress}>
        <View style={styles.between}>
          <Text style={styles.meta}><Text style={styles.count}>Question {index + 1}</Text> of {total}</Text>
          <Text style={[styles.answered, allAnswered && styles.allAnswered]}>{allAnswered ? '✓ ' : ''}{answered} of {total} answered</Text>
        </View>
        <View accessibilityRole="progressbar" accessibilityLabel="Questions answered" style={styles.track}
          aria-valuemin={0} aria-valuemax={total} aria-valuenow={answered}>
          <View {...({ dataSet: { fill: 'true' } } as object)} style={[styles.fill, { width: `${(answered / total) * 100}%` }]} />
        </View>
      </View>

      <View style={styles.dots}>
        {round.map((n, i) => {
          const done = answers[n] !== null;
          return (
            <Pressable key={n} accessibilityRole="button"
              accessibilityLabel={`Question ${i + 1}, ${done ? 'answered' : 'not answered'}`}
              aria-current={i === index ? 'step' : undefined}
              style={(s) => [styles.dot, done && styles.dotDone, i === index && styles.dotOn, hover(s, styles)]}
              onPress={() => go(i)}>
              <Text style={done || i === index ? styles.primaryText : styles.dotText}>{i + 1}</Text>
            </Pressable>
          );
        })}
      </View>

      <View {...hoverCard} style={styles.card}>
        <Text style={styles.label}>QUESTION {index + 1}</Text>
        <Text style={styles.question}>{q.question}</Text>
        <View accessibilityRole="radiogroup" accessibilityLabel={q.question} style={styles.options}>
          {q.options.map((option, oi) => {
            const chosen = answers[current] === oi;
            return (
              <Pressable key={`${index}-${oi}`} accessibilityRole="radio" accessibilityState={{ checked: chosen }}
                accessibilityLabel={option} aria-checked={chosen}
                onPress={() => setAnswers((cur) => cur.map((a, i) => (i === current ? oi : a)))}
                style={(s) => [styles.option, wide && styles.half, (s as { hovered?: boolean }).hovered && styles.optionHover, chosen && styles.optionOn, s.pressed && styles.pressed]}>
                <View style={[styles.letter, chosen && styles.letterOn]}>
                  {/* A check mark as well as colour, so the choice never rests on colour alone. */}
                  <Text style={chosen ? styles.primaryText : styles.dotText}>{chosen ? '✓' : String.fromCharCode(65 + oi)}</Text>
                </View>
                <Text style={[styles.optionText, chosen && styles.optionChosenText, styles.grow]}>{option}</Text>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.footer}>
          {([['‹ Previous', 'Previous question', -1, index === 0], ['Next ›', 'Next question', 1, index === total - 1]] as const).map(
            ([text, label, step, off]) => (
              <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} disabled={off}
                style={(s) => [styles.secondary, styles.step, phone && styles.grow, off && styles.off, hover(s, styles)]} onPress={() => go(index + step)}>
                <Text style={off ? styles.offText : styles.dotText}>{text}</Text>
              </Pressable>
            ))}
        </View>
      </View>

      {confirming ? (
        <View {...hoverCard} accessibilityLiveRegion="polite" style={[styles.card, styles.summary]}>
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
            style={(s) => [styles.primary, styles.submit, !allAnswered && styles.off, hover(s, styles)]}>
            <Text style={allAnswered ? styles.submitText : styles.offText}>Submit Quiz</Text>
          </Pressable>
          <Text style={styles.meta}>{allAnswered ? 'All questions answered.' : `Answer ${left} more ${left === 1 ? 'question' : 'questions'} to submit.`}</Text>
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
  box: { gap: 14 },
  heading: { fontWeight: '800', fontSize: 20, color: c.ink },
  meta: { color: c.muted },
  card: { backgroundColor: c.card, borderRadius: 20, borderWidth: 1, borderColor: c.blueLine, padding: CARD_PAD, gap: 14, boxShadow: c.shadow },
  summary: { alignItems: 'center' },
  between: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  progress: { gap: 8 },
  count: { color: c.ink, fontWeight: '800', fontSize: 18 },
  answered: { overflow: 'hidden', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: c.blueWash, color: c.ink, fontSize: 13, fontWeight: '700' },
  allAnswered: { backgroundColor: c.chips[2].bg, color: c.chips[2].fg },
  track: { alignSelf: 'stretch', height: 10, borderRadius: 999, backgroundColor: c.line, overflow: 'hidden' },
  fill: { height: 10, borderRadius: 999, backgroundColor: c.purple },
  dots: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  dot: { width: 44, height: 44, borderRadius: 999, borderWidth: 1.5, borderColor: c.line, backgroundColor: c.cream, alignItems: 'center', justifyContent: 'center' },
  dotDone: { borderColor: c.blue, backgroundColor: c.blue },
  dotOn: { backgroundColor: c.purple, borderColor: c.purple, boxShadow: '0 0 0 3px rgba(185, 154, 232, 0.35)' },
  dotText: { color: c.ink, fontWeight: '700' },
  label: { alignSelf: 'flex-start', overflow: 'hidden', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 3, backgroundColor: c.blueWash, color: c.ink, fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  question: { color: c.ink, fontSize: 21, lineHeight: 30, fontWeight: '800' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  option: { width: '100%', minWidth: 0, minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 14, borderWidth: 2, borderColor: c.line, backgroundColor: c.cream },
  half: { width: 'auto', flexBasis: '48%', flexGrow: 1 },
  optionHover: { borderColor: c.blue, backgroundColor: c.blueWash },
  optionOn: { borderColor: c.purple, backgroundColor: 'rgba(185, 154, 232, 0.3)', boxShadow: '0 6px 16px rgba(185, 154, 232, 0.3)' },
  optionText: { color: c.ink, fontSize: 15, lineHeight: 22 },
  optionChosenText: { fontWeight: '700' },
  grow: { flex: 1 },
  letter: { width: 32, height: 32, borderRadius: 999, backgroundColor: c.card, borderWidth: 1, borderColor: c.blueLine, alignItems: 'center', justifyContent: 'center' },
  letterOn: { backgroundColor: c.purple, borderColor: c.purple },
  nav: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12 },
  footer: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: c.line },
  secondary: { minHeight: 44, minWidth: 130, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1.5, borderColor: c.purple, alignItems: 'center', justifyContent: 'center' },
  step: { minHeight: 46 },
  primary: { minHeight: 48, minWidth: 180, paddingHorizontal: 24, borderRadius: 999, borderWidth: 1.5, borderColor: c.purple, backgroundColor: c.purple, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: c.onPurple, fontWeight: '700' },
  submitRow: { alignItems: 'center', gap: 8 },
  submit: { width: '100%', maxWidth: 360, minHeight: 52, boxShadow: '0 10px 22px rgba(185, 154, 232, 0.45)' },
  submitText: { color: c.onPurple, fontWeight: '800', fontSize: 16 },
  // A control that cannot be used yet: flat and grey, not merely faded.
  off: { borderColor: c.line, backgroundColor: c.wash, boxShadow: 'none' },
  offText: { color: c.muted, fontWeight: '700' },
  hovered: { borderColor: c.blue, boxShadow: c.shadow },
  pressed: { opacity: 0.75, transform: [{ scale: 0.99 }] },
  error: { color: c.danger },
  });
}
