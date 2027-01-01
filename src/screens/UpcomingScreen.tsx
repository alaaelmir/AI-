import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import CourseChip from '../components/CourseChip';
import { Loading, useFirstLoad, useSubmit } from '../components/Busy';
import { ErrorNotice, Field, FoldingForm } from '../components/Form';
import { daysLeft, formatDue, parseDueDate } from '../lib/dates';
import { downloadTextFile } from '../lib/export-summary';
import { buildCalendar, calendarEvents } from '../lib/ics';
import { filterUpcoming, groupUpcoming, openUpcoming, UpcomingFilter } from '../lib/upcoming';
import { readiness, ReadinessAttempt, ReadinessLecture, ReadinessSession } from '../lib/readiness';
import { courseMark, tap } from '../lib/design';
import { chipTone } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import type { Colors } from '../lib/theme';
import { supabase } from '../lib/supabase';
import { COURSE_COLUMNS, Course, ITEM_COLUMNS, Item } from '../lib/types';

const NO_FILTER: Required<UpcomingFilter> = { type: 'all', courseId: 'all', status: 'all' };
const TYPE_FILTERS = [['all', 'All'], ['assignment', 'Assignments'], ['exam', 'Exams']] as const;
const STATUS_FILTERS = [['all', 'Any date'], ['upcoming', 'Upcoming'], ['overdue', 'Overdue']] as const;

// Empty string -> null; otherwise a number in [min, max], else undefined (invalid).
function optionalNumber(text: string, min: number, max: number): number | null | undefined {
  if (text.trim() === '') return null;
  const n = Number(text);
  return Number.isFinite(n) && n >= min && n <= max ? n : undefined;
}

function toDateInput(dueAt: string): string {
  const d = new Date(dueAt);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export default function UpcomingScreen() {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  const [items, setItems] = useState<Item[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [courseId, setCourseId] = useState<string | null>(null);
  const [type, setType] = useState<Item['type']>('exam');
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const [estHours, setEstHours] = useState('');
  const [weight, setWeight] = useState('');
  const [grade, setGrade] = useState('');
  const [duration, setDuration] = useState('');
  const [topics, setTopics] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [logId, setLogId] = useState<string | null>(null);
  const [logText, setLogText] = useState('');
  const [error, setError] = useState<string | null>(null); // form: validation and save failures
  const [listError, setListError] = useState<string | null>(null); // list: load, done, delete, log hours
  const [formOpen, setFormOpen] = useState(false);
  // Two columns need room for the side rail and two readable cards.
  const columns = useWindowDimensions().width >= 900 ? 2 : 1;
  const [filter, setFilter] = useState(NO_FILTER);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  // null until loaded, or if it could not be: then no readiness line is shown.
  const [prep, setPrep] = useState<{
    sessions: ReadinessSession[]; lectures: ReadinessLecture[]; attempts: ReadinessAttempt[];
  } | null>(null);

  const load = useCallback(async () => {
    setListError(null);
    const [i, c, s, d, a] = await Promise.all([
      supabase.from('items').select(ITEM_COLUMNS).order('due_at'),
      supabase.from('courses').select(COURSE_COLUMNS).order('code'),
      supabase.from('study_sessions').select('exam_id, duration_minutes, done'),
      supabase.from('documents').select('id, course_id').eq('status', 'READY'),
      supabase.from('quiz_attempts').select('document_id, score, total, created_at')
        .order('created_at', { ascending: false }),
    ]);
    // Extra information: a failure here must not hide the list.
    setPrep(s.error || d.error || a.error ? null : { sessions: s.data, lectures: d.data, attempts: a.data });
    if (i.error || c.error) { setListError('Could not load your items. Check your connection and try again.'); return; }
    setItems((i.data ?? []) as Item[]);
    setCourses(c.data ?? []);
  }, []);

  const loaded = useFirstLoad(load);
  const [saving, submitSave] = useSubmit();
  const [logging, submitLog] = useSubmit();
  const [exporting, submitExport] = useSubmit();

  // Sessions and tasks are not shown on this tab, so they are read when the file is asked for.
  async function exportCalendar() {
    setExportNotice(null);
    if (typeof document === 'undefined') return setExportNotice('Open the app in a browser to download the calendar.');
    const failed = 'Could not export your calendar. Check your connection and try again.';
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return setExportNotice(failed);
    const [s, t] = await Promise.all([
      supabase.from('study_sessions').select('id, exam_id, topic, starts_at, duration_minutes, done'),
      supabase.from('tasks').select('id, description, due_at, status').eq('assignee_id', auth.user.id),
    ]);
    if (s.error || t.error) return setExportNotice(failed);
    const events = calendarEvents(items, courses, s.data ?? [], t.data ?? []);
    if (events.length === 0) return setExportNotice('There is nothing to export yet.');
    downloadTextFile('study-companion.ics', buildCalendar(events), 'text/calendar;charset=utf-8');
  }

  function reset() {
    setEditingId(null);
    setTitle('');
    setDue('');
    setEstHours('');
    setWeight('');
    setGrade('');
    setDuration('');
    setTopics('');
    setFormOpen(false);
  }

  async function save() {
    setError(null);
    const dueAt = parseDueDate(due);
    if (!courseId) return setError('Pick a course (add one in the Courses tab first).');
    if (!title.trim()) return setError('Enter a title.');
    if (!dueAt) return setError('Date must be a real date like 2026-12-15.');
    const est = optionalNumber(estHours, 0, 500);
    const wt = optionalNumber(weight, 0, 100);
    const gr = optionalNumber(grade, 0, 100);
    const dur = optionalNumber(duration, 1, 720);
    if (type === 'assignment' && est === undefined) return setError('Estimated hours must be 0 to 500.');
    if (wt === undefined) return setError('Weight must be 0 to 100.');
    if (gr === undefined) return setError('Grade must be 0 to 100, or left blank.');
    if (type === 'exam' && (dur === undefined || (dur !== null && !Number.isInteger(dur)))) {
      return setError('Duration must be whole minutes, 1 to 720.');
    }
    if (type === 'exam' && topics.length > 500) return setError('Topics are limited to 500 characters.');
    const fields = {
      course_id: courseId,
      type,
      title: title.trim(),
      due_at: dueAt.toISOString(),
      est_hours: type === 'assignment' ? est : null,
      weight: wt,
      duration_min: type === 'exam' ? dur : null,
      topics: type === 'exam' ? topics.trim() || null : null,
      grade: gr,
    };
    const { error } = editingId
      ? await supabase.from('items').update(fields).eq('id', editingId)
      : await supabase.from('items').insert(fields);
    if (error) return setError(error.message);
    reset();
    load();
  }

  function edit(item: Item) {
    setEditingId(item.id);
    setCourseId(item.course_id);
    setType(item.type);
    setTitle(item.title);
    setDue(toDateInput(item.due_at));
    setEstHours(item.est_hours?.toString() ?? '');
    setWeight(item.weight?.toString() ?? '');
    setGrade(item.grade?.toString() ?? '');
    setDuration(item.duration_min?.toString() ?? '');
    setTopics(item.topics ?? '');
    setFormOpen(true);
  }

  async function toggle(item: Item) {
    const { error } = await supabase.from('items').update({ done: !item.done }).eq('id', item.id);
    if (error) setListError(error.message);
    else load();
  }

  async function remove(id: string) {
    setDeleteId(null);
    if (editingId === id) reset();
    const { error } = await supabase.from('items').delete().eq('id', id);
    if (error) setListError(error.message);
    else load();
  }

  async function logHours(item: Item) {
    const h = Number(logText);
    if (!(h > 0) || h > 24) return setListError('Hours worked must be more than 0 and at most 24.');
    const { error } = await supabase
      .from('items')
      .update({ hours_logged: Math.round((item.hours_logged + h) * 10) / 10 })
      .eq('id', item.id);
    if (error) return setListError(error.message);
    setListError(null);
    setLogId(null);
    setLogText('');
    load();
  }

  const liveCourses = courses.filter((c) => !c.archived);
  const codeOf = (id: string) => courses.find((c) => c.id === id)?.code ?? '';
  const sorted = openUpcoming(items, courses);
  const shown = filterUpcoming(sorted, filter);
  const filtering = filter.type !== 'all' || filter.courseId !== 'all' || filter.status !== 'all';

  const filterBar = (
    <View style={styles.filters}>
      <View accessibilityRole="radiogroup" accessibilityLabel="Filter by type" style={styles.chips}>
        {TYPE_FILTERS.map(([value, label]) => (
          <FilterChip key={value} label={label} selected={filter.type === value}
            onPress={() => setFilter({ ...filter, type: value })} />
        ))}
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel="Filter by course" style={styles.chips}>
        <FilterChip label="All courses" selected={filter.courseId === 'all'}
          onPress={() => setFilter({ ...filter, courseId: 'all' })} />
        {liveCourses.map((c, index) => (
          <CourseChip key={c.id} code={c.code} name={c.name} index={index} selected={filter.courseId === c.id}
            onPress={() => setFilter({ ...filter, courseId: c.id })} />
        ))}
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel="Filter by status" style={styles.chips}>
        {STATUS_FILTERS.map(([value, label]) => (
          <FilterChip key={value} label={label} selected={filter.status === value}
            onPress={() => setFilter({ ...filter, status: value })} />
        ))}
      </View>
      {filtering && (
        <Pressable accessibilityRole="button" style={tap} onPress={() => setFilter(NO_FILTER)}>
          <Text style={styles.link}>Clear filters</Text>
        </Pressable>
      )}
    </View>
  );

  function renderCard(item: Item) {
    const left = daysLeft(item.due_at);
    const overdue = !item.done && left < 0;
    const course = courses.find((c) => c.id === item.course_id);
    const tone = chipTone(c, Math.max(0, liveCourses.findIndex((c) => c.id === item.course_id)));
    const percent = item.type === 'assignment' && item.est_hours
      ? Math.min(100, Math.round((item.hours_logged / item.est_hours) * 100))
      : null;
    return (
      <View key={item.id} style={[styles.row, columns > 1 ? styles.cell : styles.full]}>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: item.done }}
          accessibilityLabel={`Done: ${item.title}`}
          onPress={() => toggle(item)} style={[styles.badge, { backgroundColor: tone.bg }]}>
          <Text style={{ color: tone.fg, fontWeight: '800' }}>{item.done ? '✓' : courseMark(course?.name ?? '', course?.code ?? '')}</Text>
        </Pressable>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[styles.itemTitle, item.done && styles.done]}>
            {item.title} ({item.type})
          </Text>
          <View style={styles.due}>
            <Text style={styles.meta}>
              {codeOf(item.course_id)} · {formatDue(item.due_at)}
              {item.done || overdue ? '' : ` · ${left} day(s) left`}
            </Text>
            {overdue && <Text style={styles.overdue}>Overdue</Text>}
          </View>
          {item.type === 'assignment' && (
            <Text style={styles.meta}>
              {item.hours_logged}h logged{item.est_hours != null ? ` of ${item.est_hours}h` : ''}
              {item.weight != null ? ` · ${item.weight}%` : ''}
              {item.grade != null ? ` · grade ${item.grade}%` : ''}
            </Text>
          )}
          {item.type === 'exam' && (item.duration_min != null || item.topics || item.weight != null || item.grade != null) && (
            <Text style={styles.meta}>
              {item.duration_min != null ? `${item.duration_min} min` : ''}
              {item.duration_min != null && item.topics ? ' · ' : ''}{item.topics ?? ''}
              {item.weight != null ? `${item.duration_min != null || item.topics ? ' · ' : ''}${item.weight}%` : ''}
              {item.grade != null ? `${item.duration_min != null || item.topics || item.weight != null ? ' · ' : ''}grade ${item.grade}%` : ''}
            </Text>
          )}
          {percent != null && <Text style={styles.percent}>{percent}%</Text>}
          {item.type === 'exam' && !item.done && prep && (
            <ReadinessLine result={readiness(item, prep.sessions, prep.lectures, prep.attempts)} />
          )}
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" onPress={() => edit(item)} style={tap}><Text style={styles.action}>Edit</Text></Pressable>
            {item.type === 'assignment' && (
              <Pressable accessibilityRole="button" style={tap} onPress={() => { setLogId(logId === item.id ? null : item.id); setLogText(''); }}>
                <Text style={styles.action}>Log hours</Text>
              </Pressable>
            )}
            {deleteId === item.id ? (
              <>
                <Pressable accessibilityRole="button" style={tap} onPress={() => remove(item.id)}><Text style={styles.danger}>Confirm delete</Text></Pressable>
                <Pressable accessibilityRole="button" style={tap} onPress={() => setDeleteId(null)}><Text style={styles.action}>Cancel</Text></Pressable>
              </>
            ) : (
              <Pressable accessibilityRole="button" style={tap} onPress={() => setDeleteId(item.id)}><Text style={styles.danger}>Delete</Text></Pressable>
            )}
          </View>
          {logId === item.id && (
            <View style={styles.actions}>
              <TextInput accessibilityLabel="Hours worked" style={[styles.input, styles.half]} placeholder="Hours worked" keyboardType="numeric"
                value={logText} onChangeText={setLogText} />
              <Pressable accessibilityRole="button" style={[styles.button, logging && styles.disabled]} disabled={logging} onPress={() => submitLog(() => logHours(item))}>
                <Text style={styles.buttonText}>{logging ? 'Saving…' : 'Add'}</Text>
              </Pressable>
            </View>
          )}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FoldingForm
        open={formOpen || (loaded && items.length === 0)}
        onToggle={(next) => (next ? setFormOpen(true) : reset())}
        openLabel="New exam or assignment"
        title={editingId ? 'Edit item' : 'New exam or assignment'}
      >
        <Text style={styles.label}>Course</Text>
        <View style={styles.chips}>
          {liveCourses.map((c, index) => (
            <CourseChip key={c.id} code={c.code} name={c.name} index={index} selected={courseId === c.id} onPress={() => setCourseId(c.id)} />
          ))}
        </View>
        <View style={styles.chips}>
          {(['exam', 'assignment'] as const).map((t) => {
            const tone = t === 'exam' ? c.chips[0] : c.chips[2];
            const on = type === t;
            return (
              <Pressable key={t} accessibilityRole="radio" accessibilityState={{ checked: on }}
                onPress={() => setType(t)} style={[styles.choice, { backgroundColor: on ? tone.fg : tone.bg }]}>
                <Text style={{ color: on ? c.onAccent : tone.fg, fontWeight: '700' }}>{t}</Text>
              </Pressable>
            );
          })}
        </View>
        <Field label="Title" placeholder={type === 'exam' ? 'Algorithms midterm' : 'Lab 3 report'} value={title} onChangeText={setTitle} />
        <Field label="Due date" placeholder="2026-12-15" hint="Format: YYYY-MM-DD" value={due} onChangeText={setDue} />
        {type === 'assignment' ? (
          <View style={styles.chips}>
            <Field style={styles.half} label="Estimated hours" placeholder="6" keyboardType="numeric"
              value={estHours} onChangeText={setEstHours} />
            <Field style={styles.half} label="Weight (%)" placeholder="20" keyboardType="numeric"
              value={weight} onChangeText={setWeight} />
            <Field style={styles.half} label="Grade (%)" placeholder="optional" keyboardType="numeric"
              value={grade} onChangeText={setGrade} />
          </View>
        ) : (
          <View style={styles.chips}>
            <Field style={styles.half} label="Duration (minutes)" placeholder="90" keyboardType="numeric"
              value={duration} onChangeText={setDuration} />
            <Field style={styles.half} label="Topics (optional)" placeholder="graphs, sorting" maxLength={500}
              value={topics} onChangeText={setTopics} />
            <Field style={styles.half} label="Weight (%)" placeholder="40" keyboardType="numeric"
              value={weight} onChangeText={setWeight} />
            <Field style={styles.half} label="Grade (%)" placeholder="optional" keyboardType="numeric"
              value={grade} onChangeText={setGrade} />
          </View>
        )}
        <Pressable accessibilityRole="button" style={[styles.button, saving && styles.disabled]} disabled={saving} onPress={() => submitSave(save)}>
          <Text style={styles.buttonText}>{saving ? 'Saving…' : editingId ? 'Save changes' : 'Add'}</Text>
        </Pressable>
        {editingId && <Pressable accessibilityRole="button" onPress={reset} style={tap}><Text style={styles.link}>Cancel edit</Text></Pressable>}
        {error && <Text style={styles.error}>{error}</Text>}
      </FoldingForm>
      {listError && <ErrorNotice message={listError} onRetry={load} />}
      <Pressable accessibilityRole="button" style={[tap, exporting && styles.disabled]} disabled={exporting || !loaded}
        onPress={() => submitExport(exportCalendar)}>
        <Text style={styles.link}>{exporting ? 'Exporting…' : 'Export calendar (.ics)'}</Text>
      </Pressable>
      {exportNotice && <Text style={styles.meta}>{exportNotice}</Text>}
      <FlatList
        data={groupUpcoming(shown)}
        ListHeaderComponent={sorted.length > 0 ? filterBar : undefined}
        scrollEventThrottle={100}
        onScroll={(e) => {
          // Fold a fresh form away once the user scrolls the list; an edit in progress stays open.
          if (formOpen && !editingId && e.nativeEvent.contentOffset.y > 24) setFormOpen(false);
        }}
        keyExtractor={(section) => section.title}
        ListEmptyComponent={!loaded ? <Loading /> : sorted.length === 0 ? (
          <Text style={styles.empty}>Nothing upcoming.</Text>
        ) : (
          // There are items, so the filters hid all of them.
          <View style={styles.noMatch}>
            <Text style={styles.empty}>No items match these filters</Text>
            <Pressable accessibilityRole="button" style={styles.button} onPress={() => setFilter(NO_FILTER)}>
              <Text style={styles.buttonText}>Clear filters</Text>
            </Pressable>
          </View>
        )}
        renderItem={({ item: section }) => (
          <View>
            <Text accessibilityRole="header" style={styles.heading}>{section.title} ({section.items.length})</Text>
            <View style={styles.grid}>{section.items.map(renderCard)}</View>
          </View>
        )}
      />
    </View>
  );
}

function ReadinessLine({ result }: { result: ReturnType<typeof readiness> }) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  if (!result.enough) {
    return <Text style={styles.meta}>Readiness: not enough data. Needs {result.missing.join(' and ')}.</Text>;
  }
  return (
    <Text style={styles.percent}>
      Readiness {result.score}% (study {result.study}%, quizzes {result.quizzes}%)
    </Text>
  );
}

function FilterChip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={onPress}
      style={[styles.choice, selected ? styles.filterOn : styles.filterOff]}>
      <Text style={[styles.filterText, selected && styles.filterTextOn]}>{label}</Text>
    </Pressable>
  );
}

function makeStyles(c: Colors) {
  return StyleSheet.create({
  filters: { gap: 8, marginBottom: 12 },
  filterOff: { backgroundColor: c.card },
  filterOn: { backgroundColor: c.ink },
  filterText: { color: c.ink, fontWeight: '700' },
  filterTextOn: { color: c.onAccent },
  container: { flex: 1, width: '100%', maxWidth: 900, alignSelf: 'center' },
  heading: { color: c.ink, fontWeight: '800', fontSize: 16, marginTop: 6, marginBottom: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 10 },
  due: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  overdue: {
    color: c.onAccent, backgroundColor: c.danger, borderRadius: 999, overflow: 'hidden',
    paddingHorizontal: 8, paddingVertical: 2, fontSize: 11, fontWeight: '800',
  },
  full: { width: '100%' },
  // The limit keeps a last card that is alone in its row at half width.
  cell: { flexGrow: 1, flexBasis: '48%', maxWidth: '49.4%' },
  label: { color: c.ink, fontWeight: '700', fontSize: 13 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 10, minHeight: 44, justifyContent: 'center' },
  input: { backgroundColor: c.cream, borderRadius: 16, padding: 14, fontSize: 16, color: c.ink },
  half: { flex: 1, minWidth: 120 },
  button: { backgroundColor: c.coral, borderRadius: 999, padding: 14, alignItems: 'center' },
  disabled: { opacity: 0.6 },
  buttonText: { color: c.onAccent, fontWeight: '700' },
  link: { color: c.coral, fontWeight: '700' },
  error: { color: c.danger },
  empty: { color: c.muted, textAlign: 'center', marginTop: 24 },
  noMatch: { alignItems: 'center', gap: 12 },
  row: {
    flexDirection: 'row', gap: 12, alignItems: 'flex-start',
    backgroundColor: c.card, borderRadius: 18, padding: 12, marginBottom: 10, boxShadow: c.shadow,
  },
  badge: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  // Small text, but each action keeps the 44px touch target of `tap`.
  actions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, alignItems: 'center', marginBottom: -8 },
  action: { color: c.coral, fontWeight: '700', fontSize: 13 },
  danger: { color: c.danger, fontSize: 13 },
  itemTitle: { fontWeight: '800', color: c.ink },
  done: { textDecorationLine: 'line-through', color: c.muted },
  meta: { color: c.muted },
  percent: { color: c.green, fontWeight: '800' },
  });
}
