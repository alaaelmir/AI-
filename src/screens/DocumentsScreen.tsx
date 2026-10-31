import { FunctionsHttpError } from '@supabase/supabase-js';
import * as DocumentPicker from 'expo-document-picker';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { isStale, MAX_UPLOAD_BYTES, validateUpload } from '../lib/quiz';
import { supabase } from '../lib/supabase';
import { Course, DOC_COLUMNS, Doc } from '../lib/types';
import DocumentScreen from './DocumentScreen';

const MESSAGES: Record<string, string> = {
  RateLimited: 'Daily limit reached (20 documents). Try again tomorrow.',
  AlreadyProcessing: 'This document is already being processed.',
  LlmNotConfigured: 'The AI service is not set up yet.',
};
const POLL_MS = 3000;

export default function DocumentsScreen() {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [courseId, setCourseId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [d, c] = await Promise.all([
      supabase.from('documents').select(DOC_COLUMNS).order('created_at', { ascending: false }),
      supabase.from('courses').select('id, code, name, archived').eq('archived', false).order('code'),
    ]);
    if (d.error || c.error) { setError((d.error ?? c.error)!.message); return; }
    setDocs((d.data ?? []) as Doc[]);
    setCourses(c.data ?? []);
  }, []);

  useEffect(() => { load(); }, [load]);

  // Poll while anything is still being processed (FR-3.4: status visible to the student).
  const working = docs.some((d) => d.status === 'PROCESSING' && !isStale(d.status, d.claimed_at, d.created_at));
  useEffect(() => {
    if (!working) return;
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [working, load]);

  async function process(documentId: string) {
    const { error: fnError } = await supabase.functions.invoke('process-document', {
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
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return setError('You are logged out.');
      const blob = await (await fetch(asset.uri)).blob();
      // The picker's size can be missing; the blob is the real thing.
      if (blob.size > MAX_UPLOAD_BYTES) return setError('The PDF is larger than 10 MB.');

      const path = `${auth.user.id}/${Date.now()}-${Math.random().toString(36).slice(2)}.pdf`;
      const row = await supabase
        .from('documents')
        .insert({ course_id: courseId, title: asset.name.slice(0, 200), storage_path: path })
        .select('id')
        .single();
      if (row.error) return setError(row.error.message);

      const up = await supabase.storage.from('lectures').upload(path, blob, { contentType: 'application/pdf' });
      if (up.error) {
        await supabase.from('documents').delete().eq('id', row.data.id);
        return setError(up.error.message);
      }
      await load();
      await process(row.data.id);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function retry(d: Doc) {
    setError(null);
    await process(d.id);
    load();
  }

  async function remove(d: Doc) {
    setDeleteId(null);
    // Storage first: if it fails the row stays and the student can try again.
    const rm = await supabase.storage.from('lectures').remove([d.storage_path]);
    if (rm.error) return setError(rm.error.message);
    const del = await supabase.from('documents').delete().eq('id', d.id);
    if (del.error) return setError(del.error.message);
    load();
  }

  const open = docs.find((d) => d.id === openId);
  if (open && open.status === 'READY') return <DocumentScreen doc={open} onBack={() => setOpenId(null)} />;

  const codeOf = (id: string) => courses.find((c) => c.id === id)?.code ?? '';

  return (
    <View style={styles.container}>
      <View style={styles.form}>
        <Text style={styles.meta}>Upload a lecture PDF (max 10 MB, 40 pages, text-based) for a summary and quiz.</Text>
        <View style={styles.chips}>
          {courses.map((c) => (
            <Pressable key={c.id} onPress={() => setCourseId(c.id)} style={[styles.chip, courseId === c.id && styles.chipOn]}>
              <Text style={courseId === c.id && styles.chipOnText}>{c.code}</Text>
            </Pressable>
          ))}
        </View>
        <Pressable style={[styles.button, busy && styles.disabled]} onPress={upload} disabled={busy}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Choose PDF</Text>}
        </Pressable>
        {error && <Text style={styles.error}>{error}</Text>}
      </View>
      <FlatList
        data={docs}
        keyExtractor={(d) => d.id}
        ListEmptyComponent={<Text style={styles.empty}>No documents yet.</Text>}
        renderItem={({ item }) => {
          const stale = isStale(item.status, item.claimed_at, item.created_at);
          const failed = item.status === 'FAILED' || stale;
          return (
            <View style={styles.row}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.docTitle}>{item.title}</Text>
                <Text style={styles.meta}>{codeOf(item.course_id)} · {new Date(item.created_at).toLocaleDateString()}</Text>
                {item.status === 'READY' && (
                  <Pressable onPress={() => setOpenId(item.id)}><Text style={styles.link}>Open summary and quiz</Text></Pressable>
                )}
                {item.status === 'PROCESSING' && !stale && <Text style={styles.meta}>Processing…</Text>}
                {failed && (
                  <>
                    <Text style={styles.error}>
                      Failed: {stale ? 'processing timed out.' : item.fail_reason ?? 'unknown error.'}
                    </Text>
                    <Pressable onPress={() => retry(item)}><Text style={styles.link}>Retry</Text></Pressable>
                  </>
                )}
              </View>
              {deleteId === item.id ? (
                <View style={{ gap: 4 }}>
                  <Pressable onPress={() => remove(item)}><Text style={styles.error}>Confirm delete</Text></Pressable>
                  <Pressable onPress={() => setDeleteId(null)}><Text style={styles.link}>Cancel</Text></Pressable>
                </View>
              ) : (
                <Pressable onPress={() => setDeleteId(item.id)}><Text style={styles.error}>Delete</Text></Pressable>
              )}
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  form: { gap: 8, marginBottom: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderWidth: 1, borderColor: '#ccc', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  chipOn: { backgroundColor: '#2563eb', borderColor: '#2563eb' },
  chipOnText: { color: '#fff' },
  button: { backgroundColor: '#2563eb', borderRadius: 8, padding: 12, alignItems: 'center' },
  disabled: { opacity: 0.6 },
  buttonText: { color: '#fff', fontWeight: '600' },
  link: { color: '#2563eb' },
  error: { color: '#b00020' },
  meta: { color: '#666' },
  empty: { color: '#666', textAlign: 'center', marginTop: 24 },
  row: { flexDirection: 'row', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#eee' },
  docTitle: { fontWeight: '600' },
});
