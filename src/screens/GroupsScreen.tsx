import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Loading, useFirstLoad, useSubmit } from '../components/Busy';
import { Field, FoldingForm } from '../components/Form';
import CourseChip from '../components/CourseChip';
import StudyRooms from '../components/StudyRooms';
import { formatDue, parseDueDate } from '../lib/dates';
import { courseMark } from '../lib/design';
import { chipTone } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import type { Colors } from '../lib/theme';
import { progress } from '../lib/projects';
import { supabase } from '../lib/supabase';
import { COURSE_COLUMNS, Course, PROJECT_COLUMNS, Project, Task } from '../lib/types';
import ProjectScreen from './ProjectScreen';

// Group projects, and study rooms (#123): both are about working with classmates.
export default function GroupsScreen() {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  const [section, setSection] = useState<'projects' | 'rooms'>('projects');
  return (
    <View style={styles.container}>
      <View accessibilityRole="tablist" style={styles.sections}>
        {(['projects', 'rooms'] as const).map((id) => (
          <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: section === id }}
            onPress={() => setSection(id)} style={[styles.section, section === id && styles.sectionOn]}>
            <Text style={[styles.sectionText, section === id && styles.sectionTextOn]}>{id === 'projects' ? 'Projects' : 'Study rooms'}</Text>
          </Pressable>
        ))}
      </View>
      {section === 'projects' ? <Projects /> : <StudyRooms />}
    </View>
  );
}

function Projects() {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  const [meId, setMeId] = useState('');
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Pick<Task, 'project_id' | 'status'>[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [deadline, setDeadline] = useState('');
  const [courseId, setCourseId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const load = useCallback(async () => {
    const [u, p, t, c] = await Promise.all([
      supabase.auth.getUser(),
      supabase.from('group_projects').select(PROJECT_COLUMNS).order('deadline'),
      supabase.from('tasks').select('project_id, status'),
      supabase.from('courses').select(COURSE_COLUMNS).eq('archived', false).order('code'),
    ]);
    const failed = p.error ?? t.error ?? c.error;
    if (failed) { setError(failed.message); return; }
    setMeId(u.data.user?.id ?? '');
    setProjects((p.data ?? []) as Project[]);
    setTasks((t.data ?? []) as Pick<Task, 'project_id' | 'status'>[]);
    setCourses(c.data ?? []);
  }, []);

  const loaded = useFirstLoad(load);
  const [creating, submitCreate] = useSubmit();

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
    setFormOpen(false);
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
      <FoldingForm open={formOpen || (loaded && projects.length === 0)} onToggle={setFormOpen} openLabel="New project" title="New group project">
        <Field label="Project title" placeholder="e.g. Database design report" value={title} onChangeText={setTitle} maxLength={200} />
        <Field label="Deadline" placeholder="2026-12-15" value={deadline} onChangeText={setDeadline} hint="Format: YYYY-MM-DD" />
        <Text style={styles.label}>Course (optional)</Text>
        <View style={styles.chips}>
          {courses.map((c, index) => (
            <CourseChip key={c.id} code={c.code} name={c.name} index={index} selected={courseId === c.id} onPress={() => setCourseId(courseId === c.id ? null : c.id)} />
          ))}
        </View>
        <Pressable accessibilityRole="button" style={[styles.button, creating && styles.disabled]} disabled={creating} onPress={() => submitCreate(create)}>
          <Text style={styles.buttonText}>{creating ? 'Creating…' : 'Create project'}</Text>
        </Pressable>
        {error && <Text style={styles.error}>{error}</Text>}
      </FoldingForm>
      <FlatList
        data={projects}
        keyExtractor={(p) => p.id}
        ListEmptyComponent={loaded ? <Text style={styles.empty}>No group projects yet.</Text> : <Loading />}
        renderItem={({ item }) => {
          const prog = progress(tasks.filter((t) => t.project_id === item.id));
          const course = courses.find((c) => c.code === item.course_label);
          const tone = chipTone(c, Math.max(0, courses.findIndex((c) => c.id === course?.id)));
          return (
            <Pressable accessibilityRole="button" style={styles.row} onPress={() => setOpenId(item.id)}>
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

function makeStyles(c: Colors) {
  return StyleSheet.create({
  container: { flex: 1 },
  sections: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  section: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 999, backgroundColor: c.card },
  sectionOn: { backgroundColor: c.ink },
  sectionText: { color: c.ink, fontWeight: '700' },
  sectionTextOn: { color: c.onAccent },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  label: { color: c.ink, fontWeight: '700', fontSize: 13 },
  button: { backgroundColor: c.coral, borderRadius: 999, padding: 14, alignItems: 'center' },
  disabled: { opacity: 0.6 },
  buttonText: { color: c.onAccent, fontWeight: '700' },
  error: { color: c.danger },
  meta: { color: c.muted },
  empty: { color: c.muted, textAlign: 'center', marginTop: 24, backgroundColor: c.card, borderRadius: 18, padding: 24 },
  row: {
    flexDirection: 'row', gap: 12, alignItems: 'center',
    backgroundColor: c.card, borderRadius: 18, padding: 14, marginBottom: 10, boxShadow: c.shadow,
  },
  badge: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  projectTitle: { fontWeight: '800', fontSize: 16, color: c.ink },
  bar: { height: 8, borderRadius: 4, backgroundColor: c.line, overflow: 'hidden' },
  barFill: { height: 8, backgroundColor: c.green },
  });
}
