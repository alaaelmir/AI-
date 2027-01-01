import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Copilot from '../components/Copilot';
import Performance from '../components/Performance';
import { ErrorNotice } from '../components/Form';
import { CalendarEntry, dayKey, groupByDay, monthGrid, shiftMonth } from '../lib/calendar';
import { buildDashboard } from '../lib/dashboard';
import { firstName, greetingFor, tap } from '../lib/design';
import { useTheme } from '../lib/ThemeProvider';
import type { Colors } from '../lib/theme';
import { daysLeft } from '../lib/dates';
import { badges, currentStreak, DEFAULT_WEEKLY_GOAL, totalXp, weekXp, XpEvent } from '../lib/rewards';
import { studyToday, TodayEntry } from '../lib/today';
import { supabase } from '../lib/supabase';
import { COURSE_COLUMNS, Course, DOC_COLUMNS, Doc, ITEM_COLUMNS, Item, StudySession, TASK_COLUMNS, Task } from '../lib/types';
import { Attempt } from '../lib/weak-topics';

type OpenTab = 'upcoming' | 'plan' | 'profile' | 'groups';

function kindOf(c: Colors): Record<CalendarEntry['kind'], { color: string; tint: string; label: string; dest: OpenTab }> {
  return {
    exam: { color: c.chips[0].fg, tint: c.tint.pink, label: 'Exam', dest: 'upcoming' },
    assignment: { color: c.green, tint: c.tint.yellow, label: 'Assignment', dest: 'upcoming' },
    session: { color: c.accent, tint: c.tint.blue, label: 'Study', dest: 'plan' },
    task: { color: c.teal, tint: c.tint.olive, label: 'Group task', dest: 'groups' },
  };
}
const LOAD_FAILED = 'Could not load your week. Check your connection and try again.';
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function DashboardScreen({ name, email, onOpen }: {
  name: string;
  email: string;
  onOpen: (tab: OpenTab) => void;
}) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  const KIND = kindOf(c);
  const { width } = useWindowDimensions();
  const wide = width >= 1100;
  const phone = width < 720;
  const [items, setItems] = useState<Item[]>([]);
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [myTasks, setMyTasks] = useState<(Task & { project_title: string })[]>([]);
  // null hides the card: rewards are switched off, or could not be loaded.
  const [rewards, setRewards] = useState<{ events: XpEvent[]; goal: number } | null>(null);
  const [logs, setLogs] = useState<{ started_at: string; focus_minutes: number; completed: boolean }[]>([]);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [attempts, setAttempts] = useState<(Attempt & { score: number; total: number })[]>([]);
  const [analyticsFailed, setAnalyticsFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const today = new Date();
  const [view, setView] = useState({ year: today.getFullYear(), month: today.getMonth() });
  const [hoverDay, setHoverDay] = useState<string | null>(null);
  const [pickedDay, setPickedDay] = useState(dayKey(today));

  const fetchAll = useCallback(async () => {
    const { data: auth } = await supabase.auth.getUser();
    const [i, s, c, g, x, r, f, d, q] = await Promise.all([
      supabase.from('items').select(ITEM_COLUMNS),
      supabase.from('study_sessions').select('id, exam_id, topic, starts_at, duration_minutes, done'),
      supabase.from('courses').select(COURSE_COLUMNS),
      supabase.from('tasks').select(`${TASK_COLUMNS}, group_projects(title)`)
        .eq('assignee_id', auth.user?.id ?? '').neq('status', 'DONE').order('due_at'),
      // Newest first: the API caps the rows, and the streak and week need the recent ones.
      supabase.from('xp_events').select('kind, points, created_at').order('created_at', { ascending: false }),
      supabase.from('reward_settings').select('enabled, weekly_goal').maybeSingle(),
      supabase.from('focus_logs').select('started_at, focus_minutes, completed'),
      supabase.from('documents').select(DOC_COLUMNS).eq('status', 'READY'),
      supabase.from('quiz_attempts').select('document_id, answers, score, total, created_at')
        .order('created_at', { ascending: false }),
    ]);
    const failed = i.error ?? s.error ?? c.error ?? g.error;
    if (failed) { setError(LOAD_FAILED); setReady(true); return; }
    const live = new Set((c.data ?? []).filter((x) => !x.archived).map((x) => x.id));
    const liveItems = ((i.data ?? []) as Item[]).filter((x) => live.has(x.course_id));
    const liveIds = new Set(liveItems.map((x) => x.id));
    setItems(liveItems);
    setSessions(((s.data ?? []) as StudySession[]).filter((x) => liveIds.has(x.exam_id)));
    setCourses(c.data ?? []);
    setMyTasks(((g.data ?? []) as unknown as (Task & { group_projects: { title: string } | null })[]).map(
      ({ group_projects, ...t }) => ({ ...t, project_title: group_projects?.title ?? '' }),
    ));
    setRewards(x.error || r.error || r.data?.enabled === false
      ? null
      : { events: (x.data ?? []) as XpEvent[], goal: r.data?.weekly_goal ?? DEFAULT_WEEKLY_GOAL });
    setAnalyticsFailed(!!(f.error || d.error || q.error));
    setLogs(f.error ? [] : (f.data ?? []) as { started_at: string; focus_minutes: number; completed: boolean }[]);
    setDocs(d.error ? [] : ((d.data ?? []) as Doc[]).filter((doc) => live.has(doc.course_id)));
    setAttempts(q.error ? [] : (q.data ?? []) as (Attempt & { score: number; total: number })[]);
    setError(null);
    setReady(true);
  }, []);

  const load = useCallback(async () => {
    try { await fetchAll(); } catch { setError(LOAD_FAILED); setReady(true); }
  }, [fetchAll]);

  const retry = () => { setError(null); setReady(false); load(); };

  useEffect(() => { load(); }, [load]);

  const byDay = useMemo(() => {
    const codeOf = (id: string) => courses.find((c) => c.id === id)?.code ?? '';
    const examOf = new Map(items.map((i) => [i.id, i]));
    const entries: CalendarEntry[] = [
      ...items.map((i) => ({
        key: i.id, kind: i.type, title: i.title, detail: codeOf(i.course_id), at: i.due_at, done: i.done,
      })),
      ...sessions.map((s) => ({
        key: s.id, kind: 'session' as const, title: s.topic,
        detail: `${examOf.get(s.exam_id)?.title ?? 'Exam'} · ${s.duration_minutes} min`, at: s.starts_at, done: s.done,
      })),
      ...myTasks.map((t) => ({
        key: t.id, kind: 'task' as const, title: t.description, detail: t.project_title, at: t.due_at, done: false,
      })),
    ];
    return groupByDay(entries);
  }, [items, sessions, myTasks, courses]);

  if (error) return <View style={styles.errorBox}><ErrorNotice message={error} onRetry={retry} /></View>;
  if (!ready) return <Text style={styles.loading}>Loading your week…</Text>;

  const dash = buildDashboard(items, sessions);
  const shownDay = hoverDay ?? pickedDay;
  const shownEntries = byDay.get(shownDay) ?? [];
  const next = items
    .filter((i) => !i.done)
    .sort((a, b) => a.due_at.localeCompare(b.due_at))
    .slice(0, 5);
  const cells = monthGrid(view.year, view.month);
  const monthTitle = new Date(view.year, view.month, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const todayKey = dayKey(today);
  const studyHours = Math.round(dash.weekSessionHours * 10) / 10;
  const focus = studyToday(items, sessions, today);
  // Course code for items; exam title and start time for sessions.
  const contextOf = (e: TodayEntry) => e.kind === 'session'
    ? `${new Date(e.startsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · ${items.find((i) => i.id === e.examId)?.title ?? 'Exam'}`
    : courses.find((c) => c.id === e.courseId)?.code ?? '';
  const totalItems = dash.doneCount + dash.openCount;
  const progressPct = totalItems === 0 ? 0 : Math.round((dash.doneCount / totalItems) * 100);

  return (
    <ScrollView style={styles.body} contentContainerStyle={[styles.page, phone && styles.pagePhone]}>
      <View style={[styles.split, wide && styles.splitRow]}>
        <View style={[styles.column, wide && styles.mainColumn]}>
        <View>
          <Text accessibilityRole="header" style={styles.greeting}>{greetingFor(today)}, {firstName(name, email)}</Text>
          <Text style={styles.meta}>{today.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</Text>
        </View>

        <View style={styles.statRow}>
          <StatCard tone={{ bg: c.tint.olive, fg: c.ink }} icon="due" value={String(dash.dueSoon.length)} label="Due this week" onPress={() => onOpen('upcoming')} />
          <StatCard tone={{ bg: c.tint.pink, fg: c.ink }} icon="late" value={String(dash.overdue.length)} label="Overdue" onPress={() => onOpen('upcoming')} />
          <StatCard tone={{ bg: c.tint.yellow, fg: c.ink }} icon="clock" value={`${studyHours}h`} label="Study planned this week" onPress={() => onOpen('plan')} />
          <StatCard tone={{ bg: c.tint.blue, fg: c.ink }} icon="bars" value={`${progressPct}%`} label="Overall progress" onPress={() => onOpen('upcoming')} />
        </View>

        <View style={[styles.panel, { backgroundColor: c.tint.pink }]}>
          <Text accessibilityRole="header" style={styles.section}>Study today</Text>
          {focus.length === 0 && <Text style={styles.meta}>Nothing to do today. No sessions, overdue work or deadlines in the next two weeks.</Text>}
          {focus.map((e) => (
            <Pressable key={e.id} accessibilityRole="button" onPress={() => onOpen(KIND[e.kind].dest)} style={[styles.entry, tap]}>
              <View style={[styles.bar, { backgroundColor: KIND[e.kind].color }]} />
              <View style={{ flex: 1 }}>
                <Text style={styles.focusTitle} numberOfLines={1}>{e.title}</Text>
                <Text style={styles.small}>{e.reason}{contextOf(e) ? ` · ${contextOf(e)}` : ''}</Text>
              </View>
            </Pressable>
          ))}
        </View>

        {!wide && <Copilot />}

        {rewards && <RewardsCard events={rewards.events} goal={rewards.goal} now={today} />}

        <Performance courses={courses} items={items} sessions={sessions} logs={logs} docs={docs}
          attempts={attempts} failed={analyticsFailed} />
        </View>
        <View style={[styles.column, wide && styles.sideColumn]}>
        <View style={styles.panel}>
          <View style={styles.calHead}>
            <Pressable accessibilityRole="button" accessibilityLabel="Previous month" style={styles.arrow}
              onPress={() => setView(shiftMonth(view.year, view.month, -1))}>
              <Text style={styles.arrowText}>‹</Text>
            </Pressable>
            <Text style={styles.calTitle}>{monthTitle}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Next month" style={styles.arrow}
              onPress={() => setView(shiftMonth(view.year, view.month, 1))}>
              <Text style={styles.arrowText}>›</Text>
            </Pressable>
          </View>
          <View style={styles.grid}>
            {WEEKDAYS.map((d) => <Text key={d} style={styles.weekday}>{d}</Text>)}
            {cells.map((date, index) => {
              if (!date) return <View key={`blank-${index}`} style={styles.cell} />;
              const k = dayKey(date);
              const entries = byDay.get(k) ?? [];
              const kinds = [...new Set(entries.filter((e) => !e.done).map((e) => e.kind))];
              const isToday = k === todayKey;
              const isShown = k === shownDay;
              return (
                <Pressable
                  key={k}
                  accessibilityRole="button"
                  accessibilityLabel={`${date.toDateString()}, ${entries.length} item(s)`}
                  onHoverIn={() => setHoverDay(k)}
                  onHoverOut={() => setHoverDay(null)}
                  onPress={() => setPickedDay(k)}
                  style={[styles.cell, isShown && styles.cellShown]}
                >
                  <View style={[styles.dayNum, isToday && styles.today]}>
                    <Text style={[styles.dayText, isToday && styles.todayText]}>{date.getDate()}</Text>
                  </View>
                  <View style={styles.dots}>
                    {kinds.map((kind) => <View key={kind} style={[styles.dot, { backgroundColor: KIND[kind].color }]} />)}
                  </View>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.legend}>
            {(Object.keys(KIND) as CalendarEntry['kind'][]).map((kind) => (
              <View key={kind} style={styles.legendItem}>
                <View style={[styles.dot, { backgroundColor: KIND[kind].color }]} />
                <Text style={styles.small}>{KIND[kind].label}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.panel}>
          <Text accessibilityRole="header" style={styles.section}>
            {new Date(`${shownDay}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
          </Text>
          {shownEntries.length === 0 ? (
            <Text style={styles.meta}>Nothing planned. Hover or tap a day with dots to see its work.</Text>
          ) : (
            [...shownEntries].sort((x, y) => x.at.localeCompare(y.at)).map((e) => (
              <Pressable key={e.key} accessibilityRole="button" onPress={() => onOpen(KIND[e.kind].dest)} style={styles.slot}>
                <Text style={styles.time}>{new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
                <View style={[styles.slotCard, { backgroundColor: KIND[e.kind].tint }]}>
                  <Text style={[styles.focusTitle, e.done && styles.done]} numberOfLines={1}>{e.title}</Text>
                  <Text style={styles.onTint} numberOfLines={1}>{KIND[e.kind].label}{e.detail ? ` · ${e.detail}` : ''}</Text>
                </View>
              </Pressable>
            ))
          )}
        </View>

        <View style={styles.panel}>
        <View style={styles.sectionHead}>
          <Text accessibilityRole="header" style={styles.section}>Next up</Text>
          <Pressable accessibilityRole="button" style={tap} onPress={() => onOpen('upcoming')}>
            <Text style={styles.link}>View all</Text>
          </Pressable>
        </View>
        {next.length === 0 && <Text style={styles.meta}>No open deadlines.</Text>}
        {next.map((item) => {
          const left = daysLeft(item.due_at);
          return (
            <View key={item.id} style={styles.nextRow}>
              <View style={[styles.dot, { backgroundColor: KIND[item.type].color }]} />
              <Text style={styles.entryTitle} numberOfLines={1}>{item.title}</Text>
              <View style={[styles.pill, { backgroundColor: (left < 0 ? c.chips[0] : c.chips[1]).bg }]}>
                <Text style={[styles.pillText, { color: (left < 0 ? c.chips[0] : c.chips[1]).fg }]}>
                  {left < 0 ? 'Overdue' : left === 0 ? 'Today' : left === 1 ? 'Tomorrow' : `in ${left} days`}
                </Text>
              </View>
            </View>
          );
        })}
        </View>
        {wide && <Copilot />}
        </View>
      </View>
    </ScrollView>
  );
}

function RewardsCard({ events, goal, now }: { events: XpEvent[]; goal: number; now: Date }) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  const week = weekXp(events, now);
  const streak = currentStreak(events, now);
  const earned = badges(events);
  return (
    <View style={styles.panel}>
      <View style={styles.sectionHead}>
        <Text accessibilityRole="header" style={styles.section}>Your progress</Text>
        <Text style={styles.small}>{totalXp(events)} XP in total</Text>
      </View>
      <Text style={styles.focusTitle}>
        {streak === 0 ? 'No streak yet' : `${streak}-day streak`} · {week} of {goal} XP this week{week >= goal ? ' · Goal reached' : ''}
      </Text>
      <View accessibilityRole="progressbar" accessibilityLabel="Weekly goal"
        accessibilityValue={{ min: 0, max: goal, now: Math.min(week, goal) }} style={styles.track}>
        <View style={[styles.fill, { width: `${Math.min(100, Math.round((week / goal) * 100))}%` }]} />
      </View>
      {events.length === 0 && <Text style={styles.meta}>Finish a study session, deadline, group task or quiz to earn XP.</Text>}
      {earned.length > 0 && (
        <View style={styles.badges}>
          {earned.map((name) => (
            <View key={name} style={[styles.pill, { backgroundColor: c.chips[1].bg }]}>
              <Text style={[styles.pillText, { color: c.chips[1].fg }]}>{name}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

type Tone = { bg: string; fg: string };

function StatCard({ tone, icon, value, label, onPress }: {
  tone: Tone;
  icon: 'due' | 'late' | 'clock' | 'bars';
  value: string;
  label: string;
  onPress: () => void;
}) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${value} ${label}`} onPress={onPress}
      style={[styles.statCard, { backgroundColor: tone.bg }]}>
      <View style={styles.statIcon}><StatIcon kind={icon} color={tone.fg} /></View>
      <View style={styles.statText}>
        <Text style={styles.statValue}>{value}</Text>
        <Text style={[styles.statLabel, { color: tone.fg }]}>{label}</Text>
      </View>
    </Pressable>
  );
}

// Small line icons drawn with Views (no icon library in the app).
function StatIcon({ kind, color }: { kind: 'due' | 'late' | 'clock' | 'bars'; color: string }) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  if (kind === 'due') {
    return (
      <View style={{ width: 22, height: 22 }}>
        <View style={{ position: 'absolute', top: 0, left: 5, width: 2, height: 5, borderRadius: 1, backgroundColor: color }} />
        <View style={{ position: 'absolute', top: 0, right: 5, width: 2, height: 5, borderRadius: 1, backgroundColor: color }} />
        <View style={{ marginTop: 3, flex: 1, borderWidth: 2, borderColor: color, borderRadius: 4, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 8, height: 4, borderLeftWidth: 2, borderBottomWidth: 2, borderColor: color, transform: [{ rotate: '-45deg' }], marginTop: -1 }} />
        </View>
      </View>
    );
  }
  if (kind === 'late') {
    return (
      <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: color, alignItems: 'center', justifyContent: 'center', gap: 2 }}>
        <View style={{ width: 2, height: 7, borderRadius: 1, backgroundColor: color }} />
        <View style={{ width: 2, height: 2, borderRadius: 1, backgroundColor: color }} />
      </View>
    );
  }
  if (kind === 'clock') {
    return (
      <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: color }}>
        <View style={{ position: 'absolute', left: 8, top: 3, width: 2, height: 7, borderRadius: 1, backgroundColor: color }} />
        <View style={{ position: 'absolute', left: 8, top: 8, width: 6, height: 2, borderRadius: 1, backgroundColor: color }} />
      </View>
    );
  }
  return (
    <View style={{ width: 22, height: 22, flexDirection: 'row', alignItems: 'flex-end', gap: 3 }}>
      {[8, 13, 18].map((h) => <View key={h} style={{ width: 4, height: h, borderRadius: 2, backgroundColor: color }} />)}
    </View>
  );
}

function makeStyles(c: Colors) {
  return StyleSheet.create({
  statRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  statCard: { flex: 1, minWidth: 150, flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 20, padding: 16 },
  statIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' },
  statText: { flexShrink: 1 },
  statValue: { fontSize: 24, fontWeight: '800', color: c.ink },
  statLabel: { fontWeight: '600', fontSize: 13 },
  body: { flex: 1 },
  page: { padding: 22, gap: 18, paddingBottom: 32 },
  pagePhone: { padding: 16, paddingBottom: 24 },
  greeting: { fontSize: 28, fontWeight: '800', color: c.ink },
  split: { gap: 18 },
  splitRow: { flexDirection: 'row', alignItems: 'flex-start' },
  column: { gap: 18 },
  mainColumn: { flex: 1, minWidth: 0 },
  sideColumn: { width: 360 },
  slot: { flexDirection: 'row', gap: 10 },
  time: { width: 64, color: c.muted, fontSize: 12, paddingTop: 12 },
  slotCard: { flex: 1, borderRadius: 16, padding: 12 },
  onTint: { color: c.ink, fontSize: 12 },
  panel: { backgroundColor: c.card, borderRadius: 22, padding: 18, gap: 10, boxShadow: c.shadow },
  calHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  calTitle: { fontSize: 18, fontWeight: '800', color: c.ink },
  arrow: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.cream, alignItems: 'center', justifyContent: 'center' },
  arrowText: { fontSize: 18, fontWeight: '700', color: c.ink },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  weekday: { width: `${100 / 7}%`, textAlign: 'center', color: c.muted, fontSize: 12, paddingBottom: 6 },
  cell: { width: `${100 / 7}%`, height: 52, alignItems: 'center', paddingTop: 4, gap: 4, borderRadius: 12 },
  cellShown: { backgroundColor: c.cream },
  dayNum: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  dayText: { color: c.ink, fontWeight: '600' },
  today: { backgroundColor: c.ink },
  todayText: { color: c.onAccent },
  dots: { flexDirection: 'row', gap: 3 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 10 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  section: { fontSize: 17, fontWeight: '800', color: c.ink },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  entry: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 6 },
  bar: { width: 4, alignSelf: 'stretch', borderRadius: 2 },
  entryTitle: { flex: 1, fontWeight: '700', color: c.ink },
  focusTitle: { fontWeight: '700', color: c.ink },
  done: { textDecorationLine: 'line-through', color: c.muted },
  nextRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: c.line },
  link: { color: c.coral, fontWeight: '700' },
  small: { color: c.muted, fontSize: 12 },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  pillText: { fontSize: 12, fontWeight: '700' },
  track: { height: 10, borderRadius: 5, backgroundColor: c.cream, overflow: 'hidden' },
  fill: { height: 10, borderRadius: 5, backgroundColor: c.accent },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  meta: { color: c.muted },
  errorBox: { padding: 22 },
  loading: { color: c.muted, padding: 22 },
  });
}
