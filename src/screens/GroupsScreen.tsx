import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import CourseChip from '../components/CourseChip';
import { formatDue, parseDueDate } from '../lib/dates';
import { card, cardShadow, chipTone, coral, courseMark, ink, muted } from '../lib/design';
import { progress } from '../lib/projects';
import { supabase } from '../lib/supabase';
import { Course, PROJECT_COLUMNS, Project, Task } from '../lib/types';
import ProjectScreen from './ProjectScreen';

export default function GroupsScreen() {
  const [meId, setMeId] = useState('');
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Pick<Task, 'project_id' | 'status'>[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [deadline, setDeadline] = useState('');
  const [courseId, setCourseId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [u, p, t, c] = await Promise.all([
      supabase.auth.getUser(),
      supabase.from('group_projects').select(PROJECT_COLUMNS).order('deadline'),
      supabase.from('tasks').select('project_id, status'),
      supabase.from('courses').select('id, code, name, archived').eq('archived', false).order('code'),
    ]);
    const failed = p.error ?? t.error ?? c.error;
    if (failed) { setError(failed.message); return; }
    setMeId(u.data.user?.id ?? '');
    setProjects((p.data ?? []) as Project[]);
    setTasks((t.data ?? []) as Pick<Task, 'project_id' | 'status'>[]);
    setCourses(c.data ?? []);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function create() {
    setError(null);
    const due = parseDueDate(deadline);
    if (!title.trim()) return setError('Enter a project title.');
    if (!due) return setError('Deadline must be a real date like 2026-12-15.');
    const course = courses.find((c) => c.id === courseId);
    const { error } = await supabase.from('group_projects').insert({
      title: title.trim(),
      deadline: due.toISOString(),
      course_id: course?.id ?? null,
      course_label: course?.code ?? null,
    });
    if (error) return setError(error.message);
    setTitle('');
    setDeadline('');
    setCourseId(null);
    load();
  }

  const open = projects.find((p) => p.id === openId);
  if (open) {
    return (
      <ProjectScreen
        project={open}
        meId={meId}
        onBack={() => { setOpenId(null); load(); }}
        onDeleted={() => { setOpenId(null); load(); }}
      />
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.form}>
        <TextInput style={styles.input} placeholder="Project title" value={title} onChangeText={setTitle} maxLength={200} />
        <TextInput style={styles.input} placeholder="Deadline (YYYY-MM-DD)" value={deadline} onChangeText={setDeadline} />
        <View style={styles.chips}>
          {courses.map((c, index) => (
            <CourseChip key={c.id} code={c.code} name={c.name} index={index} selected={courseId === c.id} onPress={() => setCourseId(courseId === c.id ? null : c.id)} />
          ))}
        </View>
        <Pressable style={styles.button} onPress={create}>
          <Text style={styles.buttonText}>Create project</Text>
        </Pressable>
        {error && <Text style={styles.error}>{error}</Text>}
      </View>
      <FlatList
        data={projects}
        keyExtractor={(p) => p.id}
        ListEmptyComponent={<Text style={styles.empty}>No group projects yet.</Text>}
        renderItem={({ item }) => {
          const prog = progress(tasks.filter((t) => t.project_id === item.id));
          const course = courses.find((c) => c.code === item.course_label);
          const tone = chipTone(Math.max(0, courses.findIndex((c) => c.id === course?.id)));
          return (
            <Pressable style={styles.row} onPress={() => setOpenId(item.id)}>
              <View style={[styles.badge, { backgroundColor: tone.bg }]}>
                <Text style={{ color: tone.fg, fontWeight: '800' }}>{courseMark(course?.name ?? item.title, item.course_label ?? '')}</Text>
              </View>
              <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.projectTitle}>{item.title}</Text>
              <Text style={styles.meta}>
                {item.course_label ? `${item.course_label} · ` : ''}due {formatDue(item.deadline)}
                {item.owner_id === meId ? ' · you own this' : ''}
              </Text>
              <View style={styles.bar}><View style={[styles.barFill, { width: `${prog.pct}%` }]} /></View>
              <Text style={styles.meta}>{prog.done} of {prog.total} tasks done ({prog.pct}%)</Text>
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  form: { gap: 10, marginBottom: 16, backgroundColor: card, borderRadius: 24, padding: 16, boxShadow: cardShadow },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: { backgroundColor: '#f4f1ea', borderRadius: 16, padding: 14, fontSize: 16, color: ink },
  button: { backgroundColor: coral, borderRadius: 999, padding: 14, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '700' },
  error: { color: '#b00020' },
  meta: { color: muted },
  empty: { color: muted, textAlign: 'center', marginTop: 24, backgroundColor: card, borderRadius: 18, padding: 24 },
  row: {
    flexDirection: 'row', gap: 12, alignItems: 'center',
    backgroundColor: card, borderRadius: 18, padding: 14, marginBottom: 10, boxShadow: cardShadow,
  },
  badge: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  projectTitle: { fontWeight: '800', fontSize: 16, color: ink },
  bar: { height: 8, borderRadius: 4, backgroundColor: '#ece7de', overflow: 'hidden' },
  barFill: { height: 8, backgroundColor: '#7dce6a' },
});
