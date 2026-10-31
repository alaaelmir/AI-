import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { buildDashboard, Dashboard } from '../lib/dashboard';
import { formatDue } from '../lib/dates';
import { supabase } from '../lib/supabase';
import { Course, ITEM_COLUMNS, Item, StudySession, TASK_COLUMNS, Task } from '../lib/types';

export default function DashboardScreen() {
  const [dash, setDash] = useState<Dashboard | null>(null);
  const [courses, setCourses] = useState<Course[]>([]);
  const [myTasks, setMyTasks] = useState<(Task & { project_title: string })[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data: auth } = await supabase.auth.getUser();
    const [i, s, c, g] = await Promise.all([
      supabase.from('items').select(ITEM_COLUMNS),
      supabase.from('study_sessions').select('id, exam_id, topic, starts_at, duration_minutes, done'),
      supabase.from('courses').select('id, code, name, archived'),
      // FR-5.3: open group tasks assigned to me, with the project title.
      supabase.from('tasks').select(`${TASK_COLUMNS}, group_projects(title)`)
        .eq('assignee_id', auth.user?.id ?? '').neq('status', 'DONE').order('due_at'),
    ]);
    const failed = i.error ?? s.error ?? c.error ?? g.error;
    if (failed) { setError(failed.message); return; }
    // Archived courses drop out of every view, including their deadlines.
    const live = new Set((c.data ?? []).filter((x) => !x.archived).map((x) => x.id));
    const items = ((i.data ?? []) as Item[]).filter((x) => live.has(x.course_id));
    setCourses(c.data ?? []);
    setMyTasks(((g.data ?? []) as unknown as (Task & { group_projects: { title: string } | null })[]).map(
      ({ group_projects, ...t }) => ({ ...t, project_title: group_projects?.title ?? '' }),
    ));
    setDash(buildDashboard(items, (s.data ?? []) as StudySession[]));
  }, []);

  useEffect(() => { load(); }, [load]);

  const codeOf = (id: string) => courses.find((c) => c.id === id)?.code ?? '';
  if (error) return <Text style={[styles.error, styles.pad]}>{error}</Text>;
  if (!dash) return null;

  const total = dash.doneCount + dash.openCount;
  const pct = total === 0 ? 0 : Math.round((dash.doneCount / total) * 100);

  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <View style={styles.stats}>
        <Stat label="Study this week" value={`${dash.weekSessionHours.toFixed(1)} h`} />
        <Stat label="Assignment work left" value={`${dash.remainingAssignmentHours.toFixed(1)} h`} />
        <Stat label="Completed" value={`${pct}%`} />
      </View>

      <Text style={styles.heading}>Overdue</Text>
      {dash.overdue.length === 0 && <Text style={styles.meta}>Nothing overdue.</Text>}
      {dash.overdue.map((i) => (
        <Text key={i.id} style={styles.error}>
          {i.title} ({i.type}) · {codeOf(i.course_id)} · {formatDue(i.due_at)}
        </Text>
      ))}

      <Text style={styles.heading}>Due in the next 7 days</Text>
      {dash.dueSoon.length === 0 && <Text style={styles.meta}>Nothing due this week.</Text>}
      {dash.dueSoon.map((i) => (
        <Text key={i.id}>
          {i.title} ({i.type}) · {codeOf(i.course_id)} · {formatDue(i.due_at)}
        </Text>
      ))}

      <Text style={styles.heading}>Today's study sessions</Text>
      {dash.today.length === 0 && <Text style={styles.meta}>No sessions today.</Text>}
      {dash.today.map((s) => (
        <Text key={s.id} style={s.done && styles.done}>
          {new Date(s.starts_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {s.topic} · {s.duration_minutes} min
        </Text>
      ))}

      <Text style={styles.heading}>Group tasks assigned to you</Text>
      {myTasks.length === 0 && <Text style={styles.meta}>No open group tasks.</Text>}
      {myTasks.map((t) => (
        <Text key={t.id}>
          {t.description} · {t.project_title} · due {formatDue(t.due_at)}
        </Text>
      ))}
    </ScrollView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.meta}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 16, gap: 6 },
  stats: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  stat: { flex: 1, borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 10 },
  statValue: { fontSize: 20, fontWeight: '700' },
  heading: { fontWeight: '700', fontSize: 16, marginTop: 12 },
  meta: { color: '#666' },
  error: { color: '#b00020' },
  done: { textDecorationLine: 'line-through', color: '#888' },
});
