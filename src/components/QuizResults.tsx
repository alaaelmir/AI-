import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { CARD_PAD } from '../lib/layout';
import { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import { missedTopics, performanceMessage } from '../lib/quiz';
import type { QuizQuestion } from '../lib/types';
import ExplainAnswer from './ExplainAnswer';
import { hoverCard } from '../lib/hover-card';

type Props = {
  documentId: string;
  quiz: QuizQuestion[];
  answers: (number | null)[];
  round: number[]; // the questions just answered, as positions in the quiz
  score: number;
  practice: boolean;
  saving: 'saving' | 'saved' | null;
  error: string | null;
  onRetake: () => void;
  onPractice: (questions: number[]) => void;
  onBack: () => void;
};

const RING = 132;
const STROKE = 12;

// The results of one round of the quiz and a review of its questions.
export default function QuizResults({ documentId, quiz, answers, round, score, practice, saving, error, onRetake, onPractice, onBack }: Props) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  const [onlyMissed, setOnlyMissed] = useState(false);
  const cards = useRef<Record<number, unknown>>({});
  const review = useRef<unknown>(null);

  const missed = round.filter((i) => answers[i] !== quiz[i].correct_index);
  const unanswered = round.filter((i) => answers[i] === null).length;
  const percent = Math.round((score / round.length) * 100);
  const topics = missedTopics(quiz, answers, round);
  const listed = onlyMissed ? missed : round;

  // Web only, like jump below.
  function toReview() {
    (review.current as { scrollIntoView?: (o: object) => void })?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }

  function jump(i: number) {
    setOnlyMissed(false);
    // Web only: phones have no scrollIntoView, and there the list is simply scrolled.
    setTimeout(() => (cards.current[i] as { scrollIntoView?: (o: object) => void })
      ?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' }), 0);
  }

  return (
    <View style={styles.box}>
      <View {...hoverCard} accessibilityLiveRegion="polite" style={[styles.card, styles.overview]}>
        <Ring percent={percent} colors={c} />
        <View style={styles.overviewText}>
          {practice && <Text style={styles.label}>PRACTICE ROUND • NOT SAVED</Text>}
          <Text style={styles.score}>Score: {score} / {round.length}</Text>
          <Text style={styles.message}>{performanceMessage(percent)}</Text>
          <View style={styles.tiles}>
            {([['✓ Correct', score, styles.right], ['✗ Incorrect', round.length - score - unanswered, styles.wrong], ['– Unanswered', unanswered, styles.blank]] as const)
              // A submitted quiz has every question answered, so the third tile is for the odd case only.
              .filter(([, value], n) => n < 2 || value > 0)
              .map(([label, value, tone]) => (
                <View key={label} style={[styles.tile, tone]}>
                  <Text style={styles.tileValue}>{value}</Text>
                  <Text style={styles.tileLabel}>{label}</Text>
                </View>
              ))}
          </View>
          {saving && (
            <View accessibilityLiveRegion="polite" style={styles.saving}>
              {saving === 'saving' && <ActivityIndicator size="small" color={c.purple} />}
              <Text style={styles.meta}>{saving === 'saving' ? 'Saving your score…' : '✓ Score saved'}</Text>
            </View>
          )}
        </View>
      </View>
      {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}

      {missed.length > 0 && (
        <View {...hoverCard} style={styles.card}>
          <Text accessibilityRole="header" style={styles.title}>What to revise</Text>
          {topics.map((t) => (
            <Text key={t.topic} style={styles.text}>• <Text style={styles.strong}>{t.topic}</Text>: missed {t.missed} of {t.total}</Text>
          ))}
          <Text style={styles.meta}>
            Open the explanation under {missed.length === 1 ? 'question' : 'questions'} {missed.map((i) => i + 1).join(', ')}, then practice {missed.length === 1 ? 'it' : 'them'} again.
          </Text>
        </View>
      )}

      <View style={styles.actions}>
        <Pressable accessibilityRole="button" style={[styles.action, styles.primary]} onPress={toReview}>
          <Text style={styles.primaryText}>Review answers</Text>
        </Pressable>
        {missed.length > 0 && (
          <Pressable accessibilityRole="button" style={styles.action} onPress={() => onPractice(missed)}>
            <Text style={styles.strong}>Practice incorrect ({missed.length})</Text>
          </Pressable>
        )}
        <Pressable accessibilityRole="button" style={styles.action} onPress={onRetake}>
          <Text style={styles.strong}>↻ Retake entire quiz</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={styles.action} onPress={onBack}>
          <Text style={styles.strong}>‹ Back to lecture</Text>
        </Pressable>
      </View>

      <View ref={(node) => { review.current = node; }} style={styles.reviewHead}>
        <Text accessibilityRole="header" style={styles.title}>Question review</Text>
        <View accessibilityRole="radiogroup" accessibilityLabel="Questions to show" style={styles.filters}>
          {([[false, `All (${round.length})`], [true, `Incorrect (${missed.length})`]] as const).map(([value, label]) => (
            <Pressable key={label} accessibilityRole="radio" accessibilityState={{ checked: onlyMissed === value }} aria-checked={onlyMissed === value}
              style={[styles.filter, onlyMissed === value && styles.primary]} onPress={() => setOnlyMissed(value)}>
              <Text style={onlyMissed === value ? styles.primaryText : styles.strong}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <View style={styles.jumps}>
        {round.map((i) => {
          const right = !missed.includes(i);
          return (
            <Pressable key={i} accessibilityRole="button" accessibilityLabel={`Go to question ${i + 1}, ${right ? 'correct' : 'incorrect'}`}
              style={[styles.jump, right ? styles.right : styles.wrong]} onPress={() => jump(i)}>
              <Text style={styles.strong}>{i + 1} {right ? '✓' : '✗'}</Text>
            </Pressable>
          );
        })}
      </View>

      {listed.length === 0 && <Text style={styles.meta}>No incorrect answers in this round.</Text>}
      {/* Hidden rather than removed, so an opened explanation survives the filter. */}
      {round.map((i) => {
        const item = quiz[i];
        const chosen = answers[i];
        const right = !missed.includes(i);
        return (
          <View key={i} ref={(node) => { cards.current[i] = node; }}
            style={[styles.card, styles.question, right ? styles.edgeRight : styles.edgeWrong, !listed.includes(i) && styles.hidden]}>
            <View style={styles.between}>
              <Text style={styles.label}>QUESTION {i + 1}{item.topic ? ` • ${item.topic.toUpperCase()}` : ''}</Text>
              <Text style={[styles.count, right ? styles.right : styles.wrong]}>{right ? '✓ Correct' : '✗ Incorrect'}</Text>
            </View>
            <Text style={styles.ask}>{item.question}</Text>
            <View style={[styles.answer, right ? styles.right : styles.wrong]}>
              <Text style={styles.text}><Text style={styles.strong}>Your answer: </Text>{chosen === null ? 'None' : item.options[chosen]}</Text>
            </View>
            {!right && (
              <>
                <View style={[styles.answer, styles.right]}>
                  <Text style={styles.text}><Text style={styles.strong}>Correct answer: </Text>{item.options[item.correct_index]}</Text>
                </View>
                <ExplainAnswer documentId={documentId} questionIndex={i} />
              </>
            )}
          </View>
        );
      })}
    </View>
  );
}

// A ring filled clockwise to the percentage. Drawn with two clipped halves: no SVG library.
function Ring({ percent, colors }: { percent: number; colors: Colors }) {
  const styles = makeStyles(colors);
  const angle = percent * 3.6;
  const half = (side: 'left' | 'right', turn: number) => (
    <View style={[styles.clip, { left: side === 'right' ? RING / 2 : 0 }]}>
      <View style={[styles.turner, { left: side === 'right' ? -RING / 2 : 0, transform: [{ rotate: `${turn}deg` }] }]}>
        {/* The opposite half of the ring, turned into view. */}
        <View style={[styles.clip, { left: side === 'right' ? 0 : RING / 2 }]}>
          <View style={[styles.ringFill, { left: side === 'right' ? 0 : -RING / 2 }]} />
        </View>
      </View>
    </View>
  );
  return (
    <View accessibilityRole="progressbar" accessibilityLabel="Accuracy" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} style={styles.ring}>
      <View style={styles.ringTrack} />
      {angle > 0 && half('right', Math.min(angle, 180))}
      {angle > 180 && half('left', angle - 180)}
      <View style={styles.ringCenter}>
        <Text style={styles.percent}>{percent}%</Text>
        <Text style={styles.meta}>accuracy</Text>
      </View>
    </View>
  );
}

function makeStyles(c: Colors) {
  const circle = { position: 'absolute', width: RING, height: RING, borderRadius: RING / 2, borderWidth: STROKE } as const;
  return StyleSheet.create({
  box: { gap: 10 },
  card: { backgroundColor: c.card, borderRadius: 18, borderWidth: 1, borderColor: c.blueLine, padding: CARD_PAD, gap: 8, boxShadow: c.shadow },
  overview: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 28, paddingVertical: 24, borderRadius: 20 },
  overviewText: { flexGrow: 1, flexShrink: 1, flexBasis: 240, maxWidth: 460, gap: 10 },
  tiles: { flexDirection: 'row', gap: 10 },
  tile: { flex: 1, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 6, alignItems: 'center' },
  tileValue: { color: c.ink, fontSize: 24, fontWeight: '800' },
  tileLabel: { color: c.ink, fontSize: 12, fontWeight: '700' },
  saving: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ring: { width: RING, height: RING },
  ringTrack: { ...circle, borderColor: c.line },
  ringFill: { ...circle, top: 0, borderColor: c.purple },
  clip: { position: 'absolute', top: 0, width: RING / 2, height: RING, overflow: 'hidden' },
  turner: { position: 'absolute', top: 0, width: RING, height: RING },
  ringCenter: { position: 'absolute', top: 0, left: 0, width: RING, height: RING, alignItems: 'center', justifyContent: 'center' },
  percent: { color: c.ink, fontSize: 30, fontWeight: '800' },
  score: { color: c.ink, fontSize: 30, fontWeight: '800' },
  message: { color: c.ink },
  count: { color: c.ink, fontWeight: '700', fontSize: 12, borderRadius: 999, overflow: 'hidden', paddingHorizontal: 10, paddingVertical: 4 },
  blank: { backgroundColor: c.cream },
  title: { color: c.ink, fontWeight: '800', fontSize: 16 },
  text: { color: c.ink, lineHeight: 21 },
  strong: { color: c.ink, fontWeight: '700' },
  meta: { color: c.muted },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: { flexGrow: 1, minHeight: 44, paddingHorizontal: 18, borderRadius: 999, borderWidth: 1, borderColor: c.purple, alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: c.purple },
  primaryText: { color: c.onPurple, fontWeight: '700' },
  reviewHead: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 6 },
  filters: { flexDirection: 'row', gap: 6 },
  filter: { minHeight: 44, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: c.purple, justifyContent: 'center' },
  jumps: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  jump: { minWidth: 52, height: 44, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  question: { borderLeftWidth: 5 },
  edgeRight: { borderLeftColor: c.chips[2].fg },
  edgeWrong: { borderLeftColor: c.chips[0].fg },
  hidden: { display: 'none' },
  between: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  label: { color: c.muted, fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  ask: { color: c.ink, fontSize: 16, lineHeight: 23, fontWeight: '800' },
  answer: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  right: { backgroundColor: c.chips[2].bg },
  wrong: { backgroundColor: c.chips[0].bg },
  error: { color: c.danger },
  });
}
