import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { daysLeft, formatDue, parseDueDate } from '../lib/dates';
import { supabase } from '../lib/supabase';
import { Course, ITEM_COLUMNS, Item } from '../lib/types';

// Empty string -> null; otherwise a number in [min, max], else undefined (invalid).
function optionalNumber(text: string, min: number, max: number): number | null | undefined {
  if (text.trim() === '') return null;
  const n = Number(text);
  return Number.isFinite(n) && n >= min && n <= max ? n : undefined;
}

function toDateInput(dueAt: string): string {
  const d = new Date(dueAt);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export default function UpcomingScreen() {
  const [items, setItems] = useState<Item[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [courseId, setCourseId] = useState<string | null>(null);
  const [type, setType] = useState<Item['type']>('exam');
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const [estHours, setEstHours] = useState('');
  const [weight, setWeight] = useState('');
  const [duration, setDuration] = useState('');
  const [topics, setTopics] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [logId, setLogId] = useState<string | null>(null);
  const [logText, setLogText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [i, c] = await Promise.all([
      supabase.from('items').select(ITEM_COLUMNS).order('due_at'),
      supabase.from('courses').select('id, code, name, archived').order('code'),
    ]);
    if (i.error || c.error) { setError((i.error ?? c.error)!.message); return; }
    setItems((i.data ?? []) as Item[]);
    setCourses(c.data ?? []);
  }, []);

  useEffect(() => { load(); }, [load]);

  function reset() {
    setEditingId(null);
    setTitle('');
    setDue('');
    setEstHours('');
    setWeight('');
    setDuration('');
    setTopics('');
  }

  async function save() {
    setError(null);
    const dueAt = parseDueDate(due);
    if (!courseId) return setError('Pick a course (add one in the Courses tab first).');
    if (!title.trim()) return setError('Enter a title.');
    if (!dueAt) return setError('Date must be a real date like 2026-12-15.');
    const est = optionalNumber(estHours, 0, 500);
    const wt = optionalNumber(weight, 0, 100);
    const dur = optionalNumber(duration, 1, 720);
    if (type === 'assignment' && est === undefined) return setError('Estimated hours must be 0 to 500.');
    if (type === 'assignment' && wt === undefined) return setError('Weight must be 0 to 100.');
    if (type === 'exam' && (dur === undefined || (dur !== null && !Number.isInteger(dur)))) {
      return setError('Duration must be whole minutes, 1 to 720.');
    }
    if (type === 'exam' && topics.length > 500) return setError('Topics are limited to 500 characters.');
    const fields = {
      course_id: courseId,
      type,
      title: title.trim(),
      due_at: dueAt.toISOString(),
      est_hours: type === 'assignment' ? est : null,
      weight: type === 'assignment' ? wt : null,
      duration_min: type === 'exam' ? dur : null,
      topics: type === 'exam' ? topics.trim() || null : null,
    };
    const { error } = editingId
      ? await supabase.from('items').update(fields).eq('id', editingId)
      : await supabase.from('items').insert(fields);
    if (error) return setError(error.message);
    reset();
    load();
  }

  function edit(item: Item) {
    setEditingId(item.id);
    setCourseId(item.course_id);
    setType(item.type);
    setTitle(item.title);
    setDue(toDateInput(item.due_at));
    setEstHours(item.est_hours?.toString() ?? '');
    setWeight(item.weight?.toString() ?? '');
    setDuration(item.duration_min?.toString() ?? '');
    setTopics(item.topics ?? '');
  }

  async function toggle(item: Item) {
    const { error } = await supabase.from('items').update({ done: !item.done }).eq('id', item.id);
    if (error) setError(error.message);
    else load();
  }

  async function remove(id: string) {
    setDeleteId(null);
    if (editingId === id) reset();
    const { error } = await supabase.from('items').delete().eq('id', id);
    if (error) setError(error.message);
    else load();
  }

  async function logHours(item: Item) {
    const h = Number(logText);
    if (!(h > 0) || h > 24) return setError('Hours worked must be more than 0 and at most 24.');
    const { error } = await supabase
      .from('items')
      .update({ hours_logged: Math.round((item.hours_logged + h) * 10) / 10 })
      .eq('id', item.id);
    if (error) return setError(error.message);
    setError(null);
    setLogId(null);
    setLogText('');
    load();
  }

  const liveCourses = courses.filter((c) => !c.archived);
  const liveIds = new Set(liveCourses.map((c) => c.id));
  const codeOf = (id: string) => courses.find((c) => c.id === id)?.code ?? '';
  // Open items first (soonest due), done items last. Archived courses are hidden.
  const sorted = items
    .filter((i) => liveIds.has(i.course_id))
    .sort((a, b) => Number(a.done) - Number(b.done) || a.due_at.localeCompare(b.due_at));

  return (
    <View style={styles.container}>
      <View style={styles.form}>
        <View style={styles.chips}>
          {liveCourses.map((c) => (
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
        {type === 'assignment' ? (
          <View style={styles.chips}>
            <TextInput style={[styles.input, styles.half]} placeholder="Est. hours" keyboardType="numeric"
              value={estHours} onChangeText={setEstHours} />
            <TextInput style={[styles.input, styles.half]} placeholder="Weight %" keyboardType="numeric"
              value={weight} onChangeText={setWeight} />
          </View>
        ) : (
          <View style={styles.chips}>
            <TextInput style={[styles.input, styles.half]} placeholder="Duration (min)" keyboardType="numeric"
              value={duration} onChangeText={setDuration} />
            <TextInput style={[styles.input, styles.half]} placeholder="Topics (optional)" maxLength={500}
              value={topics} onChangeText={setTopics} />
          </View>
        )}
        <Pressable style={styles.button} onPress={save}>
          <Text style={styles.buttonText}>{editingId ? 'Save changes' : 'Add'}</Text>
        </Pressable>
        {editingId && <Pressable onPress={reset}><Text style={styles.link}>Cancel edit</Text></Pressable>}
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
            <View style={styles.row}>
              <Pressable onPress={() => toggle(item)}>
                <Text style={styles.check}>{item.done ? '☑' : '☐'}</Text>
              </Pressable>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[styles.itemTitle, item.done && styles.done]}>
                  {item.title} ({item.type})
                </Text>
                <Text style={overdue ? styles.error : styles.meta}>
                  {codeOf(item.course_id)} · {formatDue(item.due_at)}
                  {item.done ? '' : overdue ? ' · OVERDUE' : ` · ${left} day(s) left`}
                </Text>
                {item.type === 'assignment' && (
                  <Text style={styles.meta}>
                    {item.hours_logged}h logged{item.est_hours != null ? ` of ${item.est_hours}h` : ''}
                    {item.weight != null ? ` · ${item.weight}%` : ''}
                  </Text>
                )}
                {item.type === 'exam' && (item.duration_min != null || item.topics) && (
                  <Text style={styles.meta}>
                    {item.duration_min != null ? `${item.duration_min} min` : ''}
                    {item.duration_min != null && item.topics ? ' · ' : ''}{item.topics ?? ''}
                  </Text>
                )}
                <View style={styles.actions}>
                  <Pressable onPress={() => edit(item)}><Text style={styles.link}>Edit</Text></Pressable>
                  {item.type === 'assignment' && (
                    <Pressable onPress={() => { setLogId(logId === item.id ? null : item.id); setLogText(''); }}>
                      <Text style={styles.link}>Log hours</Text>
                    </Pressable>
                  )}
                  {deleteId === item.id ? (
                    <>
                      <Pressable onPress={() => remove(item.id)}><Text style={styles.error}>Confirm delete</Text></Pressable>
                      <Pressable onPress={() => setDeleteId(null)}><Text style={styles.link}>Cancel</Text></Pressable>
                    </>
                  ) : (
                    <Pressable onPress={() => setDeleteId(item.id)}><Text style={styles.error}>Delete</Text></Pressable>
                  )}
                </View>
                {logId === item.id && (
                  <View style={styles.actions}>
                    <TextInput style={[styles.input, styles.half]} placeholder="Hours worked" keyboardType="numeric"
                      value={logText} onChangeText={setLogText} />
                    <Pressable style={styles.button} onPress={() => logHours(item)}>
                      <Text style={styles.buttonText}>Add</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            </View>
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
  half: { flex: 1, minWidth: 120 },
  button: { backgroundColor: '#2563eb', borderRadius: 8, padding: 12, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '600' },
  link: { color: '#2563eb' },
  error: { color: '#b00020' },
  empty: { color: '#666', textAlign: 'center', marginTop: 24 },
  row: { flexDirection: 'row', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#eee' },
  actions: { flexDirection: 'row', gap: 14, alignItems: 'center', marginTop: 4 },
  check: { fontSize: 20 },
  itemTitle: { fontWeight: '600' },
  done: { textDecorationLine: 'line-through', color: '#888' },
  meta: { color: '#666' },
});
