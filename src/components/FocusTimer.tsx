import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import { elapsedMs, focusedMs, focusStats, formatClock, pause, resume, type Run, skip, stateAt, validConfig } from '../lib/focus';
import { useStill } from '../lib/motion';
import { supabase } from '../lib/supabase';
import { Field, FoldingForm } from './Form';
import StudyingRobot from './StudyingRobot';

type Log = { id: string; started_at: string; focus_minutes: number; completed: boolean; objective: string };

const MODES = [
  { id: 'pomodoro', label: 'Pomodoro', focus: '25', rest: '5', rounds: '4' },
  { id: 'deep', label: 'Deep Focus', focus: '50', rest: '10', rounds: '2' },
] as const;
const FOCUS_CHOICES = Array.from({ length: 36 }, (_, i) => String((i + 1) * 5)); // 5 to 180
const BREAK_CHOICES = ['0', '1', '2', '3', '5', '10', '15', '20', '30', '45', '60'];
const ROUND_CHOICES = Array.from({ length: 12 }, (_, i) => String(i + 1));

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
  const [custom, setCustom] = useState(false);
  const [menu, setMenu] = useState<'focus' | 'rest' | 'rounds' | null>(null);
  const [resetting, setResetting] = useState(false);
  const [history, setHistory] = useState(false);
  const [logs, setLogs] = useState<Log[]>([]);
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(false);
  const [assignments, setAssignments] = useState<{ id: string; title: string }[]>([]);
  const [itemId, setItemId] = useState<string | null>(null); // the assignment to study for, if any

  const loadLogs = useCallback(async () => {
    const { data, error } = await supabase.from('focus_logs')
      .select('id, started_at, focus_minutes, completed, objective').order('started_at', { ascending: false }).limit(200);
    if (error) setError('Could not load your focus history.');
    else setLogs(data);
  }, []);

  // Read again each time the card opens, so a new assignment is offered.
  useEffect(() => {
    if (!open) return;
    void supabase.from('items').select('id, title').eq('type', 'assignment').eq('done', false).order('due_at')
      .then(({ data }) => setAssignments(data ?? []));
  }, [open]);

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
    const minutes = Math.floor(focusedMs(run, Date.now()) / 60_000);
    if (minutes >= 1) {
      const row = {
        started_at: new Date(run.startedAt).toISOString(), focus_minutes: minutes, completed: completed && !run.skippedMs, objective: run.objective,
      };
      // No item_id at all when the session is for nothing specific.
      const withItem: typeof row & { item_id?: string } = run.itemId ? { ...row, item_id: run.itemId } : row;
      let { error } = await supabase.from('focus_logs').insert(withItem);
      // The assignment was deleted while the timer ran: keep the time anyway.
      if (run.itemId && (error?.code === '42501' || error?.code === '23503')) {
        ({ error } = await supabase.from('focus_logs').insert(row));
      }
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
    setMenu(null);
    setResetting(false);
    setOpen(true);
    keep({ config, startedAt: Date.now(), pausedAt: null, pausedMs: 0, objective: objective.trim().slice(0, 200),
      itemId: assignments.find((a) => a.id === itemId)?.id,
    });
  }

  const stats = focusStats(logs, new Date(now));

  if (!open) {
    return <FoldingForm open={false} onToggle={setOpen} openLabel="Focus timer" title="Focus timer">{null}</FoldingForm>;
  }

  // Idle, the card previews the chosen lengths; running, it follows the clock.
  const onBreak = state?.phase === 'break';
  const length = run ? (onBreak ? run.config.breakMin : run.config.focusMin) * 60_000 : 0;
  const clock = state ? formatClock(state.remainingMs) : formatClock(Number(focus) * 60_000);
  const progress = !state ? 0 : done ? 1 : 1 - state.remainingMs / length;
  const paused = !!run && run.pausedAt !== null;
  const phase = done ? 'Finished' : onBreak ? 'Break' : 'Focus';
  const mode = custom ? 'custom'
    : MODES.find((m) => m.focus === focus && m.rest === rest && m.rounds === rounds)?.id ?? 'custom';

  const studyingFor = assignments.find((a) => a.id === run?.itemId)?.title;

  function toggle() {
    if (!run) return start();
    keep(paused ? resume(run, Date.now()) : pause(run, Date.now()));
  }

  // Asks first when a minute or more would be thrown away.
  function reset() {
    if (!run) return;
    if (focusedMs(run, Date.now()) >= 60_000) return setResetting(true);
    setError(null);
    keep(null);
  }

  return (
    <View style={styles.card}>
      <Glow on={state?.phase === 'focus' && !paused} />
      <View style={styles.head}>
        <View style={styles.badge}><Text style={styles.badgeMark}>◎</Text></View>
        <Text accessibilityRole="header" style={styles.title}>Focus Time</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Close focus timer" onPress={() => setOpen(false)} style={styles.plain}>
          <Text style={styles.close}>Close</Text>
        </Pressable>
      </View>

      <View style={styles.stage}>
        <StudyingRobot width={156} studying={!run || (state?.phase === 'focus' && !paused)} />
        <View style={styles.dial}>
          <Ring progress={progress} />
          <View style={styles.dialText}>
            <Text accessibilityRole="timer" style={styles.clock}>{clock}</Text>
            <View style={styles.phase}><Text accessibilityLiveRegion="polite" style={styles.phaseText}>{phase}{paused ? ' (paused)' : ''}</Text></View>
          </View>
        </View>
      </View>
      {run && !done && <Text style={styles.round}>Round {state?.round} of {run.config.rounds}</Text>}
      {run && run.objective !== '' && <Text style={styles.objective}>{run.objective}</Text>}
      {studyingFor && <Text style={styles.objective}>For {studyingFor}</Text>}

      <View style={styles.controls}>
        <Pressable accessibilityRole="button" accessibilityLabel="Reset" disabled={!run} onPress={reset}
          style={[styles.round48, !run && styles.disabled]}>
          <Text style={styles.icon}>↺</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={!run ? 'Start' : paused ? 'Resume' : 'Pause'} disabled={done}
          onPress={toggle} style={[styles.play, done && styles.disabled]}>
          {run && !paused
            ? <View style={styles.pauseIcon}><View style={styles.pauseBar} /><View style={styles.pauseBar} /></View>
            : <View style={styles.triangle} />}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={onBreak ? 'Skip break' : 'Skip to break'} disabled={!run || done}
          onPress={() => run && keep(skip(run, Date.now()))} style={[styles.round48, (!run || done) && styles.disabled]}>
          <Text style={styles.icon}>⇥</Text>
        </Pressable>
      </View>

      {resetting && run && (
        <View style={styles.confirm}>
          <Text style={styles.confirmText}>Reset without saving {Math.floor(focusedMs(run, now) / 60_000)} focused minutes?</Text>
          <Pressable accessibilityRole="button" style={styles.plain} onPress={() => { setResetting(false); setError(null); keep(null); }}>
            <Text style={styles.danger}>Reset</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.plain} onPress={() => setResetting(false)}>
            <Text style={styles.close}>Keep going</Text>
          </Pressable>
        </View>
      )}

      {!run && (
        <>
          <View accessibilityRole="radiogroup" accessibilityLabel="Mode" style={styles.modes}>
            <Text style={styles.modeLabel}>Mode</Text>
            {[...MODES, { id: 'custom', label: 'Custom' } as const].map((m) => (
              <Pressable key={m.id} accessibilityRole="radio" accessibilityState={{ checked: mode === m.id }} aria-checked={mode === m.id}
                style={[styles.mode, mode === m.id && styles.modeOn]}
                onPress={() => {
                  setCustom(m.id === 'custom');
                  if (m.id !== 'custom') { setFocus(m.focus); setRest(m.rest); setRounds(m.rounds); setMenu(null); }
                }}>
                <Text style={[styles.modeText, mode === m.id && styles.modeTextOn]}>{m.label}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.selects}>
            <Select label="Focus (min)" value={focus} open={menu === 'focus'} onToggle={() => setMenu(menu === 'focus' ? null : 'focus')} />
            <Select label="Break (min)" value={rest} open={menu === 'rest'} onToggle={() => setMenu(menu === 'rest' ? null : 'rest')} />
            <Select label="Rounds" value={rounds} open={menu === 'rounds'} onToggle={() => setMenu(menu === 'rounds' ? null : 'rounds')} />
          </View>
          {menu && (
            <View accessibilityRole="radiogroup" accessibilityLabel="Choices" style={styles.choices}>
              {(menu === 'focus' ? FOCUS_CHOICES : menu === 'rest' ? BREAK_CHOICES : ROUND_CHOICES).map((choice) => {
                const on = choice === (menu === 'focus' ? focus : menu === 'rest' ? rest : rounds);
                return (
                  <Pressable key={choice} accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on}
                    style={[styles.choice, on && styles.modeOn]}
                    onPress={() => {
                      (menu === 'focus' ? setFocus : menu === 'rest' ? setRest : setRounds)(choice);
                      setMenu(null);
                    }}>
                    <Text style={[styles.modeText, on && styles.modeTextOn]}>{choice}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </>
      )}

      {!run && assignments.length > 0 && (
        <View accessibilityRole="radiogroup" accessibilityLabel="Studying for" style={styles.modes}>
          <Text style={styles.modeLabel}>Studying for</Text>
          {[{ id: null, title: 'Nothing specific' }, ...assignments].map((a) => {
            const on = (assignments.some((x) => x.id === itemId) ? itemId : null) === a.id;
            return (
              <Pressable key={a.id ?? 'none'} accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on}
                style={[styles.mode, on && styles.modeOn]} onPress={() => setItemId(a.id)}>
                <Text numberOfLines={1} style={[styles.modeText, on && styles.modeTextOn]}>{a.title}</Text>
              </Pressable>
            );
          })}
          {itemId && <Text style={styles.meta}>The time you focus is added to its logged hours.</Text>}
        </View>
      )}

      <Pressable accessibilityRole="button" style={styles.main} onPress={() => (run ? finish(done) : start())}>
        {!run && <View style={[styles.triangle, styles.triangleSmall]} />}
        <Text style={styles.mainText}>{run ? 'Stop and save' : 'Start Focusing'}</Text>
      </Pressable>
      {run && error && (
        <Pressable accessibilityRole="button" style={styles.plain} onPress={() => { setError(null); keep(null); }}>
          <Text style={styles.meta}>Discard</Text>
        </Pressable>
      )}
      {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}

      {!run && <Field label="Objective (optional)" placeholder="e.g. Finish exercise sheet 3" value={objective} onChangeText={setObjective} maxLength={200} />}
      <Text style={styles.meta}>
        Today {stats.todayMinutes} min · this week {stats.weekMinutes} min in {stats.weekSessions} {stats.weekSessions === 1 ? 'session' : 'sessions'}
      </Text>
      {logs.length > 0 && (
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: history }} aria-expanded={history}
          style={styles.plain} onPress={() => setHistory(!history)}>
          <Text style={styles.close}>{history ? 'Hide history ▴' : 'History ▾'}</Text>
        </Pressable>
      )}
      {history && logs.slice(0, 5).map((l) => (
        <Text key={l.id} style={styles.meta}>
          {new Date(l.started_at).toLocaleDateString()} · {l.focus_minutes} min{l.completed ? '' : ' (stopped early)'}{l.objective ? ` · ${l.objective}` : ''}
        </Text>
      ))}
    </View>
  );
}

// The card's yellow outline lights up while focusing: it fades in, then breathes softly.
// With reduced motion it is simply lit.
function Glow({ on }: { on: boolean }) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const light = useRef(new Animated.Value(0)).current; // lit or not
  const breath = useRef(new Animated.Value(0)).current; // 0 is brightest
  const still = useStill();

  useEffect(() => {
    const to = (value: Animated.Value, toValue: number, duration: number) =>
      Animated.timing(value, { toValue, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: Platform.OS !== 'web' });
    if (still) {
      light.setValue(on ? 1 : 0);
      return;
    }
    const fade = to(light, on ? 1 : 0, on ? 1200 : 600);
    fade.start();
    // A loop jumps back to its first value on each turn, so the breath ends where it starts.
    const breathing = on ? Animated.loop(Animated.sequence([to(breath, 1, 1800), to(breath, 0, 1800)])) : null;
    breathing?.start();
    return () => { fade.stop(); breathing?.stop(); breath.setValue(0); };
  }, [on, still, light, breath]);

  const opacity = Animated.multiply(light, breath.interpolate({ inputRange: [0, 1], outputRange: [1, 0.5] }));
  return <Animated.View aria-hidden style={[styles.glow, { opacity }]} />;
}

const DIAL = 132;
const THICK = 10;

// A progress ring from two half circles, each turned into view: no drawing library needed.
function Ring({ progress }: { progress: number }) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const degrees = Math.min(1, Math.max(0, progress)) * 360;
  // side: which half of the dial is shown. The arc starts on the other side and turns into it.
  const half = (side: 'right' | 'left', turn: number) => (
    <View style={[styles.window, { left: side === 'right' ? DIAL / 2 : 0 }]}>
      <View style={[styles.spinner, { left: side === 'right' ? -DIAL / 2 : 0, transform: [{ rotate: `${turn}deg` }] }]}>
        <View style={[styles.window, { left: side === 'right' ? 0 : DIAL / 2 }]}>
          <View style={[styles.arc, { left: side === 'right' ? 0 : -DIAL / 2 }]} />
        </View>
      </View>
    </View>
  );
  return (
    <View style={styles.ring} aria-hidden>
      <View style={styles.track} />
      {half('right', Math.min(degrees, 180))}
      {half('left', Math.max(degrees - 180, 0))}
    </View>
  );
}

function Select({ label, value, open, onToggle }: { label: string; value: string; open: boolean; onToggle: () => void }) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  return (
    <View style={styles.select}>
      <Text style={styles.selectLabel}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} accessibilityState={{ expanded: open }}
        aria-expanded={open} onPress={onToggle} style={styles.selectBox}>
        <Text style={styles.selectValue}>{value}</Text>
        <Text style={styles.selectValue}>{open ? '▴' : '▾'}</Text>
      </Pressable>
    </View>
  );
}

function makeStyles(colors: Colors) {
  return StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 22, padding: 14, gap: 10, margin: 6, marginBottom: 16, borderWidth: 3, borderColor: colors.tint.yellow },
  glow: { position: 'absolute', top: -3, right: -3, bottom: -3, left: -3, borderRadius: 22, borderWidth: 3, borderColor: colors.flame.inner, boxShadow: '0 0 18px 3px rgba(255, 200, 0, 0.7)', pointerEvents: 'none' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  badge: { width: 32, height: 32, borderRadius: 10, backgroundColor: colors.purple, alignItems: 'center', justifyContent: 'center' },
  badgeMark: { color: colors.onPurple, fontWeight: '800', fontSize: 18 },
  title: { flex: 1, color: colors.ink, fontWeight: '800', fontSize: 18 },
  close: { color: colors.ink, fontWeight: '700' },
  plain: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  stage: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 6 },
  dial: { width: DIAL, height: DIAL, alignItems: 'center', justifyContent: 'center' },
  dialText: { alignItems: 'center', gap: 4 },
  ring: { position: 'absolute', width: DIAL, height: DIAL },
  track: { width: DIAL, height: DIAL, borderRadius: DIAL / 2, borderWidth: THICK, borderColor: colors.line },
  window: { position: 'absolute', top: 0, width: DIAL / 2, height: DIAL, overflow: 'hidden' },
  spinner: { position: 'absolute', top: 0, width: DIAL, height: DIAL },
  arc: { position: 'absolute', top: 0, width: DIAL, height: DIAL, borderRadius: DIAL / 2, borderWidth: THICK, borderColor: colors.purple },
  clock: { fontSize: 30, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  phase: { backgroundColor: colors.cream, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 3 },
  phaseText: { color: colors.ink, fontWeight: '700', fontSize: 12 },
  round: { textAlign: 'center', color: colors.muted, fontSize: 12 },
  objective: { textAlign: 'center', color: colors.ink },
  controls: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 14 },
  round48: { width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  play: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  icon: { color: colors.ink, fontSize: 20, fontWeight: '800' },
  triangle: { width: 0, height: 0, marginLeft: 4, borderTopWidth: 9, borderBottomWidth: 9, borderLeftWidth: 15, borderTopColor: 'transparent', borderBottomColor: 'transparent', borderLeftColor: colors.onAccent },
  triangleSmall: { marginLeft: 0, borderTopWidth: 7, borderBottomWidth: 7, borderLeftWidth: 11 },
  pauseIcon: { flexDirection: 'row', gap: 5 },
  pauseBar: { width: 5, height: 18, borderRadius: 2, backgroundColor: colors.onAccent },
  disabled: { opacity: 0.4 },
  confirm: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  confirmText: { color: colors.ink, fontWeight: '600', flexBasis: '100%' },
  danger: { color: colors.danger, fontWeight: '700' },
  modes: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  modeLabel: { color: colors.ink, fontWeight: '700', fontSize: 13, marginRight: 2 },
  mode: { minHeight: 40, paddingHorizontal: 11, borderRadius: 999, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  modeOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  modeText: { color: colors.ink, fontWeight: '700', fontSize: 12 },
  modeTextOn: { color: colors.onAccent },
  selects: { flexDirection: 'row', gap: 8 },
  select: { flex: 1, minWidth: 0, gap: 4 },
  selectLabel: { color: colors.ink, fontWeight: '700', fontSize: 12 },
  selectBox: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, borderRadius: 12, borderWidth: 1.5, borderColor: colors.line },
  selectValue: { color: colors.ink, fontWeight: '700' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  choice: { minWidth: 44, minHeight: 44, borderRadius: 12, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  main: { flexDirection: 'row', gap: 10, minHeight: 50, borderRadius: 999, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  mainText: { color: colors.onAccent, fontWeight: '800' },
  meta: { color: colors.muted, fontSize: 12 },
  error: { color: colors.danger },
});
}
