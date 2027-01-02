import { FunctionsHttpError } from '@supabase/supabase-js';
import * as DocumentPicker from 'expo-document-picker';
import { ReactNode, useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import CourseChip from '../components/CourseChip';
import { Loading, useFirstLoad } from '../components/Busy';
import UploadForm from '../components/UploadForm';
import { offlineCache } from '../lib/offline';
import { tap } from '../lib/design';
import LectureCard from '../components/LectureCard';
import { CloudUploadIcon, GraduationCapIcon, SearchIcon } from '../components/ActionIcons';
import MockExam from '../components/MockExam';
import { filterLectures, LectureFilter, RECENT_DAYS } from '../lib/lectures';
import { useTheme } from '../lib/ThemeProvider';
import type { Colors } from '../lib/theme';
import { isStale, MAX_UPLOAD_BYTES, TOO_LARGE, validateUpload } from '../lib/quiz';
import { FILE_TYPES, fileType } from '../lib/file-types';
import { supabase } from '../lib/supabase';
import { COURSE_COLUMNS, Course, DOC_COLUMNS, Doc } from '../lib/types';
import DocumentScreen from './DocumentScreen';
import SharedMaterialScreen, { SharedMaterial } from './SharedMaterialScreen';
import { BUSY_MESSAGE } from '../lib/provider';
import { hoverCard, useHoverCards } from '../lib/hover-card';

const MESSAGES: Record<string, string> = {
  ProviderBusy: BUSY_MESSAGE,
  RateLimited: 'Daily limit reached (20 lectures). Try again tomorrow.',
  AlreadyProcessing: 'This lecture is already being processed.',
  LlmNotConfigured: 'The AI service is not set up yet.',
};
const POLL_MS = 3000;
const FILTERS: [LectureFilter, string][] = [['all', 'All lectures'], ['recent', 'Recently uploaded'], ['course', 'By course']];
const BUCKETS = { PDF: 'lectures', AUDIO: 'recordings' } as const;
const FUNCTIONS = { PDF: 'process-document', AUDIO: 'process-recording' } as const;

export default function DocumentsScreen() {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  const phone = useWindowDimensions().width < 720; // as in HomeScreen
  const [docs, setDocs] = useState<Doc[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [courseId, setCourseId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [shared, setShared] = useState<SharedMaterial[]>([]);
  const [openShare, setOpenShare] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false); // the search box has the focus
  // Names of archived courses too: their lectures are still listed, so search has to find them.
  const [searchCourses, setSearchCourses] = useState<Course[]>([]);
  const [filter, setFilter] = useState<LectureFilter>('all');
  const [filterCourse, setFilterCourse] = useState<string | null>(null);
  // Mock Exam is a view of its own, not a filter of the list.
  const [examView, setExamView] = useState(false);
  const [examVisited, setExamVisited] = useState(false); // once made, the exam stays when you look away
  const [examOpen, setExamOpen] = useState(false);
  const [examCourse, setExamCourse] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const load = useCallback(async () => {
    const [d, c, s, every] = await Promise.all([
      supabase.from('documents').select(DOC_COLUMNS).order('created_at', { ascending: false }),
      supabase.from('courses').select(COURSE_COLUMNS).eq('archived', false).order('code'),
      supabase.rpc('shared_with_me'),
      supabase.from('courses').select(COURSE_COLUMNS),
    ]);
    if (d.error || c.error) { setError('Could not load your lectures. Check your connection and try again.'); return; }
    setDocs((d.data ?? []) as Doc[]);
    setShared(s.error ? [] : (s.data ?? []) as SharedMaterial[]);
    // Also covers lectures deleted here or on another device.
    offlineCache.keepOnly((d.data ?? []).map((x) => x.id)).catch(() => {});
    setCourses(c.data ?? []);
    setSearchCourses(every.data ?? c.data ?? []);
  }, []);

  const loaded = useFirstLoad(load);
  useHoverCards(c.blue);

  // Web rules for this page only. They need an id to win over the global focus outline and the
  // card's own colours.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const style = document.createElement('style');
    style.textContent = `
      #library :focus:not(:focus-visible){outline:none;}
      #library :focus-visible{outline-color:${c.accent};}
      #library [data-cardlink]:focus-visible{outline-offset:-3px;}
      #library [data-dropzone]{transition:background-color 200ms,border-color 200ms,box-shadow 220ms,translate 220ms;}
      @media (hover:hover){#library [data-dropzone]:hover{background-color:color-mix(in srgb, ${c.purple} 17%, ${c.card});}}
      #library [data-dropzone][data-dragging="true"]{border-color:${c.purple};background-color:color-mix(in srgb, ${c.purple} 28%, ${c.card});}
      #library [data-filter]{transition:background-color 200ms,border-color 200ms;}
      @media (hover:hover){#library [data-filter]:hover{border-color:${c.purple};}}
      #library [data-lecturecard]{transition:background-color 220ms,border-color 220ms,box-shadow 220ms,translate 220ms;}
      @media (hover:hover){#library [data-lecturecard]:hover{
        background-color:color-mix(in srgb, ${c.blue} 12%, ${c.card});border-color:${c.blue};
        box-shadow:0 8px 20px rgba(185, 205, 233, 0.5);}}`;
    document.head.appendChild(style);
    return () => { style.remove(); };
  }, [c.accent, c.blue, c.card, c.purple]);

  // Poll while anything is still being processed (FR-3.4: status visible to the student).
  const working = docs.some((d) => d.status === 'PROCESSING' && !isStale(d.status, d.claimed_at, d.created_at));
  useEffect(() => {
    if (!working) return;
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [working, load]);

  async function process(documentId: string, kind: Doc['kind']) {
    const { error: fnError } = await supabase.functions.invoke(FUNCTIONS[kind], {
      body: { document_id: documentId },
    });
    if (!fnError) return;
    let code = fnError.message;
    if (fnError instanceof FunctionsHttpError) {
      code = (await fnError.context.json().catch(() => null))?.error ?? code;
    }
    setError(MESSAGES[code] ?? code);
  }

  async function upload() {
    setError(null);
    if (!courseId) return setError('Pick a course first (add one in the Courses tab).');
    const picked = await DocumentPicker.getDocumentAsync({
      // A browser filters best by extension; phones only know MIME types.
      type: Object.entries(FILE_TYPES).map(([ext, t]) => (Platform.OS === 'web' ? `.${ext}` : t.mime)),
      copyToCacheDirectory: true,
    });
    if (picked.canceled) return;
    const asset = picked.assets[0];
    await sendPdf(asset.name, asset.mimeType, asset.size, async () => (await fetch(asset.uri)).blob());
  }

  async function dropPdf(file: File) {
    setError(null);
    if (!courseId) return setError('Pick a course first (add one in the Courses tab).');
    await sendPdf(file.name, file.type, file.size, async () => file);
  }

  async function sendPdf(name: string, type: string | undefined, size: number | undefined, read: () => Promise<Blob>) {
    const bad = validateUpload(name, type, size);
    if (bad) return setError(bad);

    setBusy(true);
    try {
      const blob = await read();
      // The picker's size can be missing; the blob is the real thing.
      if (blob.size > MAX_UPLOAD_BYTES) return setError(TOO_LARGE);
      await save(blob, name, fileType(name, type)!, courseId!);
    } finally {
      setBusy(false);
    }
  }

  // Adds the row, uploads the file and starts processing. False if the file was not stored.
  async function save(blob: Blob, name: string, ext: keyof typeof FILE_TYPES, course: string) {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return setError('You are logged out.');
    const path = `${auth.user.id}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
    const row = await supabase
      .from('documents')
      .insert({ course_id: course, title: name.slice(0, 200), storage_path: path, kind: 'PDF' })
      .select('id')
      .single();
    if (row.error) return setError(row.error.message);

    // The bucket checks the type the file itself is sent with, which a browser may leave empty.
    const mime = FILE_TYPES[ext].mime;
    const up = await supabase.storage.from(BUCKETS.PDF).upload(path, blob.slice(0, blob.size, mime), { contentType: mime });
    if (up.error) {
      await supabase.from('documents').delete().eq('id', row.data.id);
      return setError(up.error.message);
    }
    closeForm();
    await load();
    await process(row.data.id, 'PDF');
    await load();
  }

  // The course is chosen again for every lecture: a choice left over from the last upload would
  // file the next one under the wrong course.
  function closeForm() {
    setFormOpen(false);
    setCourseId(null);
  }

  async function retry(d: Doc) {
    setError(null);
    await process(d.id, d.kind);
    load();
  }

  async function remove(d: Doc) {
    setError(null);
    // Storage first: if it fails the row stays and the student can try again.
    // A transcribed recording's audio is already gone, which is not an error.
    const rm = await supabase.storage.from(BUCKETS[d.kind]).remove([d.storage_path]);
    if (rm.error) return setError(rm.error.message);
    const del = await supabase.from('documents').delete().eq('id', d.id);
    if (del.error) return setError(del.error.message);
    load();
  }

  // The shell leaves the title to this page, so that the library can set it beside its button.
  const title = <Text accessibilityRole="header" style={[styles.title, phone && styles.titlePhone]}>Lectures</Text>;
  const titled = (page: ReactNode) => <View style={styles.titled}>{title}{page}</View>;

  const open = docs.find((d) => d.id === openId);
  if (open && open.status === 'READY') return titled(<DocumentScreen doc={open} onBack={() => setOpenId(null)} />);
  const sharedOpen = shared.find((s) => s.share_id === openShare);
  if (sharedOpen) return titled(<SharedMaterialScreen item={sharedOpen} onBack={() => setOpenShare(null)} />);

  const found = filterLectures(docs, searchCourses, { query, filter, courseId: filterCourse });
  const uploadButton = (label: string, wide = false) => (
    <Pressable accessibilityRole="button" style={[styles.upload, wide && styles.uploadWide]} onPress={() => { setFormOpen(true); load(); }}>
      <CloudUploadIcon color={c.onPurple} />
      <Text style={styles.uploadText}>{label}</Text>
    </Pressable>
  );

  // Courses that have a lecture an exam can be made from.
  const readyDocs = docs.filter((d) => d.status === 'READY');
  const examCourses = searchCourses.filter((x) => readyDocs.some((d) => d.course_id === x.id));
  // With only one such course there is nothing to choose.
  const examFor = examCourses.length === 1 ? examCourses[0].id : examCourses.some((x) => x.id === examCourse) ? examCourse : null;

  const examChoice = (id: string | null, label: string) => (
    <Pressable key={id ?? 'all'} accessibilityRole="radio" accessibilityState={{ checked: examFor === id }} aria-checked={examFor === id}
      style={[styles.filter, examFor === id && styles.filterOn]} onPress={() => setExamCourse(id)}>
      <Text style={[styles.filterText, examFor === id && styles.filterTextOn]}>{label}</Text>
    </Pressable>
  );

  const listHeader = (
    <View style={styles.listHeader}>
      {/* Part of the scrolling list, so a tall form is never cut off. */}
      {formOpen && (
        <UploadForm courses={courses} courseId={courseId} onCourse={setCourseId} busy={busy} error={error}
          onChoosePdf={upload} onDropPdf={dropPdf}
          onClose={closeForm} />
      )}
      {!formOpen && error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {docs.length > 0 && (
        <>
          <View style={styles.toolbar}>
            {!examView && (
              <View style={[styles.search, searching && styles.searchOn]}>
                <SearchIcon color={c.muted} />
                <TextInput accessibilityLabel="Search lectures" placeholder="Search by file name or course" placeholderTextColor={c.muted}
                  value={query} onChangeText={setQuery} autoCorrect={false} autoCapitalize="none"
                  onFocus={() => setSearching(true)} onBlur={() => setSearching(false)}
                  // The border and ring around the box show the focus, in place of the global dark outline.
                  {...({ dataSet: { ringless: 'true' } } as object)}
                  style={styles.searchInput} />
              </View>
            )}
            <View style={styles.chips}>
              {FILTERS.map(([id, label]) => (
                <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: !examView && filter === id }} aria-pressed={!examView && filter === id}
                  style={[styles.filter, !examView && filter === id && styles.filterOn]} onPress={() => { setExamView(false); setFilter(id); setFilterCourse(null); }}
                  {...({ dataSet: { filter: 'true' } } as object)}>
                  <Text style={[styles.filterText, !examView && filter === id && styles.filterTextOn]}>{label}</Text>
                </Pressable>
              ))}
              <Pressable accessibilityRole="button" accessibilityState={{ selected: examView }} aria-pressed={examView}
                style={[styles.filter, styles.exam, examView && styles.filterOn]} onPress={() => { setExamView(true); setExamVisited(true); }}
                {...({ dataSet: { filter: 'true' } } as object)}>
                <GraduationCapIcon color={examView ? c.onPurple : c.ink} />
                <Text style={[styles.filterText, examView && styles.filterTextOn]}>Mock Exam</Text>
              </Pressable>
            </View>
          </View>
          {!examView && filter === 'course' && (
            <View style={styles.chips}>
              {courses.map((course, index) => (
                <CourseChip key={course.id} code={course.code} name={course.name} index={index} selected={filterCourse === course.id}
                  onPress={() => setFilterCourse(filterCourse === course.id ? null : course.id)} />
              ))}
            </View>
          )}
        </>
      )}
      {examVisited && (
        <View style={[styles.examBox, !examView && styles.hidden]}>
          {examCourses.length > 1 && !examOpen && (
            <View accessibilityRole="radiogroup" accessibilityLabel="Exam course" style={styles.chips}>
              {examChoice(null, 'All courses')}
              {examCourses.map((x) => examChoice(x.id, `${x.code} ${x.name}`))}
            </View>
          )}
          <MockExam courseId={examFor} ready={readyDocs.length > 0} onOpenChange={setExamOpen} />
        </View>
      )}
      {!examView && shared.length > 0 && (
        <View {...hoverCard} style={styles.sharedBox}>
          <Text accessibilityRole="header" style={styles.docTitle}>Shared with me</Text>
          {shared.map((s) => (
            <Pressable key={s.share_id} accessibilityRole="button" style={tap} onPress={() => setOpenShare(s.share_id)}>
              <Text style={styles.link}>{s.title} · from {s.owner_name}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );

  return (
    <View nativeID="library" style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          {title}
          <Text style={styles.subtitle}>Manage and access all your uploaded study materials.</Text>
        </View>
        {!formOpen && docs.length > 0 && uploadButton('Upload new lecture', phone)}
      </View>
      <FlatList
        style={styles.list}
        contentContainerStyle={styles.listContent}
        data={examView ? [] : found}
        keyExtractor={(d) => d.id}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={listHeader}
        ListEmptyComponent={!loaded ? <Loading /> : examView ? undefined : docs.length ? (
          <View {...hoverCard} style={styles.empty}>
            <Text accessibilityRole="header" style={styles.emptyTitle}>No lectures found</Text>
            <Text style={styles.meta}>
              {filter === 'recent' && !query.trim() ? `Nothing was uploaded in the last ${RECENT_DAYS} days.` : 'Try another file name or course.'}
            </Text>
            <Pressable accessibilityRole="button" style={tap} onPress={() => { setQuery(''); setFilter('all'); setFilterCourse(null); }}>
              <Text style={styles.link}>Show all lectures</Text>
            </Pressable>
          </View>
        ) : formOpen ? undefined : (
          <View {...hoverCard} style={styles.empty}>
            <View aria-hidden style={styles.sheet}><Text style={styles.sheetText}>FILE</Text></View>
            <Text accessibilityRole="header" style={styles.emptyTitle}>No lectures yet</Text>
            <Text style={styles.meta}>Upload your first lecture to get started.</Text>
            {uploadButton('Upload Lecture')}
          </View>
        )}
        renderItem={({ item }) => (
          <LectureCard doc={item} course={courses.find((x) => x.id === item.course_id)}
            stale={isStale(item.status, item.claimed_at, item.created_at)}
            onOpen={() => setOpenId(item.id)} onRetry={() => retry(item)} onDelete={() => remove(item)} />
        )}
      />
    </View>
  );
}

function makeStyles(c: Colors) {
  return StyleSheet.create({
  // A comfortable reading width, in the middle of a wide screen.
  container: { flex: 1, width: '100%', maxWidth: 1120, alignSelf: 'center' },
  titled: { flex: 1, gap: 12 },
  title: { color: c.ink, fontSize: 28, fontWeight: '800' },
  titlePhone: { fontSize: 22 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  link: { color: c.coral, fontWeight: '700' },
  error: { color: c.danger },
  meta: { color: c.muted },
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 16 },
  headerText: { flexShrink: 1, gap: 2 },
  subtitle: { color: c.muted, fontSize: 14 },
  upload: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, paddingHorizontal: 20, borderRadius: 999, backgroundColor: c.purple, boxShadow: '0 8px 18px rgba(185, 154, 232, 0.4)' },
  uploadWide: { width: '100%' },
  uploadText: { color: c.onPurple, fontWeight: '800' },
  // The list is a little wider than the page, so a lifted card's shadow is not cut off.
  list: { marginHorizontal: -8 },
  listContent: { paddingHorizontal: 8, paddingBottom: 12 },
  listHeader: { gap: 14, paddingTop: 4, paddingBottom: 16 },
  toolbar: { gap: 12 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 18, borderRadius: 999, borderWidth: 1.5, borderColor: c.blueLine, backgroundColor: c.card },
  searchInput: { flex: 1, minWidth: 0, minHeight: 44, color: c.ink, fontSize: 15 },
  searchOn: { borderColor: c.purple, boxShadow: '0 0 0 3px rgba(185, 154, 232, 0.35)' },
  filter: { minHeight: 44, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 999, borderWidth: 1, borderColor: c.blueLine, backgroundColor: c.card },
  // The same pill as the filters; only the icon and a lavender edge set it apart.
  exam: { flexDirection: 'row', alignItems: 'center', gap: 6, borderColor: c.purple },
  examBox: { gap: 10 },
  hidden: { display: 'none' },
  filterOn: { backgroundColor: c.purple, borderColor: c.purple },
  filterText: { color: c.ink, fontWeight: '700', fontSize: 13 },
  filterTextOn: { color: c.onPurple },
  sharedBox: { gap: 4, padding: 14, backgroundColor: c.card, borderRadius: 16, borderWidth: 1, borderColor: c.blueLine },
  empty: { alignItems: 'center', gap: 10, marginTop: 12, paddingVertical: 36, paddingHorizontal: 24, backgroundColor: c.card, borderRadius: 20, borderWidth: 1, borderColor: c.blueLine, boxShadow: c.shadow },
  emptyTitle: { color: c.ink, fontSize: 20, fontWeight: '800' },
  sheet: { width: 64, height: 78, borderRadius: 14, backgroundColor: c.blue, alignItems: 'center', justifyContent: 'center' },
  sheetText: { color: c.onPurple, fontSize: 16, fontWeight: '800' },
  docTitle: { fontWeight: '800', color: c.ink },
  });
}
