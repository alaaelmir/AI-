import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Field } from './Form';
import { tap } from '../lib/design';
import { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import { supabase } from '../lib/supabase';
import { Item } from '../lib/types';
import { BUSY_MESSAGE } from '../lib/provider';

type Draft = { title: string; due: string };

export default function AssignmentSteps({ item }: { item: Item }) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [open, setOpen] = useState(false);
  const [description, setDescription] = useState(item.topics ?? item.title);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [saved, setSaved] = useState<{ id: string; title: string; due_at: string; done: boolean }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dueDay = item.due_at.slice(0, 10);

  const load = async () => {
    const { data } = await supabase.from('assignment_subtasks').select('id, title, due_at, done').eq('item_id', item.id).order('position');
    setSaved(data ?? []);
  };

  const propose = async () => {
    setBusy(true); setError(null);
    const { data, error: fnError } = await supabase.functions.invoke('suggest-subtasks', {
      body: { item_id: item.id, description },
    });
    setBusy(false);
    if (fnError || !Array.isArray(data?.steps)) {
      const code = await fnError?.context?.json?.().then((b: { error?: string }) => b.error, () => undefined);
      setError(code === 'ProviderBusy' ? BUSY_MESSAGE
        : code === 'PastDue' ? 'The deadline has passed, so no step can be dated before it.'
          : 'Could not propose steps. Try again.');
      return;
    }
    setDrafts(data.steps.map((s: { title: string; due_date: string }) => ({ title: s.title, due: s.due_date })));
  };

  const save = async () => {
    if (drafts.some((d) => !d.title.trim() || d.due > dueDay)) { setError('Each step needs a title and a date on or before the assignment.'); return; }
    setBusy(true); setError(null);
    await supabase.from('assignment_subtasks').delete().eq('item_id', item.id);
    const { error: saveErr } = await supabase.from('assignment_subtasks').insert(
      drafts.map((d, i) => ({ item_id: item.id, title: d.title.trim(), due_at: `${d.due}T12:00:00Z`, position: i + 1 })),
    );
    setBusy(false);
    if (saveErr) { setError(saveErr.message); return; }
    setDrafts([]);
    await load();
  };

  if (!open) {
    return (
      <Pressable accessibilityRole="button" style={tap} onPress={() => { setOpen(true); load(); }}>
        <Text style={styles.link}>Break into steps</Text>
      </Pressable>
    );
  }

  return (
    <View style={styles.box}>
      <Field label={`Description for ${item.title}`} value={description} onChangeText={setDescription} multiline />
      {saved.map((s) => <Text key={s.id} style={styles.meta}>{s.done ? 'Done: ' : ''}{s.title} · {s.due_at.slice(0, 10)}</Text>)}
      {drafts.map((d, i) => (
        <View key={i} style={styles.row}>
          <Field label={`Step ${i + 1}`} value={d.title} onChangeText={(title) => setDrafts((cur) => cur.map((x, n) => n === i ? { ...x, title } : x))} />
          <Field label={`Date ${i + 1}`} value={d.due} onChangeText={(due) => setDrafts((cur) => cur.map((x, n) => n === i ? { ...x, due } : x))} />
        </View>
      ))}
      {error && <Text style={styles.error}>{error}</Text>}
      <Pressable accessibilityRole="button" disabled={busy} onPress={propose} style={tap}><Text style={styles.link}>{busy ? 'Working…' : 'Propose steps'}</Text></Pressable>
      {drafts.length > 0 && (
        <Pressable accessibilityRole="button" disabled={busy} onPress={save} style={tap}><Text style={styles.link}>Save steps</Text></Pressable>
      )}
      <Text style={styles.meta}>Nothing is saved until you press Save steps. No date can be after {dueDay}.</Text>
    </View>
  );
}

function makeStyles(colors: Colors) {
  return StyleSheet.create({
  box: { gap: 8, paddingBottom: 8 },
  row: { gap: 6 },
  link: { color: colors.coral, fontWeight: '700' },
  meta: { color: colors.muted },
  error: { color: colors.danger },
});
}
