import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { buildDashboard } from '../lib/dashboard';
import {
  CHIP_TONES, activitySlices, card, conicGradient, coral, courseWash, cream, firstName, greetingFor, initials, ink, muted,
} from '../lib/design';
import { daysLeft } from '../lib/dates';
import { supabase } from '../lib/supabase';
import { Course, ITEM_COLUMNS, Item, StudySession, TASK_COLUMNS, Task } from '../lib/types';

type OpenTab = 'upcoming' | 'plan' | 'profile' | 'groups';

export default function DashboardScreen({ name, email, onOpen }: {
  name: string;
  email: string;
  onOpen: (tab: OpenTab) => void;
}) {
  const { width } = useWindowDimensions();
  const wide = width >= 1280;
  const [items, setItems] = useState<Item[]>([]);
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [myTasks, setMyTasks] = useState<(Task & { project_title: string })[]>([]);
  const [courseId, setCourseId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const load = useCallback(async () => {
    const { data: auth } = await supabase.auth.getUser();
    const [i, s, c, g] = await Promise.all([
      supabase.from('items').select(ITEM_COLUMNS),
      supabase.from('study_sessions').select('id, exam_id, topic, starts_at, duration_minutes, done'),
      supabase.from('courses').select('id, code, name, archived'),
      supabase.from('tasks').select(`${TASK_COLUMNS}, group_projects(title)`)
        .eq('assignee_id', auth.user?.id ?? '').neq('status', 'DONE').order('due_at'),
    ]);
    const failed = i.error ?? s.error ?? c.error ?? g.error;
    if (failed) { setError(failed.message); setReady(true); return; }
    const live = new Set((c.data ?? []).filter((x) => !x.archived).map((x) => x.id));
    const liveItems = ((i.data ?? []) as Item[]).filter((x) => live.has(x.course_id));
    const liveIds = new Set(liveItems.map((x) => x.id));
    setItems(liveItems);
    setSessions(((s.data ?? []) as StudySession[]).filter((x) => liveIds.has(x.exam_id)));
    setCourses(c.data ?? []);
    setMyTasks(((g.data ?? []) as unknown as (Task & { group_projects: { title: string } | null })[]).map(
      ({ group_projects, ...t }) => ({ ...t, project_title: group_projects?.title ?? '' }),
    ));
    setReady(true);
  }, []);

  useEffect(() => { load(); }, [load]);

  const liveCourses = courses.filter((c) => !c.archived);
  const visibleItems = courseId ? items.filter((item) => item.course_id === courseId) : items;
  const visibleSessions = courseId
    ? sessions.filter((session) => visibleItems.some((item) => item.id === session.exam_id))
    : sessions;
  const dash = buildDashboard(visibleItems, visibleSessions);
  const codeOf = (id: string) => courses.find((c) => c.id === id)?.code ?? '';
  const washOf = (id: string) => courseWash(liveCourses.findIndex((c) => c.id === id));

  if (error) return <Text style={styles.error}>{error}</Text>;
  if (!ready) return <Text style={styles.loading}>Loading your week…</Text>;

  const upcoming = upcomingCards(visibleItems, visibleSessions);
  const progress = visibleItems
    .filter((item) => !item.done)
    .sort((a, b) => a.due_at.localeCompare(b.due_at))
    .slice(0, 5);
  const total = dash.doneCount + dash.openCount;
  const pct = total === 0 ? 0 : Math.round((dash.doneCount / total) * 100);
  const later = Math.max(0, dash.openCount - dash.overdue.length - dash.dueSoon.length);
  const slices = activitySlices({
    done: dash.doneCount,
    dueSoon: dash.dueSoon.length,
    overdue: dash.overdue.length,
    later,
  });
  const openSessions = visibleSessions.filter((session) => !session.done).length;

  return (
    <ScrollView style={styles.body} contentContainerStyle={[styles.page, wide && styles.bodyRow]}>
      <View style={styles.mainCol}>
        <View style={styles.header}>
          <Text style={styles.greeting}>{greetingFor(new Date())}, {firstName(name, email)}{'\u00A0'}👋</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Ask AI" style={styles.ask} onPress={() => onOpen('plan')}>
            <Text style={styles.askText}>✦  Ask AI</Text>
          </Pressable>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Pressable accessibilityRole="button" accessibilityLabel="All courses" onPress={() => setCourseId(null)}
            style={[styles.chip, !courseId && styles.chipOn]}>
            <Text style={[styles.chipText, !courseId && styles.chipTextOn]}>All courses</Text>
          </Pressable>
          {liveCourses.map((course, index) => {
            const tone = CHIP_TONES[index % CHIP_TONES.length];
            const on = courseId === course.id;
            return (
              <Pressable key={course.id} accessibilityRole="button" accessibilityLabel={course.code}
                onPress={() => setCourseId(course.id)}
                style={[styles.chip, { backgroundColor: on ? tone.fg : tone.bg }]}>
                <Text style={[styles.chipMark, { color: on ? '#fff' : tone.fg }]}>{courseMark(course)}</Text>
                <Text style={[styles.chipText, { color: on ? '#fff' : ink }]}>{course.code}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.sectionHead}>
          <Text style={styles.section}>Your upcoming work</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="View all upcoming" onPress={() => onOpen('upcoming')}>
            <Text style={styles.viewAll}>View all</Text>
          </Pressable>
        </View>
        {upcoming.length === 0 ? (
          <View style={styles.emptyCard}><Text style={styles.meta}>Nothing coming up. Add a deadline to see it here.</Text></View>
        ) : (
          <View style={styles.cards}>
            {upcoming.map((entry) => (
              <View key={entry.key} style={styles.classCard}>
                <View style={[styles.wash, { backgroundColor: washOf(entry.courseId) }]}>
                  <Text style={styles.washTime}>{entry.when}</Text>
                </View>
                <Text style={styles.courseLabel}>{codeOf(entry.courseId)}</Text>
                <Text style={styles.classTitle}>{entry.title}</Text>
                <View style={styles.cardFoot}>
                  <Text style={styles.meta}>{entry.detail}</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Open ${entry.title}`} style={styles.start} onPress={() => onOpen(entry.dest)}>
                    <Text style={styles.startText}>Start</Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </View>
        )}

        <View style={styles.sectionHead}>
          <Text style={styles.section}>In progress</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="View all deadlines" onPress={() => onOpen('upcoming')}>
            <Text style={styles.viewAll}>View all</Text>
          </Pressable>
        </View>
        {progress.length === 0 && <Text style={styles.meta}>No open deadlines.</Text>}
        {progress.map((item) => {
          const tone = CHIP_TONES[Math.max(0, liveCourses.findIndex((c) => c.id === item.course_id)) % CHIP_TONES.length];
          const percent = itemProgress(item);
          const left = daysLeft(item.due_at);
          return (
            <View key={item.id} style={styles.row}>
              <View style={[styles.rowIcon, { backgroundColor: tone.bg }]}>
                <Text style={{ color: tone.fg, fontWeight: '700' }}>{courseMark(courses.find((c) => c.id === item.course_id))}</Text>
              </View>
              <View style={styles.rowMain}>
                <Text style={[styles.rowTag, { color: tone.fg }]} numberOfLines={1}>{codeOf(item.course_id)}</Text>
                <Text style={styles.rowTitle} numberOfLines={1}>{item.title}</Text>
              </View>
              <Text style={styles.percent}>{percent}%</Text>
              <Text style={[styles.meta, left < 0 && styles.error]}>{left < 0 ? 'Overdue' : left === 0 ? 'Today' : `${left}d`}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={percent > 0 ? 'Continue' : 'Start'} style={styles.start} onPress={() => onOpen('upcoming')}>
                <Text style={styles.startText}>{percent > 0 ? 'Continue' : 'Start'}</Text>
              </Pressable>
            </View>
          );
        })}

        {myTasks.length > 0 && (
          <>
            <Text style={styles.section}>Group tasks</Text>
            {myTasks.map((task) => (
              <Pressable key={task.id} accessibilityRole="button" accessibilityLabel={task.description} onPress={() => onOpen('groups')} style={styles.row}>
                <View style={[styles.rowIcon, { backgroundColor: '#efe4ff' }]}><Text>☺</Text></View>
                <View style={styles.rowMain}>
                  <Text style={styles.rowTag}>{task.project_title}</Text>
                  <Text style={styles.rowTitle}>{task.description}</Text>
                </View>
              </Pressable>
            ))}
          </>
        )}
      </View>

      <View style={[styles.side, wide && styles.sideCol]}>
        <View style={styles.profileCard}>
          <Pressable accessibilityRole="button" accessibilityLabel="Open profile" onPress={() => onOpen('profile')} style={styles.gear}>
            <Text style={styles.meta}>⚙</Text>
          </Pressable>
          <View style={styles.photo}><Text style={styles.photoText}>{initials(name, email)}</Text></View>
          <Text style={styles.profileName}>{name.trim() ? name.trim().replace(/\b\w/g, (ch) => ch.toUpperCase()) : firstName(name, email)}</Text>
          <Text style={styles.meta}>{email}</Text>
          <View style={styles.stats}>
            <Stat value={hoursLabel(dash.weekSessionHours)} label="Hours" />
            <Stat value={String(dash.openCount)} label="Open" />
            <Stat value={`${pct}%`} label="Done" />
          </View>
        </View>

        <View style={styles.profileCard}>
          <View style={styles.activityHead}>
            <Text style={styles.section}>Activity</Text>
            <Text style={styles.meta}>{hoursLabel(dash.weekSessionHours)} this week</Text>
          </View>
          <Text style={styles.cheer}>{pct >= 50 ? 'Great result!' : 'Keep going'}</Text>
          <View style={styles.ringWrap}>
            <View style={[styles.ring, { backgroundImage: conicGradient(slices) }]}>
              <View style={styles.ringHole}>
                <Text style={styles.ringLabel}>Items</Text>
                <Text style={styles.ringValue}>{total}</Text>
              </View>
            </View>
          </View>
          <View style={styles.legend}>
            <Legend color="#7dce6a" label="Done" value={dash.doneCount} />
            <Legend color="#f0b429" label="Due soon" value={dash.dueSoon.length} />
            <Legend color="#f08a4b" label="Overdue" value={dash.overdue.length} />
            <Legend color="#5b8def" label="Later" value={later} />
          </View>
        </View>

        <View style={styles.miniRow}>
          <Mini value={hoursLabel(dash.remainingAssignmentHours)} label="Work left" action="View all" onPress={() => onOpen('upcoming')} />
          <Mini value={String(openSessions)} label="Sessions" action="View all" onPress={() => onOpen('plan')} />
        </View>
      </View>
    </ScrollView>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.meta}>{label}</Text>
    </View>
  );
}

function Legend({ color, label, value }: { color: string; label: string; value: number }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={styles.meta}>{label} {value}</Text>
    </View>
  );
}

function Mini({ value, label, action, onPress }: { value: string; label: string; action: string; onPress: () => void }) {
  return (
    <View style={styles.mini}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.rowTitle}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`${action} ${label}`} onPress={onPress}>
        <Text style={styles.viewAll}>{action}</Text>
      </Pressable>
    </View>
  );
}

function courseMark(course: Course | undefined): string {
  const cleaned = course?.name.replace(/\s*\[demo\]\s*$/i, '').trim() ?? '';
  return (cleaned[0] ?? course?.code[0] ?? '?').toUpperCase();
}

function hoursLabel(hours: number): string {
  const rounded = Math.round(hours * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}h` : `${rounded}h`;
}

function itemProgress(item: Item): number {
  if (item.done) return 100;
  if (item.type === 'assignment' && item.est_hours && item.est_hours > 0) {
    return Math.min(100, Math.round((item.hours_logged / item.est_hours) * 100));
  }
  return 0;
}

type Card = { key: string; courseId: string; title: string; when: string; detail: string; dest: OpenTab };

function upcomingCards(items: Item[], sessions: StudySession[]): Card[] {
  const now = Date.now();
  const examOf = new Map(items.map((item) => [item.id, item]));
  const fromSessions: Card[] = sessions
    .filter((session) => !session.done && Date.parse(session.starts_at) >= startOfLocalDay(now))
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    .slice(0, 2)
    .map((session) => {
      const exam = examOf.get(session.exam_id);
      return {
        key: session.id,
        courseId: exam?.course_id ?? '',
        title: session.topic,
        when: `Start: ${new Date(session.starts_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`,
        detail: `${session.duration_minutes} min`,
        dest: 'plan' as const,
      };
    });
  if (fromSessions.length >= 2) return fromSessions;
  const fromItems: Card[] = items
    .filter((item) => !item.done)
    .sort((a, b) => a.due_at.localeCompare(b.due_at))
    .slice(0, 2 - fromSessions.length)
    .map((item) => ({
      key: item.id,
      courseId: item.course_id,
      title: item.title,
      when: daysLeft(item.due_at) < 0 ? 'Overdue' : `Due ${new Date(item.due_at).toLocaleDateString()}`,
      detail: item.type,
      dest: 'upcoming' as const,
    }));
  return [...fromSessions, ...fromItems];
}

function startOfLocalDay(ms: number): number {
  const date = new Date(ms);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

const shadow = '0 8px 24px rgba(28, 25, 21, 0.06)';

const styles = StyleSheet.create({
  body: { flex: 1 },
  page: { padding: 22, gap: 16, paddingBottom: 32 },
  bodyRow: { flexDirection: 'row', alignItems: 'flex-start' },
  mainCol: { flexGrow: 1, flexShrink: 1, minWidth: 280, gap: 12 },
  side: { gap: 14 },
  sideCol: { width: 300, flexShrink: 0 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  greeting: { flex: 1, flexShrink: 1, fontSize: 28, fontWeight: '800', color: ink },
  ask: { backgroundColor: coral, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 10 },
  askText: { color: '#fff', fontWeight: '700' },
  chips: { gap: 8, paddingVertical: 4 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: card, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 10,
    boxShadow: shadow,
  },
  chipOn: { backgroundColor: '#1c1b19' },
  chipMark: { fontWeight: '800', fontSize: 12 },
  chipText: { color: ink, fontWeight: '600' },
  chipTextOn: { color: '#fff' },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
  section: { fontSize: 18, fontWeight: '700', color: ink },
  viewAll: { color: coral, fontWeight: '700' },
  cards: { flexDirection: 'row', gap: 14 },
  classCard: { flex: 1, backgroundColor: card, borderRadius: 22, padding: 14, gap: 6, boxShadow: shadow },
  wash: { height: 84, borderRadius: 16, justifyContent: 'flex-start', padding: 12 },
  washTime: { alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.72)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, fontWeight: '700', color: ink },
  courseLabel: { color: muted, fontSize: 13 },
  classTitle: { fontSize: 16, fontWeight: '800', color: ink },
  cardFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  start: { backgroundColor: '#f4f1ea', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  startText: { fontWeight: '700', color: ink },
  emptyCard: { backgroundColor: card, borderRadius: 22, padding: 18 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: card, borderRadius: 18, padding: 12, boxShadow: shadow,
  },
  rowIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  rowMain: { flex: 1, minWidth: 140, gap: 2 },
  rowTag: { fontSize: 12, fontWeight: '700' },
  rowTitle: { fontWeight: '700', color: ink },
  percent: { fontWeight: '800', color: '#3d8f2f' },
  profileCard: { backgroundColor: card, borderRadius: 24, padding: 16, gap: 8, boxShadow: shadow },
  gear: { position: 'absolute', top: 14, right: 14 },
  photo: {
    alignSelf: 'center', width: 84, height: 84, borderRadius: 42,
    backgroundColor: '#f3d7c4', alignItems: 'center', justifyContent: 'center', marginTop: 8,
  },
  photoText: { fontSize: 28, fontWeight: '800', color: ink },
  profileName: { textAlign: 'center', fontSize: 18, fontWeight: '800', color: ink },
  stats: { flexDirection: 'row', gap: 8, marginTop: 8 },
  stat: { flex: 1, backgroundColor: cream, borderRadius: 16, padding: 10, alignItems: 'center' },
  statValue: { fontSize: 18, fontWeight: '800', color: ink },
  activityHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cheer: { color: '#3d8f2f', fontWeight: '700' },
  ringWrap: { alignItems: 'center', paddingVertical: 8 },
  ring: { width: 168, height: 168, borderRadius: 84, alignItems: 'center', justifyContent: 'center' },
  ringHole: {
    width: 108, height: 108, borderRadius: 54, backgroundColor: card,
    alignItems: 'center', justifyContent: 'center',
  },
  ringLabel: { color: muted, fontSize: 12 },
  ringValue: { fontSize: 28, fontWeight: '800', color: ink },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  miniRow: { flexDirection: 'row', gap: 12 },
  mini: { flex: 1, backgroundColor: card, borderRadius: 20, padding: 14, gap: 4, boxShadow: shadow },
  meta: { color: muted },
  error: { color: '#b00020', padding: 22 },
  loading: { color: muted, padding: 22 },
});
