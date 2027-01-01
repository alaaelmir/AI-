import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { parseDueDate } from '../lib/dates';
import { tap } from '../lib/design';
import { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import { displayName } from '../lib/projects';
import { supabase } from '../lib/supabase';
import { Profile } from '../lib/types';
import { Field } from './Form';
import { BUSY_MESSAGE } from '../lib/provider';

type Draft = { key: number; description: string; due: string; assignee: string | null };

const FAILURES: Record<string, string> = {
  ProviderBusy: BUSY_MESSAGE,
  RateLimited: 'You reached the daily AI limit. Try again tomorrow.',
  DeadlinePassed: 'The project deadline has passed.',
  TooFewMembers: 'Add at least one more member first.',
};

// Owner only: suggested tasks that are edited and confirmed before anything is saved (#122).
export default function SuggestTasks({ projectId, members, onSaved }: {
  projectId: string;
  members: Profile[];
  onSaved: () => void;
}) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [goal, setGoal] = useState('');
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const change = (key: number, fields: Partial<Draft>) =>
    setDrafts((cur) => cur.map((d) => (d.key === key ? { ...d, ...fields } : d)));
  // Unassigned, then each member in turn.
  const nextAssignee = (id: string | null) => members[members.findIndex((m) => m.id === id) + 1]?.id ?? null;

  async function suggest() {
    setBusy(true);
    setError(null);
    const { data, error } = await supabase.functions.invoke('suggest-tasks', { body: { project_id: projectId, goal } });
    if (error) {
      const code = await error.context?.json?.().then((b: { error?: string }) => b.error, () => undefined);
      setError(FAILURES[code ?? ''] ?? 'Could not suggest tasks. Try again.');
    } else {
      // The function numbers members in the order they joined, as `members` is.
      setDrafts((data.tasks as { description: string; due_date: string; member: number }[]).map((t, i) => (
        { key: i, description: t.description, due: t.due_date, assignee: members[t.member - 1]?.id ?? null }
      )));
    }
    setBusy(false);
  }

  async function save() {
    setError(null);
    const rows = drafts.map((d) => ({ description: d.description.trim(), due: parseDueDate(d.due), assignee_id: d.assignee }));
    if (rows.some((r) => !r.description || !r.due)) return setError('Every task needs a description and a real date (YYYY-MM-DD).');
    setBusy(true);
    const { error } = await supabase.from('tasks').insert(rows.map((r) => (
      { project_id: projectId, description: r.description, due_at: r.due!.toISOString(), assignee_id: r.assignee_id }
    )));
    setBusy(false);
    if (error) return setError('Could not add the tasks.');
    setDrafts([]);
    setGoal('');
    onSaved();
  }

  return (
    <View style={styles.box}>
      <Text accessibilityRole="header" style={styles.heading}>Suggest a task split</Text>
      {drafts.length === 0 ? (
        <Field label="What is the project about?" placeholder="e.g. A report comparing two sorting algorithms"
          value={goal} onChangeText={setGoal} maxLength={1000} multiline hint="Optional. Member names are not sent." />
      ) : (
        <Text style={styles.meta}>Edit, remove or reassign. Nothing is saved until you add them.</Text>
      )}
      {drafts.map((d, i) => (
        <View key={d.key} style={styles.draft}>
          <Field label={`Task ${i + 1}`} value={d.description} maxLength={500} onChangeText={(description) => change(d.key, { description })} />
          <Field label={`Due date for task ${i + 1}`} value={d.due} onChangeText={(due) => change(d.key, { due })} />
          <View style={styles.row}>
            <Pressable accessibilityRole="button" style={tap} onPress={() => change(d.key, { assignee: nextAssignee(d.assignee) })}>
              <Text style={styles.link}>
                {d.assignee ? displayName(members.find((m) => m.id === d.assignee)) : 'Unassigned'} (change)
              </Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={tap} onPress={() => setDrafts((cur) => cur.filter((x) => x.key !== d.key))}>
              <Text style={styles.link}>Remove</Text>
            </Pressable>
          </View>
        </View>
      ))}
      {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      <Pressable accessibilityRole="button" style={styles.button} disabled={busy} onPress={drafts.length ? save : suggest}>
        {busy ? <ActivityIndicator color={colors.onAccent} /> : (
          <Text style={styles.buttonText}>{drafts.length ? `Add ${drafts.length} task(s)` : 'Suggest tasks'}</Text>
        )}
      </Pressable>
      {drafts.length > 0 && (
        <Pressable accessibilityRole="button" style={tap} onPress={() => setDrafts([])}><Text style={styles.link}>Discard suggestions</Text></Pressable>
      )}
    </View>
  );
}

function makeStyles(colors: Colors) {
  return StyleSheet.create({
  box: { gap: 10, backgroundColor: colors.card, borderRadius: 18, padding: 16, boxShadow: colors.shadow, marginTop: 8 },
  heading: { fontWeight: '800', fontSize: 18, color: colors.ink },
  draft: { gap: 8, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  meta: { color: colors.muted },
  link: { color: colors.coral, fontWeight: '700' },
  error: { color: colors.danger },
  button: { backgroundColor: colors.coral, borderRadius: 999, padding: 14, alignItems: 'center' },
  buttonText: { color: colors.onAccent, fontWeight: '700' },
});
}
