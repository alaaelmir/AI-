import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Loading, useFirstLoad, useSubmit } from '../components/Busy';
import { ErrorNotice } from '../components/Form';
import { daysLeft, parseDueDate } from '../lib/dates';
import { downloadTextFile } from '../lib/export-summary';
import { buildCalendar, calendarEvents } from '../lib/ics';
import { dueLabel, filterUpcoming, groupUpcoming, openUpcoming, UpcomingFilter } from '../lib/upcoming';
import { readiness, ReadinessAttempt, ReadinessLecture, ReadinessSession } from '../lib/readiness';
import { tap } from '../lib/design';
import { chipTone } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import type { Colors } from '../lib/theme';
import { supabase } from '../lib/supabase';
import { COURSE_COLUMNS, Course, ITEM_COLUMNS, Item } from '../lib/types';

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

function dateParts(dueAt: string): { day: string; month: string } {
  const d = new Date(dueAt);
  return { day: String(d.getDate()), month: d.toLocaleString('en', { month: 'short' }) };
}

export default function UpcomingScreen({ onOpenCourses, onOpenPlan }: { onOpenCourses: () => void; onOpenPlan: () => void }) {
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
  const { width } = useWindowDimensions();
  const phone = width < 720;
  const stacked = width < 1100;
  const [filter, setFilter] = useState<UpcomingFilter>({ type: 'all' });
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
    setError(null);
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

  const liveCourses = courses.filter((course) => !course.archived);
  const courseName = (id: string) => {
    const course = courses.find((entry) => entry.id === id);
    return course?.name || course?.code || '';
  };
  const toneOf = (id: string) => chipTone(c, Math.max(0, liveCourses.findIndex((course) => course.id === id)));
  const sorted = openUpcoming(items, courses);
  const shown = filterUpcoming(sorted, filter);
  const sections = groupUpcoming(shown);
  const examCount = sorted.filter((item) => item.type === 'exam').length;
  const assignmentCount = sorted.filter((item) => item.type === 'assignment').length;
  const weekCount = sorted.filter((item) => {
    const left = daysLeft(item.due_at);
    return left >= 0 && left <= 7;
  }).length;
  const examTone = c.chips[0];
  const assignmentTone = c.chips[2];

  function renderCard(item: Item) {
    const left = daysLeft(item.due_at);
    const overdue = left < 0;
    const exam = item.type === 'exam';
    const kind = exam ? examTone : assignmentTone;
    const parts = dateParts(item.due_at);
    const percent = item.type === 'assignment' && item.est_hours
      ? Math.min(100, Math.round((item.hours_logged / item.est_hours) * 100))
      : null;
    return (
      <View key={item.id} style={[styles.item, overdue && styles.itemOverdue]}>
        <View style={[styles.date, { backgroundColor: overdue ? c.warm : kind.bg }]}>
          <Text style={[styles.dateDay, { color: overdue ? c.danger : kind.fg }]}>{parts.day}</Text>
          <Text style={[styles.dateMonth, { color: overdue ? c.danger : kind.fg }]}>{parts.month}</Text>
        </View>
        <View style={styles.itemBody}>
          <View style={styles.itemTop}>
            <Text style={styles.itemTitle}>{item.title}</Text>
            <Text style={[styles.when, overdue && styles.overdue]}>{dueLabel(left)}</Text>
          </View>
          <Text style={styles.meta}>
            {[
              exam ? 'Exam' : 'Assignment',
              courseName(item.course_id),
              exam && item.duration_min != null ? `${item.duration_min} min` : '',
              item.weight != null ? `${item.weight}% of grade` : '',
            ].filter(Boolean).join(' · ')}
          </Text>
          {item.type === 'assignment' && (
            <Text style={styles.meta}>
              {item.hours_logged}h logged{item.est_hours != null ? ` of ${item.est_hours}h` : ''}
              {percent != null ? ` · ${percent}%` : ''}
              {item.grade != null ? ` · grade ${item.grade}%` : ''}
            </Text>
          )}
          {item.type === 'exam' && (item.topics || item.grade != null) && (
            <Text style={styles.meta}>
              {item.topics ?? ''}
              {item.grade != null ? `${item.topics ? ' · ' : ''}grade ${item.grade}%` : ''}
            </Text>
          )}
          {item.type === 'exam' && prep && (
            <ReadinessLine result={readiness(item, prep.sessions, prep.lectures, prep.attempts)} />
          )}
          <ItemActions item={item} deleteId={deleteId} onDone={() => toggle(item)} onEdit={() => edit(item)}
            onLog={() => { setLogId(logId === item.id ? null : item.id); setLogText(''); }}
            onDelete={() => setDeleteId(item.id)} onConfirmDelete={() => remove(item.id)} onCancelDelete={() => setDeleteId(null)} />
          {logId === item.id && (
            <View style={styles.logRow}>
              <TextInput accessibilityLabel="Hours worked" style={styles.input} placeholder="Hours worked" keyboardType="numeric"
                placeholderTextColor={c.muted} value={logText} onChangeText={setLogText} />
              <Pressable accessibilityRole="button" style={[styles.pri, logging && styles.disabled]} disabled={logging} onPress={() => submitLog(() => logHours(item))}>
                <Text style={styles.priText}>{logging ? 'Saving…' : 'Add'}</Text>
              </Pressable>
            </View>
          )}
        </View>
      </View>
    );
  }

  const form = formOpen ? (
    <View style={[styles.form, stacked && styles.formStacked]}>
      <View style={styles.formHead}>
        <Text style={styles.formTitle}>{editingId ? 'Edit exam or assignment' : 'New exam or assignment'}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Close form" onPress={reset} style={tap}>
          <Text style={styles.close}>Close</Text>
        </Pressable>
      </View>
      <View style={styles.seg}>
        {(['exam', 'assignment'] as const).map((value) => {
          const on = type === value;
          const exam = value === 'exam';
          return (
            <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: on }}
              onPress={() => setType(value)}
              style={[styles.segBtn, on && { backgroundColor: exam ? examTone.bg : assignmentTone.bg, borderColor: exam ? examTone.fg : assignmentTone.fg }]}>
              <Text style={[styles.segText, on && { color: exam ? examTone.fg : assignmentTone.fg }]}>{exam ? 'Exam' : 'Assignment'}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.lab}>Course</Text>
      {liveCourses.length === 0 ? (
        <Text style={styles.meta}>
          No courses yet.{' '}
          <Text accessibilityRole="link" onPress={onOpenCourses} style={styles.link}>Courses</Text>
        </Text>
      ) : (
        <View style={styles.chips}>
          {liveCourses.map((course) => {
            const on = courseId === course.id;
            const tone = toneOf(course.id);
            return (
              <Pressable key={course.id} accessibilityRole="radio" accessibilityState={{ checked: on }}
                accessibilityLabel={course.name || course.code} onPress={() => setCourseId(course.id)}
                style={[styles.chip, on && { backgroundColor: tone.bg, borderColor: tone.fg }]}>
                <Text style={[styles.chipText, on && { color: tone.fg }]}>{course.name || course.code}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
      <Field label="Title" placeholder={type === 'exam' ? 'Algorithms midterm' : 'Lab 3 report'} value={title} onChangeText={setTitle} />
      <View style={styles.two}>
        <View style={styles.grow}>
          <Field label="Due date" placeholder="2026-12-15" value={due} onChangeText={setDue} />
          <Text style={styles.hint}>Format: YYYY-MM-DD</Text>
        </View>
        <View style={styles.grow}>
          {type === 'exam' ? (
            <Field label="Duration (minutes)" placeholder="90" keyboardType="numeric" value={duration} onChangeText={setDuration} />
          ) : (
            <Field label="Estimated hours" placeholder="6" keyboardType="numeric" value={estHours} onChangeText={setEstHours} />
          )}
        </View>
      </View>
      {type === 'exam' && (
        <Field label="Topics (optional)" placeholder="graphs, sorting" maxLength={500} value={topics} onChangeText={setTopics} />
      )}
      <View style={styles.two}>
        <View style={styles.grow}>
          <Field label="Weight (%)" placeholder={type === 'exam' ? '40' : '20'} keyboardType="numeric" value={weight} onChangeText={setWeight} />
        </View>
        <View style={styles.grow}>
          <Field label="Grade (%)" placeholder="optional" keyboardType="numeric" value={grade} onChangeText={setGrade} />
        </View>
      </View>
      <Pressable accessibilityRole="button" style={[styles.pri, styles.addBtn, saving && styles.disabled]} disabled={saving} onPress={() => submitSave(save)}>
        <Text style={styles.priText}>{saving ? 'Saving…' : editingId ? 'Save changes' : 'Add'}</Text>
      </Pressable>
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  ) : null;

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
      <View style={[styles.header, phone && styles.headerPhone]}>
        <View style={styles.headerText}>
          <Text accessibilityRole="header" style={[styles.pageTitle, phone && styles.pageTitlePhone]}>Upcoming</Text>
          <Text style={styles.subtitle}>
            {loaded && sorted.length > 0
              ? `${examCount} exam${examCount === 1 ? '' : 's'} and ${assignmentCount} assignment${assignmentCount === 1 ? '' : 's'}, soonest first.`
              : 'Your exams and assignments, soonest first.'}
          </Text>
        </View>
        <View style={[styles.acts, phone && styles.actsPhone]}>
          <Pressable accessibilityRole="button" style={[styles.sec, phone && styles.actPhone, (exporting || !loaded) && styles.disabled]}
            disabled={exporting || !loaded} onPress={() => submitExport(exportCalendar)}>
            <Text style={styles.secText}>{exporting ? 'Exporting…' : 'Export calendar'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={[styles.pri, phone && styles.actPhone]} onPress={() => setFormOpen(true)}>
            <Text style={styles.priText}>Add</Text>
          </Pressable>
        </View>
      </View>
      {exportNotice && <Text style={styles.meta}>{exportNotice}</Text>}
      {listError && <ErrorNotice message={listError} onRetry={load} />}
      {loaded && (
        <View style={styles.counts}>
          <View style={[styles.count, { backgroundColor: examTone.bg }]}>
            <Text style={[styles.countNum, { color: examTone.fg }]}>{examCount}</Text>
            <Text style={[styles.countLabel, { color: examTone.fg }]}>Exams</Text>
          </View>
          <View style={[styles.count, { backgroundColor: assignmentTone.bg }]}>
            <Text style={[styles.countNum, { color: assignmentTone.fg }]}>{assignmentCount}</Text>
            <Text style={[styles.countLabel, { color: assignmentTone.fg }]}>Assignments</Text>
          </View>
          <View style={[styles.count, { backgroundColor: c.tint.blue }]}>
            <Text style={[styles.countNum, { color: c.ink }]}>{weekCount}</Text>
            <Text style={[styles.countLabel, { color: c.ink }]}>Due this week</Text>
          </View>
        </View>
      )}
      <View style={[styles.grid, stacked && styles.gridStacked]}>
        {stacked && form}
        <View style={styles.mainCol}>
          {!loaded ? <Loading /> : sorted.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>Nothing upcoming</Text>
              <Text style={styles.emptyText}>Add an exam or assignment and it will appear here, soonest first.</Text>
              <Pressable accessibilityRole="button" style={styles.pri} onPress={() => setFormOpen(true)}>
                <Text style={styles.priText}>Add</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <View style={styles.filters}>
                {([['all', 'All'], ['exam', 'Exams'], ['assignment', 'Assignments']] as const).map(([value, label]) => {
                  const on = (filter.type ?? 'all') === value;
                  return (
                    <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: on }}
                      onPress={() => setFilter({ ...filter, type: value })} style={[styles.filter, on && styles.filterOn]}>
                      <Text style={[styles.filterText, on && styles.filterTextOn]}>{label}</Text>
                    </Pressable>
                  );
                })}
              </View>
              {liveCourses.length > 1 && (
                <View style={styles.filters}>
                  <Pressable accessibilityRole="radio" accessibilityState={{ checked: (filter.courseId ?? 'all') === 'all' }}
                    onPress={() => setFilter({ ...filter, courseId: 'all' })}
                    style={[styles.filter, (filter.courseId ?? 'all') === 'all' && styles.filterOn]}>
                    <Text style={[styles.filterText, (filter.courseId ?? 'all') === 'all' && styles.filterTextOn]}>All courses</Text>
                  </Pressable>
                  {liveCourses.map((course) => {
                    const on = filter.courseId === course.id;
                    return (
                      <Pressable key={course.id} accessibilityRole="radio" accessibilityState={{ checked: on }}
                        onPress={() => setFilter({ ...filter, courseId: course.id })} style={[styles.filter, on && styles.filterOn]}>
                        <Text style={[styles.filterText, on && styles.filterTextOn]}>{course.name || course.code}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
              {shown.length === 0 ? (
                <Text style={styles.meta}>No items match this filter.</Text>
              ) : sections.map((section) => (
                <View key={section.title} style={styles.section}>
                  <View style={styles.group}>
                    <Text accessibilityRole="header" style={styles.groupTitle}>{section.title}</Text>
                    <Text style={styles.groupCount}>{section.items.length} {section.items.length === 1 ? 'item' : 'items'}</Text>
                  </View>
                  <View style={styles.list}>{section.items.map(renderCard)}</View>
                </View>
              ))}
              {sorted.some((item) => item.type === 'exam') && (
                <Pressable accessibilityRole="button" onPress={onOpenPlan} style={styles.planLink}>
                  <Text style={styles.link}>Open Plan to schedule study for the next exam</Text>
                </Pressable>
              )}
            </>
          )}
        </View>
        {!stacked && form}
      </View>
    </ScrollView>
  );
}

function ItemActions({ item, deleteId, onDone, onEdit, onLog, onDelete, onConfirmDelete, onCancelDelete }: {
  item: Item;
  deleteId: string | null;
  onDone: () => void;
  onEdit: () => void;
  onLog: () => void;
  onDelete: () => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
}) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  return (
    <View style={styles.actions}>
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: item.done }}
        accessibilityLabel={`Done: ${item.title}`} onPress={onDone} style={styles.doneBtn}>
        <Text style={styles.doneText}>Done</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={onEdit} style={styles.editBtn}>
        <Text style={styles.action}>Edit</Text>
      </Pressable>
      {item.type === 'assignment' && (
        <Pressable accessibilityRole="button" style={styles.editBtn} onPress={onLog}>
          <Text style={styles.action}>Log hours</Text>
        </Pressable>
      )}
      <View style={styles.actionGap} />
      {deleteId === item.id ? (
        <>
          <Pressable accessibilityRole="button" style={styles.deleteBtn} onPress={onConfirmDelete}><Text style={styles.danger}>Confirm delete</Text></Pressable>
          <Pressable accessibilityRole="button" style={styles.editBtn} onPress={onCancelDelete}><Text style={styles.action}>Cancel</Text></Pressable>
        </>
      ) : (
        <Pressable accessibilityRole="button" style={styles.deleteBtn} onPress={onDelete}><Text style={styles.danger}>Delete</Text></Pressable>
      )}
    </View>
  );
}

function Field({ label, hint, ...input }: {
  label: string;
  hint?: string;
  placeholder?: string;
  value: string;
  onChangeText: (text: string) => void;
  keyboardType?: 'numeric';
  maxLength?: number;
}) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  return (
    <View style={styles.field}>
      <Text style={styles.lab}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor={c.muted} {...input} style={styles.input} />
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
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
  acts: { flexDirection: 'row', gap: 10 },
  actsPhone: { width: '100%' },
  actPhone: { flex: 1 },
  pri: { minHeight: 46, paddingHorizontal: 20, borderRadius: 23, backgroundColor: c.ink, alignItems: 'center', justifyContent: 'center' },
  priText: { color: c.onAccent, fontWeight: '700' },
  sec: { minHeight: 46, paddingHorizontal: 20, borderRadius: 23, borderWidth: 1.5, borderColor: c.ink, alignItems: 'center', justifyContent: 'center' },
  secText: { color: c.ink, fontWeight: '700' },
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
  list: { gap: 10 },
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
  close: { color: c.ink, fontWeight: '700' },
  seg: { flexDirection: 'row', gap: 8 },
  segBtn: { flex: 1, minHeight: 44, borderRadius: 22, borderWidth: 1.5, borderColor: c.line, alignItems: 'center', justifyContent: 'center' },
  segText: { fontWeight: '700', color: c.ink },
  lab: { fontWeight: '700', fontSize: 14, color: c.ink, marginBottom: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1.5, borderColor: c.line, alignItems: 'center', justifyContent: 'center' },
  chipText: { fontWeight: '700', fontSize: 14, color: c.ink },
  field: { marginBottom: 0 },
  input: { minHeight: 44, borderWidth: 1.5, borderColor: c.line, borderRadius: 14, paddingHorizontal: 12, color: c.ink, backgroundColor: 'transparent', fontSize: 15 },
  hint: { fontSize: 13, color: c.muted, marginTop: 4 },
  two: { flexDirection: 'row', gap: 12 },
  grow: { flex: 1, minWidth: 0 },
  addBtn: { marginTop: 4 },
  empty: { backgroundColor: c.card, borderRadius: 22, paddingVertical: 48, paddingHorizontal: 24, alignItems: 'center', gap: 12, boxShadow: c.shadow },
  emptyTitle: { fontSize: 22, fontWeight: '800', color: c.ink },
  emptyText: { color: c.muted, textAlign: 'center', maxWidth: 420 },
  meta: { color: c.muted, fontSize: 14 },
  link: { color: c.ink, fontWeight: '700' },
  error: { color: c.danger },
  overdue: { color: c.danger, fontWeight: '700' },
  percent: { color: c.green, fontWeight: '800' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  actionGap: { flexGrow: 1, minWidth: 8 },
  doneBtn: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, backgroundColor: c.ink, alignItems: 'center', justifyContent: 'center' },
  doneText: { color: c.onAccent, fontWeight: '700', fontSize: 13 },
  editBtn: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1.5, borderColor: c.line, alignItems: 'center', justifyContent: 'center' },
  deleteBtn: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  planLink: { minHeight: 44, justifyContent: 'center' },
  action: { color: c.ink, fontWeight: '700', fontSize: 13 },
  danger: { color: c.danger, fontSize: 13, fontWeight: '700' },
  logRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  disabled: { opacity: 0.6 },
  });
}
