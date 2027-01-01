import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Loading, useFirstLoad, useSubmit } from '../components/Busy';
import { Field, FoldingForm } from '../components/Form';
import { courseMark, tap } from '../lib/design';
import { chipTone } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import type { Colors } from '../lib/theme';
import { supabase } from '../lib/supabase';
import { COURSE_COLUMNS, Course } from '../lib/types';
import CourseScreen from './CourseScreen';

export default function CoursesScreen() {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  const [courses, setCourses] = useState<Course[]>([]);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [professor, setProfessor] = useState('');
  const [semester, setSemester] = useState('');
  const [description, setDescription] = useState('');
  const [syllabus, setSyllabus] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [archiveId, setArchiveId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('courses')
      .select(COURSE_COLUMNS)
      .order('code');
    if (error) setError('Could not load your courses. Check your connection and try again.');
    else { setError(null); setCourses(data ?? []); }
  }, []);

  const loaded = useFirstLoad(load);
  const [saving, submitSave] = useSubmit();

  function reset() {
    setEditingId(null);
    setCode('');
    setName('');
    setProfessor('');
    setSemester('');
    setDescription('');
    setSyllabus('');
    setFormOpen(false);
  }

  async function save() {
    setError(null);
    if (!code.trim() || !name.trim()) {
      setError('Enter a course code and name.');
      return;
    }
    const fields = {
      code: code.trim(),
      name: name.trim(),
      professor: professor.trim() || null,
      semester: semester.trim() || null,
      description: description.trim() || null,
      syllabus: syllabus.trim() || null,
    };
    const { error } = editingId
      ? await supabase.from('courses').update(fields).eq('id', editingId)
      : await supabase.from('courses').insert(fields);
    if (error) { setError(error.message); return; }
    reset();
    load();
  }

  async function setArchived(c: Course, archived: boolean) {
    setArchiveId(null);
    const { error } = await supabase.from('courses').update({ archived }).eq('id', c.id);
    if (error) setError(error.message);
    else load();
  }

  function edit(c: Course) {
    setEditingId(c.id);
    setCode(c.code);
    setName(c.name);
    setProfessor(c.professor ?? '');
    setSemester(c.semester ?? '');
    setDescription(c.description ?? '');
    setSyllabus(c.syllabus ?? '');
    setFormOpen(true);
  }

  const shown = courses.filter((c) => showArchived || !c.archived);
  const opened = courses.find((c) => c.id === openId);
  if (opened) {
    return (
      <CourseScreen
        course={opened}
        index={courses.findIndex((c) => c.id === opened.id)}
        onBack={() => setOpenId(null)}
        onEdit={() => { setOpenId(null); edit(opened); }}
      />
    );
  }

  return (
    <View style={styles.container}>
      <FoldingForm
        open={formOpen || (loaded && courses.length === 0)}
        onToggle={(next) => (next ? setFormOpen(true) : reset())}
        openLabel="New course"
        title={editingId ? 'Edit course' : 'New course'}
      >
        <View style={styles.pair}>
          <Field style={styles.half} label="Course code" placeholder="CS 488" value={code} onChangeText={setCode} />
          <Field style={styles.half} label="Course name" placeholder="Algorithms" value={name} onChangeText={setName} />
        </View>
        <Field label="Professor" placeholder="Dr. Jane Smith" value={professor} onChangeText={setProfessor} maxLength={120} />
        <Field label="Semester" placeholder="Fall 2026" hint="Optional" value={semester} onChangeText={setSemester} maxLength={40} />
        <Field label="Description" placeholder="What the course covers, room, office hours..." value={description}
          onChangeText={setDescription} maxLength={1000} multiline hint="Optional" />
        <Field label="Syllabus" placeholder="Type or paste the course syllabus" value={syllabus}
          onChangeText={setSyllabus} maxLength={4000} multiline hint="Optional, up to 4000 characters. Longer text is cut off." />
        <Pressable accessibilityRole="button" style={[styles.button, saving && styles.disabled]} disabled={saving} onPress={() => submitSave(save)}>
          <Text style={styles.buttonText}>{saving ? 'Saving…' : editingId ? 'Save course' : 'Add course'}</Text>
        </Pressable>
        {editingId && (
          <Pressable accessibilityRole="button" onPress={reset} style={tap}><Text style={styles.link}>Cancel edit</Text></Pressable>
        )}
      </FoldingForm>
      {error && <Text style={styles.error}>{error}</Text>}
      <Pressable accessibilityRole="button" onPress={() => setShowArchived(!showArchived)} style={[styles.toggle, tap]}>
        <Text style={styles.link}>{showArchived ? 'Hide archived' : 'Show archived'}</Text>
      </Pressable>
      <FlatList
        data={shown}
        scrollEventThrottle={100}
        onScroll={(e) => {
          if (formOpen && !editingId && e.nativeEvent.contentOffset.y > 24) setFormOpen(false);
        }}
        keyExtractor={(c) => c.id}
        ListEmptyComponent={loaded ? <Text style={styles.empty}>No courses yet.</Text> : <Loading />}
        renderItem={({ item }) => {
          const tone = chipTone(c, courses.findIndex((c) => c.id === item.id));
          return (
            <View style={styles.row}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Open ${item.name}`}
              onPress={() => setOpenId(item.id)} style={styles.rowMain}>
              <View style={[styles.badge, { backgroundColor: item.archived ? c.line : tone.bg }]}>
                <Text style={[styles.badgeText, { color: item.archived ? c.muted : tone.fg }]}>{courseMark(item.name, item.code)}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.code, { color: tone.fg }, item.archived && styles.archived]}>{item.code}{item.semester ? ` · ${item.semester}` : ''}</Text>
                <Text style={[styles.name, item.archived && styles.archived]}>{item.name}{item.archived ? ' (archived)' : ''}</Text>
                {item.professor ? <Text style={styles.meta}>{item.professor}</Text> : null}
                {item.description ? <Text style={styles.meta} numberOfLines={2}>{item.description}</Text> : null}
              </View>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${item.name}`} onPress={() => edit(item)} style={tap}>
              <Text style={styles.link}>Edit</Text>
            </Pressable>
            {item.archived ? (
              <Pressable accessibilityRole="button" accessibilityLabel={`Restore ${item.name}`} onPress={() => setArchived(item, false)} style={tap}>
                <Text style={styles.link}>Restore</Text>
              </Pressable>
            ) : archiveId === item.id ? (
              <>
                <Pressable accessibilityRole="button" accessibilityLabel={`Confirm archive ${item.name}`} onPress={() => setArchived(item, true)} style={tap}>
                  <Text style={styles.danger}>Confirm archive</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Cancel archive" onPress={() => setArchiveId(null)} style={tap}>
                  <Text style={styles.link}>Cancel</Text>
                </Pressable>
              </>
            ) : (
              <Pressable accessibilityRole="button" accessibilityLabel={`Archive ${item.name}`} onPress={() => setArchiveId(item.id)} style={tap}>
                <Text style={styles.link}>Archive</Text>
              </Pressable>
            )}
            </View>
          );
        }}
      />
    </View>
  );
}

function makeStyles(c: Colors) {
  return StyleSheet.create({
  container: { flex: 1 },
  toggle: { marginBottom: 10 },
  pair: { flexDirection: 'row', gap: 10 },
  half: { flex: 1 },
  meta: { color: c.muted, fontSize: 13, marginTop: 2 },
  button: { backgroundColor: c.coral, borderRadius: 999, padding: 14, alignItems: 'center' },
  disabled: { opacity: 0.6 },
  buttonText: { color: c.onAccent, fontWeight: '700' },
  link: { color: c.coral, fontWeight: '700' },
  error: { color: c.danger },
  empty: { color: c.muted, textAlign: 'center', marginTop: 24 },
  row: {
    flexDirection: 'row', gap: 12, alignItems: 'center',
    backgroundColor: c.card, borderRadius: 18, padding: 14, marginBottom: 10, boxShadow: c.shadow,
  },
  rowMain: { flex: 1, flexDirection: 'row', gap: 12, alignItems: 'center' },
  danger: { color: c.danger, fontWeight: '700' },
  badge: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontWeight: '800' },
  code: { fontWeight: '800' },
  name: { color: c.ink, fontWeight: '600' },
  archived: { color: c.muted },
  });
}
