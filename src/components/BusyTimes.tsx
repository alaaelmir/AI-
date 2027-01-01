import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { tap } from '../lib/design';
import { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import { supabase } from '../lib/supabase';
import { BusyTime, formatClock, parseClock, WEEKDAY_NAMES } from '../lib/timetable';
import { useSubmit } from './Busy';
import { Field, FoldingForm } from './Form';

// #120: weekly times the plan must avoid. blocks is null when they could not be loaded.
export function BusyTimes({ blocks, onChanged }: { blocks: BusyTime[] | null; onChanged: () => void }) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState('');
  const [weekday, setWeekday] = useState(0);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, submit] = useSubmit();

  async function add() {
    const from = parseClock(start);
    const to = parseClock(end);
    if (!label.trim()) return setError('Give the busy time a name.');
    if (from === null || to === null || to <= from) {
      return setError('Enter times as HH:MM, with the end after the start.');
    }
    const { error } = await supabase.from('busy_times')
      .insert({ label: label.trim(), weekday, start_minute: from, end_minute: to });
    if (error) return setError(error.message);
    setError(null);
    setLabel('');
    setStart('');
    setEnd('');
    onChanged();
  }

  async function remove(id: string) {
    const { error } = await supabase.from('busy_times').delete().eq('id', id);
    if (error) return setError(error.message);
    setError(null);
    setRemoving(null);
    onChanged();
  }

  return (
    <FoldingForm open={open} onToggle={setOpen} openLabel={`Busy times${blocks?.length ? ` (${blocks.length})` : ''}`} title="Busy times">
      <Text style={styles.meta}>Classes, work and other weekly times. Study sessions are planned around them.</Text>
      {blocks === null ? (
        <Text style={styles.error}>Could not load your busy times.</Text>
      ) : (
        <>
          {[...blocks].sort((a, b) => a.weekday - b.weekday || a.start_minute - b.start_minute).map((b) => (
            <View key={b.id} style={styles.row}>
              <Text style={styles.text}>
                {WEEKDAY_NAMES[b.weekday]} {formatClock(b.start_minute)}–{formatClock(b.end_minute)} · {b.label}
              </Text>
              {removing === b.id ? (
                <>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Confirm remove ${b.label}`} style={tap}
                    disabled={saving} onPress={() => submit(() => remove(b.id))}>
                    <Text style={styles.link}>Confirm</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" style={tap} onPress={() => setRemoving(null)}>
                    <Text style={styles.meta}>Cancel</Text>
                  </Pressable>
                </>
              ) : (
                <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${b.label}`} style={tap}
                  onPress={() => setRemoving(b.id)}>
                  <Text style={styles.link}>Remove</Text>
                </Pressable>
              )}
            </View>
          ))}
          <Field label="Name" placeholder="Math class" maxLength={60} value={label} onChangeText={setLabel} />
          <View style={styles.days}>
            {WEEKDAY_NAMES.map((name, index) => (
              <Pressable key={name} accessibilityRole="radio" accessibilityState={{ checked: weekday === index }}
                onPress={() => setWeekday(index)} style={[styles.day, weekday === index && styles.dayOn]}>
                <Text style={[styles.dayText, weekday === index && styles.dayTextOn]}>{name}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.times}>
            <Field label="From" placeholder="10:00" value={start} onChangeText={setStart} style={styles.time} />
            <Field label="To" placeholder="12:00" value={end} onChangeText={setEnd} style={styles.time} />
          </View>
          <Pressable accessibilityRole="button" style={[styles.button, saving && { opacity: 0.6 }]} disabled={saving}
            onPress={() => submit(add)}>
            <Text style={styles.buttonText}>{saving ? 'Saving…' : 'Add busy time'}</Text>
          </Pressable>
        </>
      )}
      {error && <Text style={styles.error}>{error}</Text>}
    </FoldingForm>
  );
}

function makeStyles(colors: Colors) {
  return StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: 14, paddingHorizontal: 12, boxShadow: colors.shadow },
  text: { flex: 1, color: colors.ink, fontWeight: '600' },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  day: { minWidth: 48, minHeight: 44, borderRadius: 999, backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  dayOn: { backgroundColor: colors.accent },
  dayText: { color: colors.ink, fontWeight: '700' },
  dayTextOn: { color: colors.onAccent },
  times: { flexDirection: 'row', gap: 10 },
  time: { flex: 1 },
  button: { backgroundColor: colors.coral, borderRadius: 999, padding: 14, alignItems: 'center' },
  buttonText: { color: colors.onAccent, fontWeight: '700' },
  link: { color: colors.coral, fontWeight: '700' },
  meta: { color: colors.muted },
  error: { color: colors.danger },
});
}
