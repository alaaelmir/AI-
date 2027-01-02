import { FunctionsHttpError } from '@supabase/supabase-js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, SectionList, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Loading, useFirstLoad, useSubmit } from '../components/Busy';
import { BusyTimes } from '../components/BusyTimes';
import { Field, FoldingForm } from '../components/Form';
import FocusTimer from '../components/FocusTimer';
import StreakCard from '../components/StreakCard';
import { isOverdueSession, nextUnfinishedSession, planDayTitle, planProgress, replaceConfirmText, sessionsToReplace, todaySectionIndex } from '../lib/plan';
import { DEFAULT_FILTER, PlanFilter, planDays, planWeek, relativeDay, sessionStatus } from '../lib/plan-view';
import { validateReschedule } from '../lib/reschedule';
import { courseMark, tap } from '../lib/design';
import { DEFAULT_WEEKLY_GOAL, XpEvent } from '../lib/rewards';
import { chipTone } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import type { Colors } from '../lib/theme';
import { supabase } from '../lib/supabase';
import { BusyTime, clashingBlock } from '../lib/timetable';
import { ITEM_COLUMNS, Item, StudySession as Session } from '../lib/types';
import { BUSY_MESSAGE } from '../lib/provider';

// The badge says its state in words and a symbol, not by colour alone.
function statusOf(c: Colors) {
  return {
    done: { label: '✓ Done', bg: c.chips[2].bg, fg: c.green },
    overdue: { label: '! Overdue', bg: c.chips[0].bg, fg: c.danger },
    today: { label: '● Today', bg: c.chips[1].bg, fg: c.chips[1].fg },
    upcoming: { label: '○ Upcoming', bg: c.cream, fg: c.ink },
  };
}
const STATUS_FILTERS = [['todo', 'To do'], ['all', 'All'], ['done', 'Done'], ['overdue', 'Overdue']] as const;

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
  const STATUS = statusOf(c);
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
  // Same breakpoint as Upcoming: room for the side rail and two readable cards.
  const columns = useWindowDimensions().width >= 900 ? 2 : 1;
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
  const listRef = useRef<SectionList<Session[]>>(null);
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

  const missed = sessions.filter((s) => isOverdueSession(s)).length;
  const progress = planProgress(sessions);
  const upNext = nextUnfinishedSession(sessions);
  const now = new Date();
  const courseOf = new Map(names.exams.map((x) => [x.id, x.course_id]));
  // One section per local calendar day (FR-2.5), filtered, finished days collapsed.
  const days = planDays(sessions, filter, courseOf, now, openedDays);
  const todayTitle = planDayTitle(now.toISOString());
  // Nothing to lay out without sessions: both views then show the empty message.
  const sections = view === 'week' && sessions.length > 0
    ? planWeek(sessions, filter, courseOf, now, weekOffset)
    : days;

  useEffect(() => {
    // A narrow screen keeps the streak card at the top of the list, so it does not jump past it.
    if (!loaded || columns === 1 || scrolledToToday.current || days.length === 0) return;
    const index = todaySectionIndex(days.map((d) => d.title), todayTitle);
    if (index < 0) return;
    // Wait a tick so the section headers exist before the list jumps to today.
    const timer = setTimeout(() => {
      // Marked here: a re-render before this cancels the timer, and the next one must retry.
      scrolledToToday.current = true;
      listRef.current?.scrollToLocation({ sectionIndex: index, itemIndex: 0, animated: true });
    }, 250);
    return () => clearTimeout(timer);
  }, [loaded, columns, days, todayTitle]);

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

  const filtering = filter.status !== 'todo' || filter.courseId !== 'all' || filter.examId !== 'all';
  const clearFilters = (
    <Pressable accessibilityRole="button" style={tap} onPress={() => setFilter(DEFAULT_FILTER)}>
      <Text style={styles.link}>Clear filters</Text>
    </Pressable>
  );
  const examChoices = names.exams.filter((x) => filter.courseId === 'all' || x.course_id === filter.courseId);
  const filterBar = (
    <View style={styles.filters}>
      <View accessibilityRole="radiogroup" accessibilityLabel="View" style={styles.chips}>
        <FilterChip label="List" selected={view === 'list'} onPress={() => setView('list')} />
        <FilterChip label="Week" selected={view === 'week'} onPress={() => setView('week')} />
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel="Filter by status" style={styles.chips}>
        {STATUS_FILTERS.map(([value, label]) => (
          <FilterChip key={value} label={label} selected={filter.status === value}
            onPress={() => setFilter({ ...filter, status: value as PlanFilter['status'] })} />
        ))}
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel="Filter by course" style={styles.chips}>
        <FilterChip label="All courses" selected={filter.courseId === 'all'}
          onPress={() => setFilter({ ...filter, courseId: 'all', examId: 'all' })} />
        {names.courses.filter((c) => names.exams.some((x) => x.course_id === c.id)).map((c) => (
          <FilterChip key={c.id} label={c.code} selected={filter.courseId === c.id}
            onPress={() => setFilter({ ...filter, courseId: c.id, examId: 'all' })} />
        ))}
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel="Filter by exam" style={styles.chips}>
        <FilterChip label="All exams" selected={filter.examId === 'all'}
          onPress={() => setFilter({ ...filter, examId: 'all' })} />
        {examChoices.map((x) => (
          <FilterChip key={x.id} label={x.title} selected={filter.examId === x.id}
            onPress={() => setFilter({ ...filter, examId: x.id })} />
        ))}
      </View>
      {filtering && clearFilters}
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
    </View>
  );

  const streakCard = rewards && <StreakCard events={rewards.events} goal={rewards.goal} now={now} />;

  const settings = (
    <>
      {columns === 1 && streakCard && <View style={styles.streakInList}>{streakCard}</View>}
      <FoldingForm
        open={formOpen || (loaded && sessions.length === 0)}
        onToggle={setFormOpen}
        openLabel="Plan settings"
        icon={'⚙\uFE0E'}
        title="Plan settings"
      >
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
      {sessions.length > 0 && filterBar}
    </>
  );

  function renderCard(item: Session) {
    const course = courseFor(item.exam_id);
    const tone = toneFor(course?.id);
    const status = STATUS[sessionStatus(item, now)];
    const clash = !item.done && Date.parse(item.starts_at) > Date.now()
      ? clashingBlock(item.starts_at, item.duration_minutes, busyTimes ?? [])
      : undefined;
    return (
      <View key={item.id} style={[styles.row, columns > 1 && styles.cell]}>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: item.done }}
          accessibilityLabel={`Done: ${item.topic}`}
          onPress={() => toggleSession(item)} style={[styles.badge, { backgroundColor: item.done ? c.chips[2].bg : tone.bg }]}>
          <Text style={{ color: item.done ? c.green : tone.fg, fontWeight: '800' }}>{item.done ? '✓' : '✦'}</Text>
        </Pressable>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[styles.itemTitle, item.done && styles.done]}>{item.topic}</Text>
          <View style={styles.tags}>
            <Text style={[styles.tag, { backgroundColor: status.bg, color: status.fg }]}>{status.label}</Text>
            <Text style={styles.meta}>{relativeDay(item.starts_at, now)}</Text>
            {course && (
              <Text style={[styles.tag, { backgroundColor: tone.bg, color: tone.fg }]}>
                {courseMark(course.name, course.code)} · {course.name}
              </Text>
            )}
          </View>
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
  }

  return (
    <View style={styles.container}>
      <View style={columns > 1 && styles.topRow}>
      <View style={columns > 1 && styles.topMain}>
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
      </View>
      {columns > 1 && streakCard && <View style={styles.streakSide}>{streakCard}</View>}
      </View>
      <SectionList
        ref={listRef}
        // A SectionList has no columns, so each of its items is one row of cards.
        sections={sections.map((d) => ({ ...d, data: toRows(d.data, columns) }))}
        scrollEventThrottle={100}
        ListHeaderComponent={settings}
        onScroll={(e) => {
          // Fold the settings away once the user scrolls into the plan.
          // Keep them open while the replace confirmation is showing.
          if (formOpen && !busy && replaceCount === 0 && e.nativeEvent.contentOffset.y > 24) setFormOpen(false);
        }}
        keyExtractor={(row) => row[0].id}
        ListEmptyComponent={!loaded ? <Loading /> : sessions.length === 0
          ? <Text style={styles.empty}>No study sessions yet.</Text>
          : (
            <View style={styles.emptyBox}>
              <Text style={styles.empty}>No sessions match these filters.</Text>
              {filtering && clearFilters}
            </View>
          )}
        renderSectionHeader={({ section }) => {
          const title = section.isToday ? `${section.title} · Today` : section.title;
          if (!section.finished) {
            return <Text style={[styles.day, section.isToday && styles.dayToday]}>{title} · {section.hours} h</Text>;
          }
          const open = openedDays.has(section.key);
          return (
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} aria-expanded={open}
              style={tap} onPress={() => toggleDay(section.key)}>
              <Text style={[styles.day, section.isToday && styles.dayToday]}>
                {open ? '▾' : '▸'} {title} · {section.total} done · {section.hours} h
              </Text>
            </Pressable>
          );
        }}
        renderItem={({ item: row }) => (
          <View style={columns > 1 ? styles.cards : undefined}>
            {row.map(renderCard)}
            {/* Keeps a card that is alone in its row at half width. */}
            {row.length < columns && <View style={[styles.cell, styles.spacer]} />}
          </View>
        )}
      />
    </View>
  );
}

function toRows<T>(list: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
}

function FilterChip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected }} aria-checked={selected} onPress={onPress}
      style={[styles.chip, { backgroundColor: selected ? c.ink : c.card }]}>
      <Text style={{ color: selected ? c.onAccent : c.ink, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}

function makeStyles(c: Colors) {
  return StyleSheet.create({
  filters: { gap: 8, marginBottom: 10, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 10 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  tag: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, fontSize: 12, fontWeight: '700', overflow: 'hidden' },
  emptyBox: { alignItems: 'center' },
  container: { flex: 1, width: '100%', maxWidth: 900, alignSelf: 'center' },
  cards: { flexDirection: 'row', gap: 10 },
  weekNav: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 14 },
  cell: { flex: 1 },
  topRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  topMain: { flex: 1 },
  streakSide: { width: 320, marginBottom: 10 },
  streakInList: { marginBottom: 10 },
  // The card's side padding counts towards its width, so the empty half needs the same.
  spacer: { paddingHorizontal: 14 },
  notice: { marginBottom: 10 },
  progressCard: { gap: 8, backgroundColor: c.card, borderRadius: 18, padding: 14, marginBottom: 10, boxShadow: c.shadow },
  track: { height: 10, borderRadius: 5, backgroundColor: c.cream, overflow: 'hidden' },
  fill: { height: 10, borderRadius: 5, backgroundColor: c.coral },
  overdueBanner: { gap: 8, backgroundColor: c.warm, borderRadius: 18, padding: 14, marginBottom: 10 },
  overdueTitle: { color: c.coral, fontWeight: '800' },
  overdueBadge: { color: c.coral, fontWeight: '800', fontSize: 12 },
  day: { fontWeight: '800', fontSize: 16, color: c.ink, paddingTop: 8, paddingBottom: 8 },
  dayToday: { color: c.coral, backgroundColor: c.warm, borderRadius: 12, paddingHorizontal: 10 },
  upNext: {
    gap: 6, backgroundColor: c.card, borderRadius: 18, padding: 14, marginBottom: 10, boxShadow: c.shadow,
  },
  link: { color: c.coral, fontWeight: '700' },
  moveButton: { backgroundColor: c.coral, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 12 },
  label: { fontWeight: '700', fontSize: 13, color: c.ink },
  window: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  windowFields: { flexDirection: 'row', gap: 10 },
  hourField: { flex: 1 },
  confirm: { gap: 8 },
  confirmText: { color: c.ink, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 10, minHeight: 44, justifyContent: 'center' },
  input: { backgroundColor: c.cream, borderRadius: 16, padding: 14, fontSize: 16, color: c.ink },
  button: { backgroundColor: c.coral, borderRadius: 999, padding: 14, alignItems: 'center' },
  disabled: { opacity: 0.6 },
  secondary: { backgroundColor: c.warm, borderRadius: 999, padding: 14, alignItems: 'center' },
  buttonText: { color: c.onAccent, fontWeight: '700' },
  error: { color: c.danger },
  empty: { color: c.muted, textAlign: 'center', marginTop: 24 },
  row: {
    flexDirection: 'row', gap: 12, alignItems: 'flex-start',
    backgroundColor: c.card, borderRadius: 18, padding: 14, marginBottom: 10, boxShadow: c.shadow,
  },
  badge: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  itemTitle: { fontWeight: '800', color: c.ink },
  done: { textDecorationLine: 'line-through', color: c.muted },
  meta: { color: c.muted },
  });
}
