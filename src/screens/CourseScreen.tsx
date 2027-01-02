import { useFirstLoad } from '../components/Busy';
import AssignmentSteps from '../components/AssignmentSteps';
import GradeCalculator from '../components/GradeCalculator';
import ImportDeadlines from '../components/ImportDeadlines';
import MockExam from '../components/MockExam';
import WeakTopics from '../components/WeakTopics';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { daysLeft, formatDue } from '../lib/dates';
import { courseMark, tap } from '../lib/design';
import { chipTone } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import type { Colors } from '../lib/theme';
import { supabase } from '../lib/supabase';
import { statusLabel } from '../lib/labels';
import { Course, DOC_COLUMNS, Doc, ITEM_COLUMNS, Item } from '../lib/types';
import DocumentScreen from './DocumentScreen';


export default function CourseScreen({ course, index, onBack, onEdit }: {
  course: Course;
  index: number;
  onBack: () => void;
  onEdit: () => void;
}) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  const [items, setItems] = useState<Item[]>([]);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [i, d] = await Promise.all([
      supabase.from('items').select(ITEM_COLUMNS).eq('course_id', course.id).order('due_at'),
      supabase.from('documents').select(DOC_COLUMNS).eq('course_id', course.id)
        .order('created_at', { ascending: false }),
    ]);
    if (i.error || d.error) { setError((i.error ?? d.error)!.message); return; }
    setItems((i.data ?? []) as Item[]);
    setDocs((d.data ?? []) as Doc[]);
  }, [course.id]);

  const loaded = useFirstLoad(load);

  const tone = chipTone(c, index);
  const open = items.filter((i) => !i.done);
  const done = items.length - open.length;
  const exams = items.filter((i) => i.type === 'exam').length;

  const openDoc = docs.find((d) => d.id === openId);
  if (openDoc && openDoc.status === 'READY') return <DocumentScreen doc={openDoc} onBack={() => setOpenId(null)} backLabel="Back to course" />;

  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <Pressable accessibilityRole="button" style={tap} onPress={onBack}><Text style={styles.link}>‹ All courses</Text></Pressable>

      <View style={styles.card}>
        <View style={styles.head}>
          <View style={[styles.badge, { backgroundColor: tone.bg }]}>
            <Text style={[styles.badgeText, { color: tone.fg }]}>{courseMark(course.name, course.code)}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.code, { color: tone.fg }]}>{course.code}{course.archived ? ' · archived' : ''}</Text>
            <Text accessibilityRole="header" style={styles.title}>{course.name}</Text>
            <Text style={styles.meta}>{course.professor ? `Taught by ${course.professor}` : 'No professor added'}</Text>
            {course.semester ? <Text style={styles.meta}>Semester: {course.semester}</Text> : null}
          </View>
          <Pressable accessibilityRole="button" style={tap} onPress={onEdit}><Text style={styles.link}>Edit</Text></Pressable>
        </View>
        <Text style={styles.label}>About this course</Text>
        <Text style={course.description ? styles.body : styles.meta}>
          {course.description ?? 'No description yet. Use Edit to add what the course covers.'}
        </Text>
        <Text style={styles.label}>Syllabus</Text>
        <Text style={course.syllabus ? styles.body : styles.meta}>
          {course.syllabus ?? 'No syllabus yet. Use Edit to add it.'}
        </Text>
      </View>

      <View style={styles.stats}>
        <Stat value={open.length} label="Open" />
        <Stat value={done} label="Done" />
        <Stat value={exams} label="Exams" />
        <Stat value={docs.length} label="Lectures" />
      </View>

      {error && <Text style={styles.error}>{error}</Text>}

      <GradeCalculator items={items} />

      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.section}>Deadlines</Text>
        {loaded && items.length === 0 && <Text style={styles.meta}>No exams or assignments for this course.</Text>}
        {items.map((item) => {
          const left = daysLeft(item.due_at);
          return (
            <View key={item.id} style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, item.done && styles.done]}>{item.title}</Text>
                <Text style={styles.meta}>
                  {item.type} · due {formatDue(item.due_at)}
                  {item.weight != null ? ` · ${item.weight}%` : ''}
                  {item.grade != null ? ` · grade ${item.grade}%` : ''}
                </Text>
              </View>
              {item.type === 'assignment' && !item.done && <AssignmentSteps item={item} />}
            </View>
          );
        })}
      </View>

      {loaded && course.syllabus && !course.archived && (
        <ImportDeadlines courseId={course.id} items={items} onSaved={load} />
      )}

      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.section}>Lectures</Text>
        {loaded && docs.length === 0 && <Text style={styles.meta}>No lecture PDFs uploaded for this course.</Text>}
        {docs.map((d) => (
          <Pressable key={d.id} accessibilityRole="button" accessibilityLabel={`${d.title}, ${statusLabel(d.status)}`}
            accessibilityState={{ disabled: d.status !== 'READY' }} disabled={d.status !== 'READY'}
            style={styles.row} onPress={() => setOpenId(d.id)}>
            <Text style={[styles.rowTitle, { flex: 1 }]} numberOfLines={1}>{d.title}</Text>
            <Text style={styles.meta}>{d.status === 'READY' ? new Date(d.created_at).toLocaleDateString() : statusLabel(d.status)}</Text>
          </Pressable>
        ))}
      </View>

      <MockExam courseId={course.id} ready={docs.some((d) => d.status === 'READY')} />

      <WeakTopics docs={docs} onOpen={setOpenId} />
    </ScrollView>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.meta}>{label}</Text>
    </View>
  );
}

function makeStyles(c: Colors) {
  return StyleSheet.create({
  pad: { gap: 14, paddingBottom: 24 },
  card: { backgroundColor: c.card, borderRadius: 20, padding: 18, gap: 10, boxShadow: c.shadow },
  head: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  badge: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontWeight: '800', fontSize: 20 },
  code: { fontWeight: '800' },
  title: { fontSize: 22, fontWeight: '800', color: c.ink },
  label: { fontWeight: '700', fontSize: 13, color: c.ink, marginTop: 4 },
  body: { color: c.ink, lineHeight: 22 },
  section: { fontSize: 17, fontWeight: '800', color: c.ink },
  stats: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, backgroundColor: c.card, borderRadius: 16, padding: 12, alignItems: 'center', boxShadow: c.shadow },
  statValue: { fontSize: 20, fontWeight: '800', color: c.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.line },
  rowTitle: { fontWeight: '700', color: c.ink },
  done: { textDecorationLine: 'line-through', color: c.muted },
  late: { color: c.danger, fontWeight: '700' },
  meta: { color: c.muted },
  link: { color: c.coral, fontWeight: '700' },
  error: { color: c.danger },
  });
}
