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

      <View style={styles.pair}>
        <View style={[styles.inner, styles.green]}>
          <Text accessibilityRole="header" style={styles.innerTitle}>Study hours per week</Text>
          {!studied && <Text style={styles.meta}>No finished study sessions or focus timers in the last six weeks.</Text>}
          {studied && weeks.map((w) => (
            <Bar key={w.start} label={`Week of ${w.label}`} value={w.hours} max={maxHours} detail={`${w.hours} h`} />
          ))}
        </View>

        <View style={[styles.inner, styles.yellow]}>
          <Text accessibilityRole="header" style={styles.innerTitle}>Quiz scores</Text>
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
        </View>
      </View>

      <Text accessibilityRole="header" style={styles.sub}>Tasks finished per course</Text>
      <Text style={styles.meta}>Exams and assignments you marked as done, out of all in the course.</Text>
      {progress.length === 0 && <Text style={styles.meta}>Add a course to see progress.</Text>}
      {progress.map((c) => (
        <Bar key={c.id} label={c.name} value={c.percent} max={100}
          detail={c.total === 0 ? 'No exams or assignments yet' : `${c.done} of ${c.total} done`} />
      ))}

      <Text accessibilityRole="header" style={styles.sub}>Topics to revise</Text>
      <Text style={styles.meta}>From your lecture quizzes: topics where you got less than 60% right.</Text>
      {weak.length === 0
        ? <Text style={styles.meta}>Nothing to revise yet. A topic appears after at least 3 answered questions on it.</Text>
        : weak.map((t) => (
          <Text key={t.topic} style={styles.meta}>
            Revise {t.topic}: you got {t.correct} of {t.total} questions right. Missed in: {t.lectures.map((l) => l.title).join(', ')}.
          </Text>
        ))}
    </View>
  );
}

function makeStyles(colors: Colors) {
  return StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 22, padding: 18, gap: 10, boxShadow: colors.shadow },
  // Side by side when there is room, stacked on a phone.
  pair: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 12 },
  inner: { flexGrow: 1, flexBasis: 240, borderRadius: 16, padding: 14, gap: 8 },
  green: { backgroundColor: colors.tint.olive },
  yellow: { backgroundColor: colors.tint.yellow },
  innerTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  // Three sizes, so a title never reads like a sentence: card title, section title, text.
  section: { fontSize: 22, fontWeight: '900', color: colors.ink },
  sub: { fontSize: 16, fontWeight: '800', color: colors.ink, marginTop: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.line },
  meta: { color: colors.muted, fontSize: 12 },
  row: { gap: 4 },
  rowHead: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  label: { color: colors.ink, fontWeight: '600', fontSize: 13, flexShrink: 1 },
  detail: { color: colors.muted, fontSize: 12 },
  track: { height: 10, borderRadius: 5, backgroundColor: colors.cream, overflow: 'hidden', borderWidth: 1, borderColor: colors.line },
  fill: { height: 10, borderRadius: 5, backgroundColor: colors.accent },
});
}
