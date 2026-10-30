import { FunctionsHttpError } from '@supabase/supabase-js';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { supabase } from '../lib/supabase';
import { Item } from '../lib/types';

type Session = {
  id: string;
  exam_id: string;
  topic: string;
  starts_at: string;
  duration_minutes: number;
  done: boolean;
};

const MESSAGES: Record<string, string> = {
  NoUpcomingExams: 'No upcoming exams selected. Add an exam first.',
  PlanGenerationFailed: 'The AI did not return a valid plan. Try again.',
  LlmNotConfigured: 'The AI service is not set up yet.',
};

export default function PlanScreen() {
  const [exams, setExams] = useState<Item[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [hours, setHours] = useState('');
  const [startHour, setStartHour] = useState('8');
  const [endHour, setEndHour] = useState('22');
  const [topics, setTopics] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [e, s] = await Promise.all([
      supabase.from('items').select('id, course_id, type, title, due_at, done')
        .eq('type', 'exam').eq('done', false).gt('due_at', new Date().toISOString()).order('due_at'),
      supabase.from('study_sessions').select('id, exam_id, topic, starts_at, duration_minutes, done')
        .order('starts_at'),
    ]);
    if (e.error || s.error) { setError((e.error ?? s.error)!.message); return; }
    setExams(e.data ?? []);
    setSessions(s.data ?? []);
  }, []);

  useEffect(() => { load(); }, [load]);

  const toggleExam = (id: string) =>
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  async function generate() {
    setError(null);
    const weekly = Number(hours);
    if (selected.length === 0) return setError('Select at least one exam.');
    if (!(weekly > 0) || weekly > 80) return setError('Weekly hours must be between 1 and 80.');
    const start = Number(startHour);
    const end = Number(endHour);
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 24 || end - start < 2) {
      return setError('Study window must be whole hours, at least 2 hours long (e.g. 8 to 22).');
    }
    setBusy(true);
    const { error: fnError } = await supabase.functions.invoke('generate-plan', {
      body: {
        exam_ids: selected,
        weekly_hours: weekly,
        tz_offset_minutes: new Date().getTimezoneOffset(),
        day_start_hour: start,
        day_end_hour: end,
        topics,
      },
    });
    if (fnError) {
      let code = fnError.message;
      if (fnError instanceof FunctionsHttpError) {
        code = (await fnError.context.json().catch(() => null))?.error ?? code;
      }
      setError(MESSAGES[code] ?? code);
    } else {
      await load();
    }
    setBusy(false);
  }

  async function toggleSession(s: Session) {
    const { error } = await supabase.from('study_sessions').update({ done: !s.done }).eq('id', s.id);
    if (error) setError(error.message);
    else load();
  }

  const titleOf = (id: string) => exams.find((e) => e.id === id)?.title ?? 'Exam';

  return (
    <View style={styles.container}>
      <View style={styles.form}>
        <Text style={styles.label}>Exams to plan for</Text>
        <View style={styles.chips}>
          {exams.length === 0 && <Text style={styles.meta}>No upcoming exams. Add one in Upcoming.</Text>}
          {exams.map((e) => (
            <Pressable key={e.id} onPress={() => toggleExam(e.id)}
              style={[styles.chip, selected.includes(e.id) && styles.chipOn]}>
              <Text style={selected.includes(e.id) && styles.chipOnText}>
                {e.title} · {new Date(e.due_at).toLocaleDateString()}
              </Text>
            </Pressable>
          ))}
        </View>
        <TextInput style={styles.input} placeholder="Study hours per week" keyboardType="numeric"
          value={hours} onChangeText={setHours} />
        <View style={styles.window}>
          <Text>Study between</Text>
          <TextInput style={[styles.input, styles.hour]} keyboardType="numeric" value={startHour} onChangeText={setStartHour} />
          <Text>and</Text>
          <TextInput style={[styles.input, styles.hour]} keyboardType="numeric" value={endHour} onChangeText={setEndHour} />
          <Text>o'clock</Text>
        </View>
        <TextInput style={styles.input} placeholder="Topics (optional, e.g. recursion, graphs, sorting)"
          value={topics} onChangeText={setTopics} maxLength={500} />
        <Pressable style={[styles.button, busy && styles.disabled]} onPress={generate} disabled={busy}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Generate plan</Text>}
        </Pressable>
        {error && <Text style={styles.error}>{error}</Text>}
      </View>
      <FlatList
        data={sessions}
        keyExtractor={(s) => s.id}
        ListEmptyComponent={<Text style={styles.empty}>No study sessions yet.</Text>}
        renderItem={({ item }) => (
          <Pressable style={styles.row} onPress={() => toggleSession(item)}>
            <Text style={styles.check}>{item.done ? '☑' : '☐'}</Text>
            <View style={{ flex: 1 }}>
              <Text style={[styles.itemTitle, item.done && styles.done]}>{item.topic}</Text>
              <Text style={styles.meta}>
                {titleOf(item.exam_id)} · {new Date(item.starts_at).toLocaleString()} · {item.duration_minutes} min
              </Text>
            </View>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  form: { gap: 8, marginBottom: 16 },
  label: { fontWeight: '600' },
  window: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  hour: { width: 60, textAlign: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderWidth: 1, borderColor: '#ccc', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  chipOn: { backgroundColor: '#2563eb', borderColor: '#2563eb' },
  chipOnText: { color: '#fff' },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 10, fontSize: 16 },
  button: { backgroundColor: '#2563eb', borderRadius: 8, padding: 12, alignItems: 'center' },
  disabled: { opacity: 0.6 },
  buttonText: { color: '#fff', fontWeight: '600' },
  error: { color: '#b00020' },
  empty: { color: '#666', textAlign: 'center', marginTop: 24 },
  row: { flexDirection: 'row', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#eee' },
  check: { fontSize: 20 },
  itemTitle: { fontWeight: '600' },
  done: { textDecorationLine: 'line-through', color: '#888' },
  meta: { color: '#666' },
});
