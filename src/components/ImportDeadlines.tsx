import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { parseDueDate } from '../lib/dates';
import { checkDrafts } from '../lib/deadline-import';
import { tap } from '../lib/design';
import { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import { supabase } from '../lib/supabase';
import { Item } from '../lib/types';
import { Field } from './Form';
import { BUSY_MESSAGE } from '../lib/provider';

type Draft = {
  key: number; type: Item['type']; title: string; date: string;
  quote: string; weight: number | null; include: boolean;
};

const FAILURES: Record<string, string> = {
  ProviderBusy: BUSY_MESSAGE,
  RateLimited: 'You reached the daily AI limit. Try again tomorrow.',
  NoSyllabus: 'Add a syllabus to this course first.',
};

// Exams and assignments proposed from the syllabus, edited and confirmed before saving (#92).
export default function ImportDeadlines({ courseId, items, onSaved }: {
  courseId: string;
  items: Item[];
  onSaved: () => void;
}) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const change = (key: number, fields: Partial<Draft>) =>
    setDrafts((cur) => cur.map((d) => (d.key === key ? { ...d, ...fields } : d)));

  // Unticked rows take no part, so a ticked repeat of one is not called a duplicate.
  const ticked = drafts.filter((d) => d.include);
  const conflicts = checkDrafts(ticked, items);
  const conflictOf = new Map(ticked.map((d, i) => [d.key, conflicts[i]]));
  const ready = ticked.filter((d) => conflictOf.get(d.key) !== 'duplicate');

  async function find() {
    setBusy(true);
    setError(null);
    setNotice(null);
    const { data, error } = await supabase.functions.invoke('extract-deadlines', { body: { course_id: courseId } });
    if (error) {
      const code = await error.context?.json?.().then((b: { error?: string }) => b.error, () => undefined);
      setError(FAILURES[code ?? ''] ?? 'Could not read the syllabus. Try again.');
    } else {
      const found = data.items as (Omit<Draft, 'key' | 'date' | 'include'> & { date: string | null })[];
      setDrafts(found.map((f, key) => ({ ...f, key, date: f.date ?? '', include: true })));
      if (found.length === 0) setNotice('No exams or assignments were found in the syllabus.');
    }
    setBusy(false);
  }

  async function save() {
    setError(null);
    const rows = ready.map((d) => ({ ...d, title: d.title.trim(), due: parseDueDate(d.date) }));
    if (rows.some((r) => !r.title || !r.due)) return setError('Every ticked item needs a title and a real date (YYYY-MM-DD).');
    setBusy(true);
    // Read again: something may have been added since the screen loaded.
    const current = await supabase.from('items').select('type, title, due_at').eq('course_id', courseId);
    if (current.error) { setBusy(false); return setError('Could not add the deadlines.'); }
    const again = checkDrafts(rows, current.data as Item[]);
    const fresh = rows.filter((_, i) => again[i] !== 'duplicate');
    const { error } = fresh.length === 0 ? { error: null } : await supabase.from('items').insert(fresh.map((r) => (
      { course_id: courseId, type: r.type, title: r.title, due_at: r.due!.toISOString(), weight: r.weight }
    )));
    setBusy(false);
    if (error) return setError('Could not add the deadlines.');
    setDrafts([]);
    setNotice(`Added ${fresh.length} deadline(s).`);
    onSaved();
  }

  return (
    <View style={styles.box}>
      <Text accessibilityRole="header" style={styles.heading}>Import from syllabus</Text>
      <Text style={styles.meta}>
        {drafts.length === 0
          ? 'Finds exams and assignments in the syllabus. Uses one of your daily AI runs.'
          : 'Check each item. A date is left empty when the syllabus does not state it in full. Nothing is saved until you add them.'}
      </Text>
      {drafts.map((d, i) => {
        const conflict = conflictOf.get(d.key);
        return (
          <View key={d.key} style={styles.draft}>
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: d.include }} style={tap}
              onPress={() => change(d.key, { include: !d.include })}>
              <Text style={styles.link}>{d.include ? '☑' : '☐'} Add item {i + 1}</Text>
            </Pressable>
            <Text style={styles.meta}>From the syllabus: “{d.quote}”</Text>
            <Field label={`Title of item ${i + 1}`} value={d.title} maxLength={150} onChangeText={(title) => change(d.key, { title })} />
            <Field label={`Due date of item ${i + 1}`} value={d.date} placeholder="YYYY-MM-DD" onChangeText={(date) => change(d.key, { date })} />
            <Pressable accessibilityRole="button" style={tap}
              onPress={() => change(d.key, { type: d.type === 'exam' ? 'assignment' : 'exam' })}>
              <Text style={styles.link}>{d.type === 'exam' ? 'Exam' : 'Assignment'} (change)</Text>
            </Pressable>
            {d.weight != null && <Text style={styles.meta}>Weight: {d.weight}%</Text>}
            {conflict === 'duplicate' && <Text style={styles.error}>Already in your deadlines or listed above. It will be skipped.</Text>}
            {conflict === 'same-date' && <Text style={styles.meta}>You already have an {d.type} on this date.</Text>}
          </View>
        );
      })}
      {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {notice && <Text style={styles.meta}>{notice}</Text>}
      <Pressable accessibilityRole="button" style={styles.button} disabled={busy || (drafts.length > 0 && ready.length === 0)}
        onPress={drafts.length ? save : find}>
        {busy ? <ActivityIndicator color={colors.onAccent} /> : (
          <Text style={styles.buttonText}>{drafts.length ? `Add ${ready.length} deadline(s)` : 'Find deadlines'}</Text>
        )}
      </Pressable>
      {drafts.length > 0 && (
        <Pressable accessibilityRole="button" style={tap} onPress={() => setDrafts([])}><Text style={styles.link}>Discard</Text></Pressable>
      )}
    </View>
  );
}

function makeStyles(colors: Colors) {
  return StyleSheet.create({
  box: { gap: 10, backgroundColor: colors.card, borderRadius: 20, padding: 18, boxShadow: colors.shadow },
  heading: { fontWeight: '800', fontSize: 17, color: colors.ink },
  draft: { gap: 8, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 8 },
  meta: { color: colors.muted },
  link: { color: colors.coral, fontWeight: '700' },
  error: { color: colors.danger },
  button: { backgroundColor: colors.coral, borderRadius: 999, padding: 14, alignItems: 'center' },
  buttonText: { color: colors.onAccent, fontWeight: '700' },
});
}
