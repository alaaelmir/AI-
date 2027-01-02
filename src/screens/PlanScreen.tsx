import { FunctionsHttpError } from '@supabase/supabase-js';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Loading, useFirstLoad, useSubmit } from '../components/Busy';
import { BusyTimes } from '../components/BusyTimes';
import { Field } from '../components/Form';
import FocusTimer from '../components/FocusTimer';
import StreakCard from '../components/StreakCard';
import { isOverdueSession, planProgress, replaceConfirmText, sessionsToReplace } from '../lib/plan';
import { DEFAULT_FILTER, PlanFilter, planDays, planWeek, relativeDay, sessionStatus } from '../lib/plan-view';
import { validateReschedule } from '../lib/reschedule';
import { tap } from '../lib/design';
import { DEFAULT_WEEKLY_GOAL, XpEvent } from '../lib/rewards';
import { chipTone } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import type { Colors } from '../lib/theme';
import { supabase } from '../lib/supabase';
import { BusyTime, clashingBlock } from '../lib/timetable';
import { ITEM_COLUMNS, Item, StudySession as Session } from '../lib/types';
import { BUSY_MESSAGE } from '../lib/provider';

const STATUS_LABELS = { done: 'Done', overdue: 'Overdue', today: 'Today', upcoming: '' };
const STATUS_FILTERS = [['todo', 'To do'], ['done', 'Done'], ['all', 'All']] as const;
const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

type ExamName = { id: string; title: string; course_id: string };
type CourseName = { id: string; code: string; name: string; archived: boolean };

const MESSAGES: Record<string, string> = {
  ProviderBusy: BUSY_MESSAGE,
  NoUpcomingExams: 'No upcoming exams selected. Add an exam first.',
  PlanGenerationFailed: 'The AI did not return a valid plan. Try again.',
  LlmNotConfigured: 'The AI service is not set up yet.',
  PlanChanged: 'Your plan changed while this was running. Try again.',
  NothingToRebalance: 'No unfinished sessions to rebalance for the selected exams.',
  RateLimited: 'Daily limit reached (20 plans). Try again tomorrow.',
};

export default function PlanScreen() {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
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
  const [emergency, setEmergency] = useState(false);
  const [replaceCount, setReplaceCount] = useState(0);
  // Names for every session's exam, past and finished ones too (#94).
  const [names, setNames] = useState<{ exams: ExamName[]; courses: CourseName[] }>({ exams: [], courses: [] });
  const [filter, setFilter] = useState(DEFAULT_FILTER);
  const [view, setView] = useState<'list' | 'week'>('list');
  const [weekOffset, setWeekOffset] = useState(0);
  const [openedDays, setOpenedDays] = useState<ReadonlySet<string>>(new Set<string>());
  // Same breakpoints as Upcoming.
  const { width } = useWindowDimensions();
  const phone = width < 720;
  const stacked = width < 1100;
  // null hides the card: rewards are switched off, or could not be loaded.
  const [rewards, setRewards] = useState<{ events: XpEvent[]; goal: number } | null>(null);

  const load = useCallback(async () => {
    const [e, s, b, p, ev, rs] = await Promise.all([
      supabase.from('items').select(ITEM_COLUMNS)
        .eq('type', 'exam').eq('done', false).gt('due_at', new Date().toISOString()).order('due_at'),
      supabase.from('study_sessions').select('id, exam_id, topic, starts_at, duration_minutes, done')
        .order('starts_at'),
      supabase.from('busy_times').select('id, label, weekday, start_minute, end_minute'),
      supabase.auth.getUser().then(async ({ data }) => {
        if (!data.user) return { data: null, error: null };
        return supabase.from('profiles').select('emergency_study').eq('id', data.user.id).maybeSingle();
      }),
      // Newest first: the API caps the rows, and the streak and week need the recent ones.
      supabase.from('xp_events').select('kind, points, created_at').order('created_at', { ascending: false }),
      supabase.from('reward_settings').select('enabled, weekly_goal').maybeSingle(),
    ]);
    if (!p.error) setEmergency(p.data?.emergency_study === true);
    setRewards(ev.error || rs.error || rs.data?.enabled === false
      ? null
      : { events: (ev.data ?? []) as XpEvent[], goal: rs.data?.weekly_goal ?? DEFAULT_WEEKLY_GOAL });
    // Reported inside its own section: the plan itself can still be shown.
    setBusyTimes(b.error ? null : b.data ?? []);
    if (e.error || s.error) { setError('Could not load your plan. Check your connection and try again.'); return; }
    setExams((e.data ?? []) as Item[]);
    setSessions(s.data ?? []);
    // Read only: the exams and courses of the sessions, to name them on the cards.
    const ids = [...new Set((s.data ?? []).map((row) => row.exam_id))];
    if (ids.length === 0) return;
    const [x, c] = await Promise.all([
      supabase.from('items').select('id, title, course_id').in('id', ids).order('due_at'),
      supabase.from('courses').select('id, code, name, archived').order('code'),
    ]);
    if (x.error || c.error) { setError('Could not load exam and course names.'); return; }
    setNames({ exams: x.data as ExamName[], courses: c.data as CourseName[] });
  }, []);

  const loaded = useFirstLoad(load);
  const [moving, submitMove] = useSubmit();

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

  const missed = sessions.filter((s) => isOverdueSession(s)).length;
  const progress = planProgress(sessions);
  const now = new Date();
  const courseOf = new Map(names.exams.map((x) => [x.id, x.course_id]));
  const weekTodo = planWeek(sessions, DEFAULT_FILTER, courseOf, now, 0).reduce((sum, d) => sum + d.total, 0);
  // One section per local calendar day (FR-2.5), filtered. To do leaves finished days out.
  const days = planDays(sessions, filter, courseOf, now, openedDays).filter((d) => filter.status !== 'todo' || !d.finished);
  // Nothing to lay out without sessions: both views then show the empty message.
  const sections = view === 'week' && sessions.length > 0
    ? planWeek(sessions, filter, courseOf, now, weekOffset)
    : days;

  const titleOf = (id: string) => (names.exams.find((x) => x.id === id) ?? exams.find((e) => e.id === id))?.title ?? 'Exam';
  const liveCourses = names.courses.filter((c) => !c.archived);
  const courseFor = (examId: string) => names.courses.find((c) => c.id === courseOf.get(examId));
  // The same colour the course has on the other screens.
  const toneFor = (courseId?: string) => chipTone(c, Math.max(0, liveCourses.findIndex((c) => c.id === courseId)));

  const toggleDay = (key: string) => setOpenedDays((cur) => {
    const next = new Set(cur);
    if (!next.delete(key)) next.add(key);
    return next;
  });

  const filtering = filter.status !== 'todo' || filter.courseId !== 'all';
  const filterCourses = names.courses.filter((course) => names.exams.some((x) => x.course_id === course.id));

  const streakCard = rewards && <StreakCard events={rewards.events} goal={rewards.goal} now={now} />;

  const panel = formOpen ? (
    <View style={[styles.form, stacked && styles.formStacked]}>
      <View style={styles.formHead}>
        <Text accessibilityRole="header" style={styles.formTitle}>Plan settings</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Close form" onPress={() => setFormOpen(false)} style={tap}>
          <Text style={styles.link}>Close</Text>
        </Pressable>
      </View>
      <Text style={styles.label}>Exams to plan for</Text>
      <View style={styles.chips}>
        {loaded && exams.length === 0 && <Text style={styles.meta}>No upcoming exams. Add one in Upcoming.</Text>}
        {exams.map((e, index) => {
          const tone = chipTone(c, index);
          const on = selected.includes(e.id);
          return (
            <Pressable key={e.id} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
              onPress={() => toggleExam(e.id)}
              style={[styles.chip, { backgroundColor: on ? tone.fg : tone.bg }]}>
              <Text style={{ color: on ? c.onAccent : c.ink, fontWeight: '700' }}>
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
      <Pressable accessibilityRole="switch" accessibilityState={{ checked: emergency }}
        onPress={async () => {
          const next = !emergency;
          const { data } = await supabase.auth.getUser();
          if (!data.user) return;
          const { error: saveErr } = await supabase.from('profiles').update({ emergency_study: next }).eq('id', data.user.id);
          if (saveErr) setError('Could not save emergency study mode. The database change may not be applied yet.');
          else setEmergency(next);
        }}
        style={styles.secondary}>
        <Text style={styles.link}>{emergency ? 'Emergency study mode is on' : 'Turn on emergency study mode'}</Text>
      </Pressable>
      <Text style={styles.meta}>
        {emergency
          ? 'Up to 5 hours a day, with a 10 minute break between sessions. Sleep hours stay inside your study window. After a session, use the lecture quiz as practice.'
          : 'Off: at most 3 hours of study a day. Turn this on only when an exam is close.'}
      </Text>
      {replaceCount > 0 ? (
        <View style={styles.confirm}>
          <Text style={styles.confirmText}>{replaceConfirmText(replaceCount)}</Text>
          <Pressable accessibilityRole="button" style={[styles.button, busy && styles.disabled]}
            onPress={() => generate()} disabled={busy}>
            {busy ? <ActivityIndicator color={c.onAccent} /> : <Text style={styles.buttonText}>Replace unfinished sessions</Text>}
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.secondary} onPress={() => setReplaceCount(0)} disabled={busy}>
            <Text style={styles.link}>Cancel</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable accessibilityRole="button" style={[styles.button, busy && styles.disabled]} onPress={askGenerate} disabled={busy}>
          {busy ? <ActivityIndicator color={c.onAccent} /> : <Text style={styles.buttonText}>Generate plan</Text>}
        </Pressable>
      )}
      <Pressable accessibilityRole="button" style={[styles.secondary, busy && styles.disabled]} onPress={() => generate(true)} disabled={busy}>
        <Text style={styles.link}>Rebalance remaining sessions</Text>
      </Pressable>
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  ) : null;

  function renderCard(item: Session) {
    const course = courseFor(item.exam_id);
    const tone = toneFor(course?.id);
    const state = sessionStatus(item, now);
    const overdue = state === 'overdue';
    const start = new Date(item.starts_at);
    const clash = !item.done && start.getTime() > Date.now()
      ? clashingBlock(item.starts_at, item.duration_minutes, busyTimes ?? [])
      : undefined;
    return (
      <View key={item.id} style={[styles.item, overdue && styles.itemOverdue]}>
        <View style={[styles.date, { backgroundColor: overdue ? c.warm : tone.bg }]}>
          <Text style={[styles.dateDay, { color: overdue ? c.danger : tone.fg }]}>{start.getDate()}</Text>
          <Text style={[styles.dateMonth, { color: overdue ? c.danger : tone.fg }]}>{start.toLocaleString('en', { month: 'short' })}</Text>
        </View>
        <View style={styles.itemBody}>
          <View style={styles.itemTop}>
            <Text style={[styles.itemTitle, item.done && styles.done]}>{item.topic}</Text>
            <Text style={[styles.when, overdue && styles.overdue]}>{STATUS_LABELS[state] || capitalise(relativeDay(item.starts_at, now))}</Text>
          </View>
          <Text style={styles.meta}>
            {[
              course?.name || course?.code || '',
              titleOf(item.exam_id),
              start.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              `${item.duration_minutes} min`,
            ].filter(Boolean).join(' · ')}
          </Text>
          {clash && <Text style={styles.error}>Clashes with a busy time: {clash.label}</Text>}
          <View style={styles.actions}>
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: item.done }} aria-checked={item.done}
              accessibilityLabel={`Done: ${item.topic}`} onPress={() => toggleSession(item)}
              style={item.done ? styles.editBtn : styles.doneBtn}>
              <Text style={item.done ? styles.action : styles.doneText}>{item.done ? 'Not done' : 'Done'}</Text>
            </Pressable>
            {!item.done && (
              <Pressable accessibilityRole="button" style={styles.editBtn}
                onPress={() => { setError(null); setMoveId(moveId === item.id ? null : item.id); setMoveText(''); }}>
                <Text style={styles.action}>Reschedule</Text>
              </Pressable>
            )}
          </View>
          {moveId === item.id && (
            <>
              <View style={styles.window}>
                <TextInput accessibilityLabel="New date and time" style={[styles.input, { flex: 1 }]} placeholder="YYYY-MM-DD HH:MM"
                  placeholderTextColor={c.muted} value={moveText} onChangeText={setMoveText} />
                <Pressable accessibilityRole="button" style={[styles.pri, moving && styles.disabled]} disabled={moving} onPress={() => submitMove(() => reschedule(item))}>
                  <Text style={styles.priText}>{moving ? 'Moving…' : 'Move'}</Text>
                </Pressable>
              </View>
              <Text style={styles.meta}>Format: YYYY-MM-DD HH:MM, for example 2026-12-15 14:00.</Text>
              {error && !formOpen && <Text style={styles.error}>{error}</Text>}
            </>
          )}
        </View>
      </View>
    );
  }

  const counts = [
    { label: 'To do this week', value: String(weekTodo), bg: c.tint.blue, fg: c.ink },
    { label: 'Overdue', value: String(missed), bg: c.chips[0].bg, fg: c.chips[0].fg },
    { label: 'Done', value: `${progress.done}/${progress.total}`, bg: c.chips[2].bg, fg: c.chips[2].fg },
  ];

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
      <View style={[styles.header, phone && styles.headerPhone]}>
        <View style={styles.headerText}>
          <Text accessibilityRole="header" style={[styles.pageTitle, phone && styles.pageTitlePhone]}>Plan</Text>
          <Text style={styles.subtitle}>
            {loaded && sessions.length > 0
              ? `${progress.total - progress.done} session${progress.total - progress.done === 1 ? '' : 's'} to do, soonest first.`
              : 'Your study sessions, soonest first.'}
          </Text>
        </View>
        <Pressable accessibilityRole="button" style={styles.pri} onPress={() => setFormOpen(true)}>
          <Text style={styles.priText}>Plan settings</Text>
        </Pressable>
      </View>
      {error && !formOpen && !moveId && <Text style={styles.error}>{error}</Text>}
      {loaded && (
        <View style={styles.counts}>
          {counts.map((count) => (
            <View key={count.label} style={[styles.count, { backgroundColor: count.bg }]}>
              <Text style={[styles.countNum, { color: count.fg }]}>{count.value}</Text>
              <Text style={[styles.countLabel, { color: count.fg }]}>{count.label}</Text>
            </View>
          ))}
        </View>
      )}
      {missed > 0 && (
        <Pressable accessibilityRole="button" onPress={() => setFormOpen(true)} style={styles.textLink}>
          <Text style={styles.link}>Reschedule overdue sessions</Text>
        </Pressable>
      )}
      <View style={[styles.grid, stacked && styles.gridStacked]}>
        {stacked && panel}
        <View style={styles.mainCol}>
          {!loaded ? <Loading /> : sessions.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No study sessions yet</Text>
              <Text style={styles.emptyText}>Choose your exams and hours, and your plan will appear here.</Text>
              <Pressable accessibilityRole="button" style={styles.pri} onPress={() => setFormOpen(true)}>
                <Text style={styles.priText}>Make a plan</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <View style={styles.filterLine}>
                <View accessibilityRole="radiogroup" accessibilityLabel="Filter by status" style={styles.filters}>
                  {STATUS_FILTERS.map(([value, label]) => (
                    <FilterChip key={value} label={label} selected={filter.status === value}
                      onPress={() => setFilter({ ...filter, status: value })} />
                  ))}
                </View>
                <View accessibilityRole="radiogroup" accessibilityLabel="View" style={styles.filters}>
                  <FilterChip label="List" selected={view === 'list'} onPress={() => setView('list')} />
                  <FilterChip label="Week" selected={view === 'week'} onPress={() => setView('week')} />
                </View>
              </View>
              {filterCourses.length > 1 && (
                <View accessibilityRole="radiogroup" accessibilityLabel="Filter by course" style={styles.filters}>
                  <FilterChip label="All courses" selected={filter.courseId === 'all'}
                    onPress={() => setFilter({ ...filter, courseId: 'all' })} />
                  {filterCourses.map((course) => (
                    <FilterChip key={course.id} label={course.name || course.code} selected={filter.courseId === course.id}
                      onPress={() => setFilter({ ...filter, courseId: course.id })} />
                  ))}
                </View>
              )}
              {view === 'week' && (
                <View style={styles.weekNav}>
                  <Pressable accessibilityRole="button" style={tap} onPress={() => setWeekOffset(weekOffset - 1)}>
                    <Text style={styles.link}>‹ Previous week</Text>
                  </Pressable>
                  {weekOffset !== 0 && (
                    <Pressable accessibilityRole="button" style={tap} onPress={() => setWeekOffset(0)}>
                      <Text style={styles.link}>This week</Text>
                    </Pressable>
                  )}
                  <Pressable accessibilityRole="button" style={tap} onPress={() => setWeekOffset(weekOffset + 1)}>
                    <Text style={styles.link}>Next week ›</Text>
                  </Pressable>
                </View>
              )}
              {sections.length === 0 && (
                <View style={styles.empty}>
                  <Text style={styles.emptyText}>{filtering ? 'No sessions match these filters.' : 'Nothing left to do.'}</Text>
                  {filtering && (
                    <Pressable accessibilityRole="button" style={styles.textLink} onPress={() => setFilter(DEFAULT_FILTER)}>
                      <Text style={styles.link}>Clear filters</Text>
                    </Pressable>
                  )}
                </View>
              )}
              {sections.map((section) => {
                const title = section.isToday ? `Today · ${section.title}` : section.title;
                const open = openedDays.has(section.key);
                return (
                  <View key={section.key} style={styles.section}>
                    {section.finished ? (
                      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} aria-expanded={open}
                        style={styles.textLink} onPress={() => toggleDay(section.key)}>
                        <Text style={styles.groupTitle}>{open ? '▾' : '▸'} {title} · {section.total} done</Text>
                      </Pressable>
                    ) : (
                      <View style={styles.group}>
                        <Text accessibilityRole="header" style={styles.groupTitle}>{title}</Text>
                        <Text style={styles.groupCount}>{section.data.length === 0 ? 'Free' : `${section.hours} h`}</Text>
                      </View>
                    )}
                    {section.data.map(renderCard)}
                  </View>
                );
              })}
            </>
          )}
        </View>
        {/* One element on every width, so the timer and forms keep their state on resize. */}
        <View style={[styles.side, stacked && styles.sideStacked]}>
          {!stacked && panel}
          <FocusTimer />
          <BusyTimes blocks={busyTimes} onChanged={load} />
          {streakCard}
        </View>
      </View>
    </ScrollView>
  );
}

function FilterChip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected }} aria-checked={selected} onPress={onPress}
      style={[styles.filter, selected && styles.filterOn]}>
      <Text style={[styles.filterText, selected && styles.filterTextOn]}>{label}</Text>
    </Pressable>
  );
}

function makeStyles(c: Colors) {
  return StyleSheet.create({
  scroll: { flex: 1 },
  container: { width: '100%', paddingBottom: 28, gap: 18 },
  header: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' },
  headerPhone: { alignItems: 'stretch' },
  headerText: { flexShrink: 1 },
  pageTitle: { fontSize: 32, lineHeight: 36, fontWeight: '800', color: c.ink },
  pageTitlePhone: { fontSize: 26, lineHeight: 30 },
  subtitle: { color: c.muted, marginTop: 6, fontSize: 15 },
  pri: { minHeight: 46, paddingHorizontal: 20, borderRadius: 23, backgroundColor: c.ink, alignItems: 'center', justifyContent: 'center' },
  priText: { color: c.onAccent, fontWeight: '700' },
  grid: { flexDirection: 'row', alignItems: 'flex-start', gap: 20 },
  gridStacked: { flexDirection: 'column' },
  mainCol: { flex: 1, minWidth: 0, width: '100%', gap: 16 },
  counts: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  count: { flexGrow: 1, flexBasis: 140, minWidth: 140, minHeight: 96, borderRadius: 22, padding: 16, justifyContent: 'space-between' },
  countNum: { fontSize: 28, lineHeight: 30, fontWeight: '800' },
  countLabel: { fontWeight: '700', fontSize: 13 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filter: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1.5, borderColor: c.line, alignItems: 'center', justifyContent: 'center', backgroundColor: c.card },
  filterOn: { backgroundColor: c.ink, borderColor: c.ink },
  filterText: { fontWeight: '700', color: c.ink },
  filterTextOn: { color: c.onAccent },
  section: { gap: 10 },
  group: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  groupTitle: { fontSize: 18, fontWeight: '800', color: c.ink },
  groupCount: { color: c.muted, fontSize: 13, fontWeight: '700' },
  item: { backgroundColor: c.card, borderRadius: 20, padding: 14, flexDirection: 'row', gap: 14, boxShadow: c.shadow },
  itemOverdue: { borderWidth: 1.5, borderColor: c.danger },
  date: { width: 58, height: 62, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  dateDay: { fontSize: 22, lineHeight: 24, fontWeight: '800' },
  dateMonth: { fontSize: 12, fontWeight: '700' },
  itemBody: { flex: 1, minWidth: 0, gap: 6 },
  itemTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' },
  itemTitle: { flex: 1, fontSize: 17, fontWeight: '700', color: c.ink },
  when: { fontSize: 13, fontWeight: '700', color: c.ink },
  form: { width: 360, backgroundColor: c.card, borderRadius: 22, padding: 20, gap: 12, boxShadow: c.shadow },
  formStacked: { width: '100%' },
  formHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  formTitle: { fontSize: 18, fontWeight: '800', color: c.ink, flexShrink: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  empty: { backgroundColor: c.card, borderRadius: 22, paddingVertical: 48, paddingHorizontal: 24, alignItems: 'center', gap: 12, boxShadow: c.shadow },
  emptyTitle: { fontSize: 22, fontWeight: '800', color: c.ink },
  emptyText: { color: c.muted, textAlign: 'center', maxWidth: 420 },
  meta: { color: c.muted, fontSize: 14 },
  link: { color: c.ink, fontWeight: '700' },
  error: { color: c.danger },
  overdue: { color: c.danger, fontWeight: '700' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  doneBtn: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, backgroundColor: c.ink, alignItems: 'center', justifyContent: 'center' },
  doneText: { color: c.onAccent, fontWeight: '700', fontSize: 13 },
  editBtn: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1.5, borderColor: c.line, alignItems: 'center', justifyContent: 'center' },
  action: { color: c.ink, fontWeight: '700', fontSize: 13 },
  disabled: { opacity: 0.6 },
  side: { width: 360, gap: 4 },
  sideStacked: { width: '100%' },
  filterLine: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
  weekNav: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 14 },
  textLink: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  done: { textDecorationLine: 'line-through', color: c.muted },
  label: { fontWeight: '700', fontSize: 13, color: c.ink },
  window: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  windowFields: { flexDirection: 'row', gap: 10 },
  hourField: { flex: 1 },
  confirm: { gap: 8 },
  confirmText: { color: c.ink, fontWeight: '600' },
  chip: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 10, minHeight: 44, justifyContent: 'center' },
  input: { minHeight: 44, borderWidth: 1.5, borderColor: c.line, borderRadius: 14, paddingHorizontal: 12, color: c.ink, fontSize: 15 },
  button: { backgroundColor: c.ink, borderRadius: 999, padding: 14, alignItems: 'center' },
  secondary: { borderWidth: 1.5, borderColor: c.line, borderRadius: 999, padding: 14, alignItems: 'center' },
  buttonText: { color: c.onAccent, fontWeight: '700' },
  });
}
