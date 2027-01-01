import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import { elapsedMs, focusStats, formatClock, pause, resume, type Run, stateAt, validConfig } from '../lib/focus';
import { supabase } from '../lib/supabase';
import { Field, FoldingForm } from './Form';

type Log = { id: string; started_at: string; focus_minutes: number; completed: boolean; objective: string };

// Focus mode (#115). The running timer is kept on this device, so leaving the screen or closing
// the app does not stop it; a finished session is saved to the account.
export default function FocusTimer() {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState<string | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [now, setNow] = useState(Date.now());
  const [focus, setFocus] = useState('25');
  const [rest, setRest] = useState('5');
  const [rounds, setRounds] = useState('4');
  const [objective, setObjective] = useState('');
  const [logs, setLogs] = useState<Log[]>([]);
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(false);

  const loadLogs = useCallback(async () => {
    const { data, error } = await supabase.from('focus_logs')
      .select('id, started_at, focus_minutes, completed, objective').order('started_at', { ascending: false }).limit(200);
    if (error) setError('Could not load your focus history.');
    else setLogs(data);
  }, []);

  useEffect(() => {
    loadLogs();
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return;
      const k = `focus:${data.user.id}`;
      setKey(k);
      const saved = await AsyncStorage.getItem(k);
      try { if (saved) { setRun(JSON.parse(saved) as Run); setOpen(true); } } catch { await AsyncStorage.removeItem(k); }
      setNow(Date.now());
    });
  }, [loadLogs]);

  const state = run && stateAt(run.config, elapsedMs(run, now));

  useEffect(() => {
    if (!run || run.pausedAt !== null) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [run]);

  function keep(next: Run | null) {
    setRun(next);
    setNow(Date.now());
    if (!key) return;
    (next ? AsyncStorage.setItem(key, JSON.stringify(next)) : AsyncStorage.removeItem(key)).catch(() => {});
  }

  // Saves what was focused. On failure the timer stays, so nothing is lost.
  async function finish(completed: boolean) {
    if (!run || saving.current) return;
    saving.current = true;
    setError(null);
    const minutes = Math.floor(stateAt(run.config, elapsedMs(run, Date.now())).focusedMs / 60_000);
    if (minutes >= 1) {
      const { error } = await supabase.from('focus_logs').insert({
        started_at: new Date(run.startedAt).toISOString(), focus_minutes: minutes, completed, objective: run.objective,
      });
      // 23505: already saved, for example by another tab.
      if (error && error.code !== '23505') {
        setError('Could not save this session. Check your connection and press Stop to try again.');
        saving.current = false;
        return;
      }
      loadLogs();
    }
    keep(null);
    saving.current = false;
  }

  const done = state?.phase === 'done';
  useEffect(() => { if (done && !error) finish(true); });

  function start() {
    const config = { focusMin: Number(focus), breakMin: Number(rest), rounds: Number(rounds) };
    if (!validConfig(config)) return setError('Focus is 1 to 180 minutes, break 0 to 60, and 1 to 12 rounds.');
    setError(null);
    setOpen(true);
    keep({ config, startedAt: Date.now(), pausedAt: null, pausedMs: 0, objective: objective.trim().slice(0, 200) });
  }

  const stats = focusStats(logs, new Date(now));

  return (
    <FoldingForm open={open} onToggle={setOpen} openLabel="Focus timer" title="Focus timer">
      {run && state ? (
        <View style={styles.running}>
          <Text accessibilityLiveRegion="polite" style={styles.phase}>
            {done ? 'Finished' : `${state.phase === 'focus' ? 'Focus' : 'Break'}, round ${state.round} of ${run.config.rounds}`}
            {run.pausedAt !== null ? ' (paused)' : ''}
          </Text>
          <Text accessibilityRole="timer" style={styles.clock}>{formatClock(state.remainingMs)}</Text>
          {run.objective !== '' && <Text style={styles.objective}>{run.objective}</Text>}
          <View style={styles.row}>
            {!done && (
              <Pressable accessibilityRole="button" style={styles.button}
                onPress={() => keep(run.pausedAt === null ? pause(run, Date.now()) : resume(run, Date.now()))}>
                <Text style={styles.buttonText}>{run.pausedAt === null ? 'Pause' : 'Resume'}</Text>
              </Pressable>
            )}
            <Pressable accessibilityRole="button" style={styles.button} onPress={() => finish(done)}>
              <Text style={styles.buttonText}>Stop and save</Text>
            </Pressable>
            {error && (
              <Pressable accessibilityRole="button" style={styles.plain} onPress={() => { setError(null); keep(null); }}>
                <Text style={styles.meta}>Discard</Text>
              </Pressable>
            )}
          </View>
        </View>
      ) : (
        <>
          <Field label="Objective (optional)" placeholder="e.g. Finish exercise sheet 3" value={objective} onChangeText={setObjective} maxLength={200} />
          <View style={styles.row}>
            <Field label="Focus (min)" value={focus} onChangeText={setFocus} keyboardType="number-pad" style={styles.number} />
            <Field label="Break (min)" value={rest} onChangeText={setRest} keyboardType="number-pad" style={styles.number} />
            <Field label="Rounds" value={rounds} onChangeText={setRounds} keyboardType="number-pad" style={styles.number} />
          </View>
          <Pressable accessibilityRole="button" style={styles.button} onPress={start}>
            <Text style={styles.buttonText}>Start focusing</Text>
          </Pressable>
        </>
      )}
      {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      <Text style={styles.meta}>
        Today {stats.todayMinutes} min · this week {stats.weekMinutes} min in {stats.weekSessions} {stats.weekSessions === 1 ? 'session' : 'sessions'}
      </Text>
      {logs.slice(0, 5).map((l) => (
        <Text key={l.id} style={styles.meta}>
          {new Date(l.started_at).toLocaleDateString()} · {l.focus_minutes} min{l.completed ? '' : ' (stopped early)'}{l.objective ? ` · ${l.objective}` : ''}
        </Text>
      ))}
    </FoldingForm>
  );
}

function makeStyles(colors: Colors) {
  return StyleSheet.create({
  running: { alignItems: 'center', gap: 8, backgroundColor: colors.card, borderRadius: 18, padding: 14, boxShadow: colors.shadow },
  phase: { fontWeight: '800', color: colors.ink },
  clock: { fontSize: 48, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  objective: { color: colors.ink },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
  number: { flex: 1, minWidth: 90 },
  button: { backgroundColor: colors.coral, borderRadius: 999, paddingHorizontal: 18, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: colors.onAccent, fontWeight: '700' },
  plain: { minHeight: 44, justifyContent: 'center' },
  meta: { color: colors.muted, fontSize: 12 },
  error: { color: colors.danger },
});
}
