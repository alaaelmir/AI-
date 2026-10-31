import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { formatDue, parseDueDate } from '../lib/dates';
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
          {courses.map((c) => (
            <Pressable key={c.id} onPress={() => setCourseId(courseId === c.id ? null : c.id)}
              style={[styles.chip, courseId === c.id && styles.chipOn]}>
              <Text style={courseId === c.id && styles.chipOnText}>{c.code}</Text>
            </Pressable>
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
          return (
            <Pressable style={styles.row} onPress={() => setOpenId(item.id)}>
              <Text style={styles.projectTitle}>{item.title}</Text>
              <Text style={styles.meta}>
                {item.course_label ? `${item.course_label} · ` : ''}due {formatDue(item.deadline)}
                {item.owner_id === meId ? ' · you own this' : ''}
              </Text>
              <View style={styles.bar}><View style={[styles.barFill, { width: `${prog.pct}%` }]} /></View>
              <Text style={styles.meta}>{prog.done} of {prog.total} tasks done ({prog.pct}%)</Text>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  form: { gap: 8, marginBottom: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderWidth: 1, borderColor: '#ccc', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  chipOn: { backgroundColor: '#2563eb', borderColor: '#2563eb' },
  chipOnText: { color: '#fff' },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 10, fontSize: 16 },
  button: { backgroundColor: '#2563eb', borderRadius: 8, padding: 12, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '600' },
  error: { color: '#b00020' },
  meta: { color: '#666' },
  empty: { color: '#666', textAlign: 'center', marginTop: 24 },
  row: { gap: 4, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#eee' },
  projectTitle: { fontWeight: '700', fontSize: 16 },
  bar: { height: 8, borderRadius: 4, backgroundColor: '#e5e7eb', overflow: 'hidden' },
  barFill: { height: 8, backgroundColor: '#2563eb' },
});
