import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { daysLeft, formatDue, parseDueDate } from '../lib/dates';
import { supabase } from '../lib/supabase';
import { Course, Item } from '../lib/types';

export default function UpcomingScreen() {
  const [items, setItems] = useState<Item[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [courseId, setCourseId] = useState<string | null>(null);
  const [type, setType] = useState<Item['type']>('exam');
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [i, c] = await Promise.all([
      supabase.from('items').select('id, course_id, type, title, due_at, done').order('due_at'),
      supabase.from('courses').select('id, code, name').order('code'),
    ]);
    if (i.error || c.error) { setError((i.error ?? c.error)!.message); return; }
    setItems(i.data ?? []);
    setCourses(c.data ?? []);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function add() {
    setError(null);
    const dueAt = parseDueDate(due);
    if (!courseId) return setError('Pick a course (add one in the Courses tab first).');
    if (!title.trim()) return setError('Enter a title.');
    if (!dueAt) return setError('Date must be a real date like 2026-12-15.');
    const { error } = await supabase
      .from('items')
      .insert({ course_id: courseId, type, title: title.trim(), due_at: dueAt.toISOString() });
    if (error) return setError(error.message);
    setTitle('');
    setDue('');
    load();
  }

  async function toggle(item: Item) {
    const { error } = await supabase.from('items').update({ done: !item.done }).eq('id', item.id);
    if (error) setError(error.message);
    else load();
  }

  const codeOf = (id: string) => courses.find((c) => c.id === id)?.code ?? '';
  // Open items first (soonest due), done items last.
  const sorted = [...items].sort(
    (a, b) => Number(a.done) - Number(b.done) || a.due_at.localeCompare(b.due_at),
  );

  return (
    <View style={styles.container}>
      <View style={styles.form}>
        <View style={styles.chips}>
          {courses.map((c) => (
            <Pressable key={c.id} onPress={() => setCourseId(c.id)}
              style={[styles.chip, courseId === c.id && styles.chipOn]}>
              <Text style={courseId === c.id && styles.chipOnText}>{c.code}</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.chips}>
          {(['exam', 'assignment'] as const).map((t) => (
            <Pressable key={t} onPress={() => setType(t)} style={[styles.chip, type === t && styles.chipOn]}>
              <Text style={type === t && styles.chipOnText}>{t}</Text>
            </Pressable>
          ))}
        </View>
        <TextInput style={styles.input} placeholder="Title" value={title} onChangeText={setTitle} />
        <TextInput style={styles.input} placeholder="Due date (YYYY-MM-DD)" value={due} onChangeText={setDue} />
        <Pressable style={styles.button} onPress={add}>
          <Text style={styles.buttonText}>Add</Text>
        </Pressable>
        {error && <Text style={styles.error}>{error}</Text>}
      </View>
      <FlatList
        data={sorted}
        keyExtractor={(i) => i.id}
        ListEmptyComponent={<Text style={styles.empty}>Nothing upcoming.</Text>}
        renderItem={({ item }) => {
          const left = daysLeft(item.due_at);
          const overdue = !item.done && left < 0;
          return (
            <Pressable style={styles.row} onPress={() => toggle(item)}>
              <Text style={styles.check}>{item.done ? '☑' : '☐'}</Text>
              <View style={{ flex: 1 }}>
                <Text style={[styles.itemTitle, item.done && styles.done]}>
                  {item.title} ({item.type})
                </Text>
                <Text style={overdue ? styles.error : styles.meta}>
                  {codeOf(item.course_id)} · {formatDue(item.due_at)}
                  {item.done ? '' : overdue ? ' · OVERDUE' : ` · ${left} day(s) left`}
                </Text>
              </View>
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
  empty: { color: '#666', textAlign: 'center', marginTop: 24 },
  row: { flexDirection: 'row', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#eee' },
  check: { fontSize: 20 },
  itemTitle: { fontWeight: '600' },
  done: { textDecorationLine: 'line-through', color: '#888' },
  meta: { color: '#666' },
});
