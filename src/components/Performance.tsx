import { StyleSheet, Text, View } from 'react-native';
import { courseProgress, latestQuizScores, weeklyStudyHours } from '../lib/analytics';
import { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import { Course, Doc, Item, StudySession } from '../lib/types';
import { Attempt, weakTopics } from '../lib/weak-topics';

type FocusLog = { started_at: string; focus_minutes: number; completed: boolean };
type ScoreAttempt = Attempt & { score: number; total: number };

function Bar({ label, value, max, detail }: { label: string; value: number; max: number; detail: string }) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const width = max <= 0 ? 0 : Math.min(100, Math.round(value / max * 100));
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}: ${detail}`}>
      <View style={styles.rowHead}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.detail}>{detail}</Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${width}%` }]} />
      </View>
    </View>
  );
}

export default function Performance({ courses, items, sessions, logs, docs, attempts, failed }: {
  courses: Course[];
  items: Item[];
  sessions: StudySession[];
  logs: FocusLog[];
  docs: Doc[];
  attempts: ScoreAttempt[];
  failed: boolean;
}) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const weeks = weeklyStudyHours(sessions, logs);
  const quizzes = latestQuizScores(docs, attempts);
  const progress = courseProgress(courses, items);
  const weak = weakTopics(docs, attempts);
  const maxHours = Math.max(1, ...weeks.map((w) => w.hours));
  const studied = weeks.some((w) => w.hours > 0);

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.section}>Performance</Text>
      {failed && <Text style={styles.meta}>Some results could not be loaded. The numbers below use what did load.</Text>}

      <Text accessibilityRole="header" style={styles.sub}>Study hours by week</Text>
      {!studied && <Text style={styles.meta}>No finished study sessions or focus timers in the last six weeks.</Text>}
      {weeks.map((w) => (
        <Bar key={w.start} label={`Week of ${w.label}`} value={w.hours} max={maxHours} detail={`${w.hours} h`} />
      ))}

      <Text accessibilityRole="header" style={styles.sub}>Quiz scores</Text>
      {quizzes.average == null
        ? <Text style={styles.meta}>No quiz taken yet. Scores appear after you submit a lecture quiz.</Text>
        : (
          <>
            <Text style={styles.meta}>Average of the latest attempt on each lecture: {quizzes.average}%.</Text>
            {quizzes.rows.map((q) => (
              <Bar key={q.id} label={q.title} value={q.percent} max={100} detail={`${q.percent}%`} />
            ))}
          </>
        )}

      <Text accessibilityRole="header" style={styles.sub}>Course progress</Text>
      {progress.length === 0 && <Text style={styles.meta}>Add a course to see progress.</Text>}
      {progress.map((c) => (
        <Bar key={c.id} label={c.name} value={c.percent} max={100}
          detail={c.total === 0 ? 'No exams or assignments yet' : `${c.done} of ${c.total} done`} />
      ))}

      <Text accessibilityRole="header" style={styles.sub}>Weak topics</Text>
      {weak.length === 0
        ? <Text style={styles.meta}>No weak topic yet. A topic needs at least 3 answered quiz questions and under 60% correct.</Text>
        : weak.map((t) => (
          <Text key={t.topic} style={styles.meta}>{t.topic}: {t.correct} of {t.total} correct.</Text>
        ))}
    </View>
  );
}

function makeStyles(colors: Colors) {
  return StyleSheet.create({
  card: { backgroundColor: colors.tint.yellow, borderRadius: 22, padding: 18, gap: 10, boxShadow: colors.shadow },
  section: { fontSize: 17, fontWeight: '800', color: colors.ink },
  sub: { fontSize: 15, fontWeight: '800', color: colors.ink, marginTop: 6 },
  meta: { color: colors.muted },
  row: { gap: 4 },
  rowHead: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  label: { color: colors.ink, fontWeight: '700', flexShrink: 1 },
  detail: { color: colors.muted },
  track: { height: 10, borderRadius: 5, backgroundColor: colors.cream, overflow: 'hidden', borderWidth: 1, borderColor: colors.line },
  fill: { height: 10, borderRadius: 5, backgroundColor: colors.accent },
});
}
