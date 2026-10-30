import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { supabase } from '../lib/supabase';
import { Course } from '../lib/types';

export default function CoursesScreen() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('courses')
      .select('id, code, name')
      .order('code');
    if (error) setError(error.message);
    else setCourses(data ?? []);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function add() {
    setError(null);
    if (!code.trim() || !name.trim()) {
      setError('Enter a course code and name.');
      return;
    }
    const { error } = await supabase.from('courses').insert({ code: code.trim(), name: name.trim() });
    if (error) { setError(error.message); return; }
    setCode('');
    setName('');
    load();
  }

  return (
    <View style={styles.container}>
      <View style={styles.form}>
        <TextInput style={styles.input} placeholder="Code (CS 488)" value={code} onChangeText={setCode} />
        <TextInput style={styles.input} placeholder="Course name" value={name} onChangeText={setName} />
        <Pressable style={styles.button} onPress={add}>
          <Text style={styles.buttonText}>Add course</Text>
        </Pressable>
        {error && <Text style={styles.error}>{error}</Text>}
      </View>
      <FlatList
        data={courses}
        keyExtractor={(c) => c.id}
        ListEmptyComponent={<Text style={styles.empty}>No courses yet.</Text>}
        renderItem={({ item }) => (
          <View style={styles.row}>
            <Text style={styles.code}>{item.code}</Text>
            <Text>{item.name}</Text>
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
  error: { color: '#b00020' },
  empty: { color: '#666', textAlign: 'center', marginTop: 24 },
  row: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#eee' },
  code: { fontWeight: '700' },
});
