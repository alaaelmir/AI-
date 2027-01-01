import { FunctionsHttpError } from '@supabase/supabase-js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, SectionList, StyleSheet, Text, TextInput, View } from 'react-native';
import { Loading, useFirstLoad, useSubmit } from '../components/Busy';
import { BusyTimes } from '../components/BusyTimes';
import { Field, FoldingForm } from '../components/Form';
import FocusTimer from '../components/FocusTimer';
import { isOverdueSession, nextUnfinishedSession, planDayTitle, planProgress, replaceConfirmText, sessionsToReplace, todaySectionIndex } from '../lib/plan';
import { validateReschedule } from '../lib/reschedule';
import { card, cardShadow, chipTone, coral, green, ink, muted, tap, toneGreen } from '../lib/design';
import { supabase } from '../lib/supabase';
import { BusyTime, clashingBlock } from '../lib/timetable';
import { ITEM_COLUMNS, Item, StudySession as Session } from '../lib/types';

const MESSAGES: Record<string, string> = {
  NoUpcomingExams: 'No upcoming exams selected. Add an exam first.',
  PlanGenerationFailed: 'The AI did not return a valid plan. Try again.',
  LlmNotConfigured: 'The AI service is not set up yet.',
  PlanChanged: 'Your plan changed while this was running. Try again.',
  NothingToRebalance: 'No unfinished sessions to rebalance for the selected exams.',
  RateLimited: 'Daily limit reached (20 plans). Try again tomorrow.',
};

export default function PlanScreen() {
  const [exams, setExams] = useState<Item[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [busyTimes, setBusyTimes] = useState<BusyTime[] | null>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [hours, setHours] = useState('');
  const [startHour, setStartHour] = useState('8');
  const [endHour, setEndHour] = useState('22');
  const [topics, setTopics] = useState('');
  const [busy, setBusy] = useState(false);
  const [moveId, setMoveId] = useState<string | null>(null);
  const [moveText, setMoveText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [replaceCount, setReplaceCount] = useState(0);

  const load = useCallback(async () => {
    const [e, s, b] = await Promise.all([
      supabase.from('items').select(ITEM_COLUMNS)
        .eq('type', 'exam').eq('done', false).gt('due_at', new Date().toISOString()).order('due_at'),
      supabase.from('study_sessions').select('id, exam_id, topic, starts_at, duration_minutes, done')
        .order('starts_at'),
      supabase.from('busy_times').select('id, label, weekday, start_minute, end_minute'),
    ]);
    // Reported inside its own section: the plan itself can still be shown.
    setBusyTimes(b.error ? null : b.data ?? []);
    if (e.error || s.error) { setError('Could not load your plan. Check your connection and try again.'); return; }
    setExams((e.data ?? []) as Item[]);
    setSessions(s.data ?? []);
  }, []);

  const loaded = useFirstLoad(load);
  const [moving, submitMove] = useSubmit();
  const listRef = useRef<SectionList<Session>>(null);
  const scrolledToToday = useRef(false);

  const toggleExam = (id: string) => {
    setReplaceCount(0);
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  };

  function readPlanInputs(): { weekly: number; start: number; end: number } | null {
    const weekly = Number(hours);
    if (selected.length === 0) {
      setError('Select at least one exam.');
      return null;
    }
    if (!(weekly > 0) || weekly > 80) {
      setError('Weekly hours must be between 1 and 80.');
      return null;
    }
    const start = Number(startHour);
    const end = Number(endHour);
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 24 || end - start < 2) {
      setError('Study window must be whole hours, at least 2 hours long (e.g. 8 to 22).');
      return null;
    }
    return { weekly, start, end };
  }

  function askGenerate() {
    setError(null);
    if (!readPlanInputs()) return;
    const count = sessionsToReplace(sessions, selected).length;
    if (count > 0) {
      setReplaceCount(count);
      return;
    }
    generate(false);
  }

  async function generate(rebalance = false) {
    setError(null);
    const inputs = readPlanInputs();
    if (!inputs) return;
    const { weekly, start, end } = inputs;
    setReplaceCount(0);
    setBusy(true);
    const { error: fnError } = await supabase.functions.invoke('generate-plan', {
      body: {
        exam_ids: selected,
        weekly_hours: weekly,
        tz_offset_minutes: new Date().getTimezoneOffset(),
        day_start_hour: start,
        day_end_hour: end,
        topics,
        rebalance,
      },
    });
    if (fnError) {
      let code = fnError.message;
      let reason = '';
      if (fnError instanceof FunctionsHttpError) {
        const body = await fnError.context.json().catch(() => null);
        code = body?.error ?? code;
        if (typeof body?.reason === 'string') reason = body.reason;
      }
      const text = MESSAGES[code] ?? code;
      setError(reason ? `${text} (${reason})` : text);
    } else {
      await load();
      setFormOpen(false);
    }
    setBusy(false);
  }

  async function toggleSession(s: Session) {
    const { error } = await supabase.from('study_sessions').update({ done: !s.done }).eq('id', s.id);
    if (error) setError(error.message);
    else load();
  }

  async function reschedule(s: Session) {
    const exam = exams.find((e) => e.id === s.exam_id);
    if (!exam) return setError('Only sessions for upcoming exams can be moved.');
    const result = validateReschedule(moveText, s.duration_minutes, {
      dayStartHour: Number(startHour),
      dayEndHour: Number(endHour),
      examDueAt: exam.due_at,
    });
    if (!result.ok) return setError(result.error);
    // The server re-checks everything and also enforces overlap and the daily cap.
    const { error: fnError } = await supabase.functions.invoke('reschedule-session', {
      body: {
        session_id: s.id,
        starts_at: result.startsAt,
        tz_offset_minutes: new Date().getTimezoneOffset(),
        day_start_hour: Number(startHour),
        day_end_hour: Number(endHour),
        // Same weekly limit the plan was generated with; skipped if the field is empty.
        weekly_hours: Number(hours) > 0 && Number(hours) <= 80 ? Number(hours) : undefined,
      },
    });
    if (fnError) {
      let message = fnError.message;
      if (fnError instanceof FunctionsHttpError) {
        const body = await fnError.context.json().catch(() => null);
        message = body?.reason ?? body?.error ?? message;
      }
      return setError(message);
    }
    setError(null);
    setMoveId(null);
    setMoveText('');
    load();
  }

  // One section per local calendar day (FR-2.5), sessions already sorted by start.
  const days = sessions.reduce<{ title: string; data: Session[] }[]>((acc, s) => {
    const title = planDayTitle(s.starts_at);
    const last = acc[acc.length - 1];
    if (last?.title === title) last.data.push(s);
    else acc.push({ title, data: [s] });
    return acc;
  }, []);

  const missed = sessions.filter((s) => isOverdueSession(s)).length;
  const progress = planProgress(sessions);
  const upNext = nextUnfinishedSession(sessions);
  const todayTitle = planDayTitle(new Date().toISOString());

  useEffect(() => {
    if (!loaded || scrolledToToday.current || days.length === 0) return;
    const index = todaySectionIndex(days.map((d) => d.title), todayTitle);
    if (index < 0) return;
    scrolledToToday.current = true;
    // Wait a tick so the section headers exist before the list jumps to today.
    const timer = setTimeout(() => {
      listRef.current?.scrollToLocation({ sectionIndex: index, itemIndex: 0, animated: true });
    }, 250);
    return () => clearTimeout(timer);
  }, [loaded, days, todayTitle]);

  const titleOf = (id: string) => exams.find((e) => e.id === id)?.title ?? 'Exam';

  const settings = (
    <>
      <FoldingForm
        open={formOpen || (loaded && sessions.length === 0)}
        onToggle={setFormOpen}
        openLabel="Plan settings"
        title="Plan settings"
      >
        <Text style={styles.label}>Exams to plan for</Text>
        <View style={styles.chips}>
          {loaded && exams.length === 0 && <Text style={styles.meta}>No upcoming exams. Add one in Upcoming.</Text>}
          {exams.map((e, index) => {
            const tone = chipTone(index);
            const on = selected.includes(e.id);
            return (
              <Pressable key={e.id} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
                onPress={() => toggleExam(e.id)}
                style={[styles.chip, { backgroundColor: on ? tone.fg : tone.bg }]}>
                <Text style={{ color: on ? '#fff' : ink, fontWeight: '700' }}>
                  {e.title} · {new Date(e.due_at).toLocaleDateString()}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Field label="Study hours per week" placeholder="10" hint="1 to 80" keyboardType="numeric"
          value={hours} onChangeText={setHours} />
        <Text style={styles.label}>Daily study window</Text>
        <Text style={styles.meta}>
          Sessions can start at or after the earliest hour and must end by the latest hour. Use whole hours, at least 2 hours apart.
        </Text>
        <View style={styles.windowFields}>
          <Field label="Earliest start hour" hint="0 to 23" keyboardType="numeric"
            value={startHour} onChangeText={setStartHour} style={styles.hourField} />
          <Field label="Latest end hour" hint="1 to 24" keyboardType="numeric"
            value={endHour} onChangeText={setEndHour} style={styles.hourField} />
        </View>
        <Field label="Topics (optional)" placeholder="recursion, graphs, sorting"
          value={topics} onChangeText={setTopics} maxLength={500} />
        {replaceCount > 0 ? (
          <View style={styles.confirm}>
            <Text style={styles.confirmText}>{replaceConfirmText(replaceCount)}</Text>
            <Pressable accessibilityRole="button" style={[styles.button, busy && styles.disabled]}
              onPress={() => generate()} disabled={busy}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Replace unfinished sessions</Text>}
            </Pressable>
            <Pressable accessibilityRole="button" style={styles.secondary} onPress={() => setReplaceCount(0)} disabled={busy}>
              <Text style={styles.link}>Cancel</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable accessibilityRole="button" style={[styles.button, busy && styles.disabled]} onPress={askGenerate} disabled={busy}>
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Generate plan</Text>}
          </Pressable>
        )}
        <Pressable accessibilityRole="button" style={[styles.secondary, busy && styles.disabled]} onPress={() => generate(true)} disabled={busy}>
          <Text style={styles.link}>Rebalance remaining sessions</Text>
        </Pressable>
      </FoldingForm>
      <FocusTimer />
      <BusyTimes blocks={busyTimes} onChanged={load} />
      {missed > 0 && (
        <View style={styles.overdueBanner}>
          <Text style={styles.overdueTitle}>
            {missed} unfinished session{missed === 1 ? '' : 's'} {missed === 1 ? 'is' : 'are'} overdue
          </Text>
          <Pressable accessibilityRole="button" onPress={() => setFormOpen(true)} style={styles.secondary}>
            <Text style={styles.link}>Reschedule overdue sessions</Text>
          </Pressable>
        </View>
      )}
      {error && <Text style={styles.error}>{error}</Text>}
    </>
  );

  return (
    <View style={styles.container}>
      <View style={styles.progressCard}>
        <Text style={styles.label}>{progress.done} of {progress.total} sessions done</Text>
        <View
          accessibilityRole="progressbar"
          accessibilityLabel={`${progress.done} of ${progress.total} sessions done`}
          aria-valuemin={0}
          aria-valuemax={progress.total}
          aria-valuenow={progress.done}
          style={styles.track}
        >
          <View style={[styles.fill, { width: `${progress.pct}%` }]} />
        </View>
      </View>
      {upNext && (
        <View style={styles.upNext}>
          <Text style={styles.label}>Up next</Text>
          <Text style={styles.itemTitle}>{upNext.topic}</Text>
          <Text style={styles.meta}>
            {titleOf(upNext.exam_id)} · {new Date(upNext.starts_at).toLocaleString([], {
              weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
            })} · {upNext.duration_minutes} min
          </Text>
          <Pressable accessibilityRole="button" style={styles.button} onPress={() => toggleSession(upNext)}>
            <Text style={styles.buttonText}>Mark done</Text>
          </Pressable>
        </View>
      )}
      <SectionList
        ref={listRef}
        sections={days}
        scrollEventThrottle={100}
        ListHeaderComponent={settings}
        onScroll={(e) => {
          // Fold the settings away once the user scrolls into the plan.
          // Keep them open while the replace confirmation is showing.
          if (formOpen && !busy && replaceCount === 0 && e.nativeEvent.contentOffset.y > 24) setFormOpen(false);
        }}
        keyExtractor={(s) => s.id}
        ListEmptyComponent={loaded ? <Text style={styles.empty}>No study sessions yet.</Text> : <Loading />}
        renderSectionHeader={({ section }) => (
          <Text style={[styles.day, section.title === todayTitle && styles.dayToday]}>
            {section.title === todayTitle ? `${section.title} · Today` : section.title}
          </Text>
        )}
        renderItem={({ item }) => {
          const tone = chipTone(exams.findIndex((e) => e.id === item.exam_id));
          const clash = !item.done && Date.parse(item.starts_at) > Date.now()
            ? clashingBlock(item.starts_at, item.duration_minutes, busyTimes ?? [])
            : undefined;
          return (
          <View style={styles.row}>
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: item.done }}
              accessibilityLabel={`Done: ${item.topic}`}
              onPress={() => toggleSession(item)} style={[styles.badge, { backgroundColor: item.done ? toneGreen.bg : tone.bg }]}>
              <Text style={{ color: item.done ? green : tone.fg, fontWeight: '800' }}>{item.done ? '✓' : '✦'}</Text>
            </Pressable>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[styles.itemTitle, item.done && styles.done]}>{item.topic}</Text>
              {isOverdueSession(item) && <Text style={styles.overdueBadge}>Overdue</Text>}
              <Text style={styles.meta}>
                {titleOf(item.exam_id)} · {new Date(item.starts_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {item.duration_minutes} min
              </Text>
              {clash && <Text style={styles.error}>Clashes with a busy time: {clash.label}</Text>}
              {!item.done && (
                <Pressable accessibilityRole="button" style={tap} onPress={() => { setMoveId(moveId === item.id ? null : item.id); setMoveText(''); }}>
                  <Text style={styles.link}>Reschedule</Text>
                </Pressable>
              )}
              {moveId === item.id && (
                <>
                <View style={styles.window}>
                  <TextInput accessibilityLabel="New date and time" style={[styles.input, { flex: 1 }]} placeholder="YYYY-MM-DD HH:MM"
                    value={moveText} onChangeText={setMoveText} />
                  <Pressable accessibilityRole="button" style={[styles.moveButton, moving && styles.disabled]} disabled={moving} onPress={() => submitMove(() => reschedule(item))}>
                    <Text style={styles.buttonText}>{moving ? 'Moving…' : 'Move'}</Text>
                  </Pressable>
                </View>
                <Text style={styles.meta}>Format: YYYY-MM-DD HH:MM, for example 2026-12-15 14:00.</Text>
                </>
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
  container: { flex: 1 },
  notice: { marginBottom: 10 },
  progressCard: { gap: 8, backgroundColor: card, borderRadius: 18, padding: 14, marginBottom: 10, boxShadow: cardShadow },
  track: { height: 10, borderRadius: 5, backgroundColor: '#f4f1ea', overflow: 'hidden' },
  fill: { height: 10, borderRadius: 5, backgroundColor: coral },
  overdueBanner: { gap: 8, backgroundColor: '#fff4f0', borderRadius: 18, padding: 14, marginBottom: 10 },
  overdueTitle: { color: coral, fontWeight: '800' },
  overdueBadge: { color: coral, fontWeight: '800', fontSize: 12 },
  day: { fontWeight: '800', fontSize: 16, color: ink, paddingTop: 8, paddingBottom: 8 },
  dayToday: { color: coral, backgroundColor: '#fff4f0', borderRadius: 12, paddingHorizontal: 10 },
  upNext: {
    gap: 6, backgroundColor: card, borderRadius: 18, padding: 14, marginBottom: 10, boxShadow: cardShadow,
  },
  link: { color: coral, fontWeight: '700' },
  moveButton: { backgroundColor: coral, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 12 },
  label: { fontWeight: '700', fontSize: 13, color: ink },
  window: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  windowFields: { flexDirection: 'row', gap: 10 },
  hourField: { flex: 1 },
  confirm: { gap: 8 },
  confirmText: { color: ink, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 10, minHeight: 44, justifyContent: 'center' },
  input: { backgroundColor: '#f4f1ea', borderRadius: 16, padding: 14, fontSize: 16, color: ink },
  button: { backgroundColor: coral, borderRadius: 999, padding: 14, alignItems: 'center' },
  disabled: { opacity: 0.6 },
  secondary: { backgroundColor: '#fff4f0', borderRadius: 999, padding: 14, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '700' },
  error: { color: '#b00020' },
  empty: { color: muted, textAlign: 'center', marginTop: 24 },
  row: {
    flexDirection: 'row', gap: 12, alignItems: 'flex-start',
    backgroundColor: card, borderRadius: 18, padding: 14, marginBottom: 10, boxShadow: cardShadow,
  },
  badge: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  itemTitle: { fontWeight: '800', color: ink },
  done: { textDecorationLine: 'line-through', color: muted },
  meta: { color: muted },
});
