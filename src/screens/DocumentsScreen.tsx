import { FunctionsHttpError } from '@supabase/supabase-js';
import * as DocumentPicker from 'expo-document-picker';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import CourseChip from '../components/CourseChip';
import { Loading, useFirstLoad } from '../components/Busy';
import { FoldingForm } from '../components/Form';
import { offlineCache } from '../lib/offline';
import { courseMark, tap } from '../lib/design';
import { chipTone } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import type { Colors } from '../lib/theme';
import { isStale, MAX_UPLOAD_BYTES, validateUpload } from '../lib/quiz';
import { audioType, clock, MAX_AUDIO_BYTES, recordingExtension, validateAudio } from '../lib/recording';
import { canRecord, useRecorder } from '../lib/useRecorder';
import { supabase } from '../lib/supabase';
import { COURSE_COLUMNS, Course, DOC_COLUMNS, Doc } from '../lib/types';
import DocumentScreen from './DocumentScreen';
import SharedMaterialScreen, { SharedMaterial } from './SharedMaterialScreen';
import { BUSY_MESSAGE } from '../lib/provider';

const MESSAGES: Record<string, string> = {
  ProviderBusy: BUSY_MESSAGE,
  RateLimited: 'Daily limit reached (20 lectures). Try again tomorrow.',
  AlreadyProcessing: 'This lecture is already being processed.',
  LlmNotConfigured: 'The AI service is not set up yet.',
};
const POLL_MS = 3000;
const BUCKETS = { PDF: 'lectures', AUDIO: 'recordings' } as const;
const FUNCTIONS = { PDF: 'process-document', AUDIO: 'process-recording' } as const;

type Audio = { blob: Blob; name: string; courseId: string };

// Length of an audio file, where the browser can tell.
function audioSeconds(uri: string): Promise<number | undefined> {
  if (Platform.OS !== 'web') return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const el = document.createElement('audio');
    el.preload = 'metadata';
    el.onloadedmetadata = () => resolve(el.duration);
    el.onerror = () => resolve(undefined);
    setTimeout(() => resolve(undefined), 5000);
    el.src = uri;
  });
}

export default function DocumentsScreen() {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [courseId, setCourseId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [shared, setShared] = useState<SharedMaterial[]>([]);
  const [openShare, setOpenShare] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [consent, setConsent] = useState(false);
  // A recording that is not uploaded yet, kept so a failed upload does not lose it.
  const [unsent, setUnsent] = useState<Audio | null>(null);
  const [recordCourse, setRecordCourse] = useState<string | null>(null);
  const recorder = useRecorder((blob) => {
    if (!recordCourse) return;
    const name = `Recording ${new Date().toLocaleString()}.${recordingExtension(blob.type)}`;
    sendAudio({ blob, name, courseId: recordCourse });
  });

  const load = useCallback(async () => {
    const [d, c, s] = await Promise.all([
      supabase.from('documents').select(DOC_COLUMNS).order('created_at', { ascending: false }),
      supabase.from('courses').select(COURSE_COLUMNS).eq('archived', false).order('code'),
      supabase.rpc('shared_with_me'),
    ]);
    if (d.error || c.error) { setError('Could not load your lectures. Check your connection and try again.'); return; }
    setDocs((d.data ?? []) as Doc[]);
    setShared(s.error ? [] : (s.data ?? []) as SharedMaterial[]);
    // Also covers lectures deleted here or on another device.
    offlineCache.keepOnly((d.data ?? []).map((x) => x.id)).catch(() => {});
    setCourses(c.data ?? []);
  }, []);

  const loaded = useFirstLoad(load);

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
    const picked = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true });
    if (picked.canceled) return;
    const asset = picked.assets[0];
    const bad = validateUpload(asset.name, asset.mimeType, asset.size);
    if (bad) return setError(bad);

    setBusy(true);
    try {
      const blob = await (await fetch(asset.uri)).blob();
      // The picker's size can be missing; the blob is the real thing.
      if (blob.size > MAX_UPLOAD_BYTES) return setError('The PDF is larger than 10 MB.');
      await save(blob, asset.name, 'PDF', courseId);
    } finally {
      setBusy(false);
    }
  }

  // Adds the row, uploads the file and starts processing. False if the file was not stored.
  async function save(blob: Blob, name: string, kind: Doc['kind'], course: string): Promise<boolean> {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) { setError('You are logged out.'); return false; }
    // An audio name was validated, so it ends in a known extension; a PDF may have none.
    const extension = kind === 'PDF' ? 'pdf' : name.slice(name.lastIndexOf('.') + 1).toLowerCase();
    const path = `${auth.user.id}/${Date.now()}-${Math.random().toString(36).slice(2)}.${extension}`;
    const row = await supabase
      .from('documents')
      .insert({ course_id: course, title: name.slice(0, 200), storage_path: path, kind })
      .select('id')
      .single();
    if (row.error) { setError(row.error.message); return false; }

    const contentType = kind === 'PDF' ? 'application/pdf' : audioType(name)!;
    const up = await supabase.storage.from(BUCKETS[kind]).upload(path, blob, { contentType });
    if (up.error) {
      await supabase.from('documents').delete().eq('id', row.data.id);
      setError(up.error.message);
      return false;
    }
    setFormOpen(false);
    await load();
    await process(row.data.id, kind);
    await load();
    return true;
  }

  async function sendAudio(audio: Audio) {
    setError(null);
    setUnsent(audio);
    const bad = validateAudio(audio.name, audio.blob.size);
    if (bad) return setError(bad);
    setBusy(true);
    try {
      if (await save(audio.blob, audio.name, 'AUDIO', audio.courseId)) {
        setUnsent(null);
        setConsent(false);
      }
    } catch {
      setError('Upload failed. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function record() {
    setError(null);
    if (!courseId) return setError('Pick a course first (add one in the Courses tab).');
    setRecordCourse(courseId);
    const problem = await recorder.start();
    if (problem) setError(problem);
  }

  async function uploadAudio() {
    setError(null);
    if (!courseId) return setError('Pick a course first (add one in the Courses tab).');
    const picked = await DocumentPicker.getDocumentAsync({ type: 'audio/*', copyToCacheDirectory: true });
    if (picked.canceled) return;
    const asset = picked.assets[0];
    const bad = validateAudio(asset.name, asset.size, await audioSeconds(asset.uri));
    if (bad) return setError(bad);
    const blob = await (await fetch(asset.uri)).blob();
    if (blob.size > MAX_AUDIO_BYTES) return setError('The recording is larger than 25 MB.');
    await sendAudio({ blob, name: asset.name, courseId });
  }

  async function retry(d: Doc) {
    setError(null);
    await process(d.id, d.kind);
    load();
  }

  async function remove(d: Doc) {
    setDeleteId(null);
    // Storage first: if it fails the row stays and the student can try again.
    // A transcribed recording's audio is already gone, which is not an error.
    const rm = await supabase.storage.from(BUCKETS[d.kind]).remove([d.storage_path]);
    if (rm.error) return setError(rm.error.message);
    const del = await supabase.from('documents').delete().eq('id', d.id);
    if (del.error) return setError(del.error.message);
    load();
  }

  const open = docs.find((d) => d.id === openId);
  if (open && open.status === 'READY') return <DocumentScreen doc={open} onBack={() => setOpenId(null)} />;
  const sharedOpen = shared.find((s) => s.share_id === openShare);
  if (sharedOpen) return <SharedMaterialScreen item={sharedOpen} onBack={() => setOpenShare(null)} />;

  const codeOf = (id: string) => courses.find((c) => c.id === id)?.code ?? '';

  return (
    <View style={styles.container}>
      <FoldingForm open={formOpen || (loaded && docs.length === 0)} onToggle={setFormOpen} openLabel="Upload lecture" title="Upload a lecture">
        <Text style={styles.meta}>Upload a lecture PDF (max 10 MB, 40 pages, text-based) for a summary and quiz.</Text>
        <View style={styles.chips}>
          {courses.map((c, index) => (
            <CourseChip key={c.id} code={c.code} name={c.name} index={index} selected={courseId === c.id} onPress={() => setCourseId(c.id)} />
          ))}
        </View>
        <CourseInfo course={courses.find((c) => c.id === courseId)} />
        <Pressable accessibilityRole="button" style={[styles.button, busy && styles.disabled]} onPress={upload} disabled={busy}>
          {busy ? <ActivityIndicator color={c.onAccent} /> : <Text style={styles.buttonText}>Choose PDF</Text>}
        </Pressable>
        <Text style={styles.docTitle}>Or a lecture recording</Text>
        <Text style={styles.meta}>
          Up to 30 minutes and 25 MB, 2 recordings a day. The audio is sent to Groq to be written down, then deleted.
        </Text>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: consent }}
          style={styles.consent}
          onPress={() => setConsent(!consent)}
        >
          <Text style={styles.link}>{consent ? '☑' : '☐'}</Text>
          <Text style={[styles.meta, { flex: 1 }]}>
            The lecturer and the people recorded agreed to this recording.
          </Text>
        </Pressable>
        <View style={styles.chips}>
          {canRecord && (
            <Pressable
              accessibilityRole="button"
              style={[styles.button, styles.audioButton, (!consent || busy || recorder.recording) && styles.disabled]}
              onPress={record}
              disabled={!consent || busy || recorder.recording}
            >
              <Text style={styles.buttonText}>Record</Text>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            style={[styles.button, styles.audioButton, (!consent || busy || recorder.recording) && styles.disabled]}
            onPress={uploadAudio}
            disabled={!consent || busy || recorder.recording}
          >
            <Text style={styles.buttonText}>Choose audio file</Text>
          </Pressable>
        </View>
      </FoldingForm>
      {recorder.recording && (
        <View style={styles.row}>
          <Text accessibilityLiveRegion="polite" style={[styles.docTitle, { flex: 1 }]}>
            Recording {clock(recorder.seconds)} of 30:00. Stay on this tab.
          </Text>
          <Pressable accessibilityRole="button" style={tap} onPress={recorder.stop}><Text style={styles.error}>Stop</Text></Pressable>
        </View>
      )}
      {unsent && !busy && !recorder.recording && (
        <View style={styles.row}>
          <Text style={[styles.meta, { flex: 1 }]}>Not uploaded: {unsent.name}</Text>
          <Pressable accessibilityRole="button" style={tap} onPress={() => sendAudio(unsent)}><Text style={styles.link}>Try again</Text></Pressable>
          <Pressable accessibilityRole="button" style={tap} onPress={() => { setUnsent(null); setError(null); }}><Text style={styles.error}>Discard</Text></Pressable>
        </View>
      )}
      {error && <Text style={styles.error}>{error}</Text>}
      {shared.length > 0 && (
        <View style={styles.row}>
          <View style={{ flex: 1, gap: 6 }}>
            <Text accessibilityRole="header" style={styles.docTitle}>Shared with me</Text>
            {shared.map((s) => (
              <Pressable key={s.share_id} accessibilityRole="button" style={tap} onPress={() => setOpenShare(s.share_id)}>
                <Text style={styles.link}>{s.title} · from {s.owner_name}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}
      <FlatList
        data={docs}
        scrollEventThrottle={100}
        onScroll={(e) => {
          if (formOpen && !busy && !recorder.recording && e.nativeEvent.contentOffset.y > 24) setFormOpen(false);
        }}
        keyExtractor={(d) => d.id}
        ListEmptyComponent={loaded ? <Text style={styles.empty}>No lectures yet.</Text> : <Loading />}
        renderItem={({ item }) => {
          const stale = isStale(item.status, item.claimed_at, item.created_at);
          const failed = item.status === 'FAILED' || stale;
          const course = courses.find((c) => c.id === item.course_id);
          const tone = chipTone(c, Math.max(0, courses.findIndex((c) => c.id === item.course_id)));
          const statusTone = failed ? c.chips[0] : item.status === 'READY' ? c.chips[2] : c.chips[1];
          return (
            <View style={styles.row}>
              <View style={[styles.badge, { backgroundColor: statusTone.bg }]}>
                <Text style={{ color: statusTone.fg, fontWeight: '800' }}>{courseMark(course?.name ?? '', course?.code ?? '')}</Text>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.docTitle}>{item.title}</Text>
                <Text style={[styles.meta, { color: tone.fg }]}>{codeOf(item.course_id)}{course?.professor ? ` · ${course.professor}` : ''} · {new Date(item.created_at).toLocaleDateString()}</Text>
                {item.status === 'READY' && (
                  <Pressable accessibilityRole="button" style={tap} onPress={() => setOpenId(item.id)}><Text style={styles.link}>Open summary and quiz</Text></Pressable>
                )}
                {item.status === 'PROCESSING' && !stale && <Text style={styles.meta}>{item.kind === 'AUDIO' ? 'Transcribing…' : 'Processing…'}</Text>}
                {failed && (
                  <>
                    <Text style={styles.error}>
                      Failed: {stale ? 'processing timed out.' : item.fail_reason ?? 'unknown error.'}
                    </Text>
                    <Pressable accessibilityRole="button" style={tap} onPress={() => retry(item)}><Text style={styles.link}>Retry</Text></Pressable>
                  </>
                )}
              </View>
              {deleteId === item.id ? (
                <View style={{ gap: 4 }}>
                  <Pressable accessibilityRole="button" style={tap} onPress={() => remove(item)}><Text style={styles.error}>Confirm delete</Text></Pressable>
                  <Pressable accessibilityRole="button" style={tap} onPress={() => setDeleteId(null)}><Text style={styles.link}>Cancel</Text></Pressable>
                </View>
              ) : (
                <Pressable accessibilityRole="button" style={tap} onPress={() => setDeleteId(item.id)}><Text style={styles.error}>Delete</Text></Pressable>
              )}
            </View>
          );
        }}
      />
    </View>
  );
}

function CourseInfo({ course }: { course: Course | undefined }) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  if (!course || (!course.professor && !course.description)) return null;
  return (
    <View style={styles.courseInfo}>
      <Text style={styles.docTitle}>{course.name}</Text>
      {course.professor ? <Text style={styles.meta}>Taught by {course.professor}</Text> : null}
      {course.description ? <Text style={styles.meta}>{course.description}</Text> : null}
    </View>
  );
}

function makeStyles(c: Colors) {
  return StyleSheet.create({
  courseInfo: { gap: 2, backgroundColor: c.wash, borderRadius: 14, padding: 12 },
  container: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  consent: { flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 44 },
  audioButton: { flexGrow: 1 },
  button: { backgroundColor: c.coral, borderRadius: 999, padding: 14, alignItems: 'center' },
  disabled: { opacity: 0.6 },
  buttonText: { color: c.onAccent, fontWeight: '700' },
  link: { color: c.coral, fontWeight: '700' },
  error: { color: c.danger },
  meta: { color: c.muted },
  empty: { color: c.muted, textAlign: 'center', marginTop: 24, backgroundColor: c.card, borderRadius: 18, padding: 24 },
  row: {
    flexDirection: 'row', gap: 12, alignItems: 'flex-start',
    backgroundColor: c.card, borderRadius: 18, padding: 14, marginBottom: 10, boxShadow: c.shadow,
  },
  badge: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  docTitle: { fontWeight: '800', color: c.ink },
  });
}
