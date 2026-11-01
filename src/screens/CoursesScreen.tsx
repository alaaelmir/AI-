import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { card, cardShadow, chipTone, coral, courseMark, ink, muted } from '../lib/design';
import { supabase } from '../lib/supabase';
import { Course } from '../lib/types';

export default function CoursesScreen() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('courses')
      .select('id, code, name, archived')
      .order('code');
    if (error) setError(error.message);
    else setCourses(data ?? []);
  }, []);

  useEffect(() => { load(); }, [load]);

  function reset() {
    setEditingId(null);
    setCode('');
    setName('');
  }

  async function save() {
    setError(null);
    if (!code.trim() || !name.trim()) {
      setError('Enter a course code and name.');
      return;
    }
    const fields = { code: code.trim(), name: name.trim() };
    const { error } = editingId
      ? await supabase.from('courses').update(fields).eq('id', editingId)
      : await supabase.from('courses').insert(fields);
    if (error) { setError(error.message); return; }
    reset();
    load();
  }

  async function setArchived(c: Course, archived: boolean) {
    const { error } = await supabase.from('courses').update({ archived }).eq('id', c.id);
    if (error) setError(error.message);
    else load();
  }

  function edit(c: Course) {
    setEditingId(c.id);
    setCode(c.code);
    setName(c.name);
  }

  const shown = courses.filter((c) => showArchived || !c.archived);

  return (
    <View style={styles.container}>
      <View style={styles.form}>
        <TextInput style={styles.input} placeholder="Code (CS 488)" value={code} onChangeText={setCode} />
        <TextInput style={styles.input} placeholder="Course name" value={name} onChangeText={setName} />
        <Pressable style={styles.button} onPress={save}>
          <Text style={styles.buttonText}>{editingId ? 'Save course' : 'Add course'}</Text>
        </Pressable>
        {editingId && (
          <Pressable onPress={reset}><Text style={styles.link}>Cancel edit</Text></Pressable>
        )}
        {error && <Text style={styles.error}>{error}</Text>}
        <Pressable onPress={() => setShowArchived(!showArchived)}>
          <Text style={styles.link}>{showArchived ? 'Hide archived' : 'Show archived'}</Text>
        </Pressable>
      </View>
      <FlatList
        data={shown}
        keyExtractor={(c) => c.id}
        ListEmptyComponent={<Text style={styles.empty}>No courses yet.</Text>}
        renderItem={({ item }) => {
          const tone = chipTone(courses.findIndex((c) => c.id === item.id));
          return (
            <View style={styles.row}>
              <View style={[styles.badge, { backgroundColor: item.archived ? '#ece7de' : tone.bg }]}>
                <Text style={[styles.badgeText, { color: item.archived ? muted : tone.fg }]}>{courseMark(item.name, item.code)}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.code, { color: tone.fg }, item.archived && styles.archived]}>{item.code}</Text>
                <Text style={[styles.name, item.archived && styles.archived]}>{item.name}{item.archived ? ' (archived)' : ''}</Text>
              </View>
              <Pressable onPress={() => edit(item)}><Text style={styles.link}>Edit</Text></Pressable>
              <Pressable onPress={() => setArchived(item, !item.archived)}>
                <Text style={styles.link}>{item.archived ? 'Restore' : 'Archive'}</Text>
              </Pressable>
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  form: { gap: 10, marginBottom: 16, backgroundColor: card, borderRadius: 24, padding: 16, boxShadow: cardShadow },
  input: { backgroundColor: '#f4f1ea', borderRadius: 16, padding: 14, fontSize: 16, color: ink },
  button: { backgroundColor: coral, borderRadius: 999, padding: 14, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '700' },
  link: { color: coral, fontWeight: '700' },
  error: { color: '#b00020' },
  empty: { color: muted, textAlign: 'center', marginTop: 24 },
  row: {
    flexDirection: 'row', gap: 12, alignItems: 'center',
    backgroundColor: card, borderRadius: 18, padding: 14, marginBottom: 10, boxShadow: cardShadow,
  },
  badge: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontWeight: '800' },
  code: { fontWeight: '800' },
  name: { color: ink, fontWeight: '600' },
  archived: { color: muted },
});
