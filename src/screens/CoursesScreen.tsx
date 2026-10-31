import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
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
        renderItem={({ item }) => (
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.code, item.archived && styles.archived]}>{item.code}</Text>
              <Text style={item.archived && styles.archived}>{item.name}{item.archived ? ' (archived)' : ''}</Text>
            </View>
            <Pressable onPress={() => edit(item)}><Text style={styles.link}>Edit</Text></Pressable>
            <Pressable onPress={() => setArchived(item, !item.archived)}>
              <Text style={styles.link}>{item.archived ? 'Restore' : 'Archive'}</Text>
            </Pressable>
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  form: { gap: 8, marginBottom: 16 },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 10, fontSize: 16 },
  button: { backgroundColor: '#2563eb', borderRadius: 8, padding: 12, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '600' },
  link: { color: '#2563eb' },
  error: { color: '#b00020' },
  empty: { color: '#666', textAlign: 'center', marginTop: 24 },
  row: { flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#eee' },
  code: { fontWeight: '700' },
  archived: { color: '#888' },
});
