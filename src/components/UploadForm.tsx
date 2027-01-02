import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View, type ViewInstance } from 'react-native';
import { CloudUploadIcon, ShieldIcon, UserIcon } from './ActionIcons';
import { useTheme } from '../lib/ThemeProvider';
import { MAX_UPLOAD_MB } from '../lib/quiz';
import type { Colors } from '../lib/theme';
import type { Course } from '../lib/types';

// The panel for adding a lecture: its course, then its file. The screen owns the
// state and does the uploading.
export default function UploadForm(props: {
  courses: Course[];
  courseId: string | null;
  onCourse: (id: string) => void;
  busy: boolean;
  error: string | null;
  onChoosePdf: () => void;
  onDropPdf: (file: File) => void;
  onClose: () => void;
}) {
  const { courses, courseId, busy } = props;
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  const course = courses.find((x) => x.id === courseId);

  const zone = useRef<ViewInstance>(null);
  const [dragging, setDragging] = useState(false);
  // The listeners are added once, so they call through this to reach the latest props.
  const drop = useRef(props.onDropPdf);
  drop.current = busy ? () => {} : props.onDropPdf;

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = zone.current as unknown as HTMLElement | null;
    if (!node) return;
    const files = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
    const over = (e: DragEvent) => { if (files(e)) { e.preventDefault(); setDragging(true); } };
    const leave = (e: DragEvent) => { if (!node.contains(e.relatedTarget as Node | null)) setDragging(false); };
    const dropped = (e: DragEvent) => {
      e.preventDefault();
      setDragging(false);
      const file = e.dataTransfer?.files[0];
      if (file) drop.current(file);
    };
    // A file dropped beside the box would otherwise replace the app with the file.
    const guard = (e: DragEvent) => { if (files(e)) e.preventDefault(); };
    node.addEventListener('dragover', over);
    node.addEventListener('dragleave', leave);
    node.addEventListener('drop', dropped);
    window.addEventListener('dragover', guard);
    window.addEventListener('drop', guard);
    return () => {
      node.removeEventListener('dragover', over);
      node.removeEventListener('dragleave', leave);
      node.removeEventListener('drop', dropped);
      window.removeEventListener('dragover', guard);
      window.removeEventListener('drop', guard);
    };
  }, []);

  const step = (number: string, label: string) => (
    <View style={styles.step}>
      <View aria-hidden style={styles.stepMark}><Text style={styles.stepNumber}>{number}</Text></View>
      <Text accessibilityRole="header" style={styles.label}>{label}</Text>
    </View>
  );

  return (
    <View style={styles.panel}>
      <View style={styles.head}>
        <View style={styles.headText}>
          <Text accessibilityRole="header" style={styles.panelTitle}>Upload a lecture</Text>
          <Text style={styles.meta}>Pick its course, then add the file.</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Close form" onPress={props.onClose} style={styles.close}>
          <Text style={styles.closeText}>✕</Text>
        </Pressable>
      </View>

      <View style={styles.group}>
        {step('1', 'Select course')}
        {courses.length === 0 && <Text style={styles.meta}>Add a course in the Courses tab first.</Text>}
        <View accessibilityRole="radiogroup" accessibilityLabel="Course" style={styles.courses}>
          {courses.map((x) => {
            const on = x.id === courseId;
            return (
              <Pressable key={x.id} accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on}
                accessibilityLabel={`${x.code} ${x.name}`} style={[styles.course, on && styles.courseOn]} onPress={() => props.onCourse(x.id)}>
                <View aria-hidden style={[styles.mark, on && styles.markOn]}>{on && <Text style={styles.tick}>✓</Text>}</View>
                <View style={styles.courseText}>
                  <Text style={styles.courseCode}>{x.code}</Text>
                  <Text numberOfLines={1} style={styles.courseName}>{x.name}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
        {course && (
          <View style={styles.professor}>
            <UserIcon color={c.muted} />
            <Text style={styles.value}>Professor: {course.professor || 'Not set for this course'}</Text>
            {course.description ? <Text style={styles.meta}>· {course.description}</Text> : null}
          </View>
        )}
      </View>

      {props.error && <Text accessibilityRole="alert" style={styles.error}>{props.error}</Text>}

      <View style={styles.group}>
        {step('2', 'Add your file')}
        <View ref={zone} style={[styles.zone, dragging && styles.zoneOver]}
          {...({ dataSet: { dropzone: 'true', card: 'true', dragging: String(dragging) } } as object)}>
          <View aria-hidden style={styles.cloud}><CloudUploadIcon color={c.onPurple} size={30} /></View>
          <Text accessibilityRole="header" style={styles.heading}>Upload your lecture materials</Text>
          {Platform.OS === 'web' && <Text style={styles.centered}>Drag and drop a file here, or choose one</Text>}
          <View accessibilityLabel="PDF, Word, PowerPoint, TXT and Markdown" style={styles.formats}>
            {['PDF', 'Word', 'PowerPoint', 'TXT', 'Markdown'].map((name) => (
              <View key={name} style={styles.format}><Text style={styles.formatText}>{name}</Text></View>
            ))}
          </View>
          <Pressable accessibilityRole="button" accessibilityState={{ busy }} disabled={busy} onPress={props.onChoosePdf}
            style={styles.choose}>
            {busy ? <ActivityIndicator color={c.onPurple} /> : <Text style={styles.chooseText}>Choose file</Text>}
          </Pressable>
          <Text style={styles.destination}>
            {course ? `Will be saved to ${course.code} · ${course.name}` : 'Select a course above first.'}
          </Text>
          <Text style={styles.helper}>Max {MAX_UPLOAD_MB} MB · No page limit · Scanned pages and pictures are not read</Text>
        </View>
      </View>

        <View style={styles.privacy}>
          <ShieldIcon color={c.muted} />
          <Text style={styles.privacyText}>Your file stays private to your account. Its text is sent to the AI to make your study materials.</Text>
        </View>
    </View>
  );
}

function makeStyles(c: Colors) {
  return StyleSheet.create({
  panel: { gap: 16, padding: 20, backgroundColor: c.card, borderRadius: 24, borderWidth: 1, borderColor: c.blueLine, boxShadow: c.shadow },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
  headText: { flex: 1, gap: 2 },
  panelTitle: { color: c.ink, fontSize: 20, fontWeight: '800' },
  close: { width: 44, height: 44, borderRadius: 999, borderWidth: 1, borderColor: c.blueLine, alignItems: 'center', justifyContent: 'center' },
  closeText: { color: c.ink, fontSize: 15, fontWeight: '800' },
  group: { gap: 10 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepMark: { width: 22, height: 22, borderRadius: 999, backgroundColor: c.blue, alignItems: 'center', justifyContent: 'center' },
  stepNumber: { color: c.onPurple, fontSize: 12, fontWeight: '800' },
  label: { color: c.ink, fontSize: 14, fontWeight: '800' },
  value: { color: c.ink, fontSize: 13, fontWeight: '700' },
  meta: { color: c.muted, fontSize: 13, lineHeight: 19, flexShrink: 1 },
  courses: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  course: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, flexGrow: 1, flexBasis: 220, maxWidth: 340, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, borderWidth: 1.5, borderColor: c.blueLine, backgroundColor: c.card },
  courseOn: { borderColor: c.purple, backgroundColor: 'rgba(185, 154, 232, 0.22)', boxShadow: '0 0 0 3px rgba(185, 154, 232, 0.25)' },
  courseText: { flex: 1 },
  mark: { width: 22, height: 22, borderRadius: 999, borderWidth: 2, borderColor: c.blue, alignItems: 'center', justifyContent: 'center' },
  markOn: { borderColor: c.purple, backgroundColor: c.purple },
  tick: { color: c.onPurple, fontSize: 12, lineHeight: 14, fontWeight: '800' },
  courseCode: { color: c.ink, fontSize: 14, fontWeight: '800' },
  courseName: { color: c.muted, fontSize: 12 },
  professor: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  error: { color: c.danger },
  // A light lavender wash over the ivory panel.
  zone: { alignItems: 'center', gap: 8, paddingVertical: 20, paddingHorizontal: 16, borderRadius: 20, borderWidth: 2, borderStyle: 'dashed', borderColor: c.blue, backgroundColor: 'rgba(185, 154, 232, 0.1)' },
  zoneOver: { borderColor: c.purple, backgroundColor: 'rgba(185, 154, 232, 0.25)' },
  cloud: { width: 56, height: 56, borderRadius: 18, backgroundColor: c.purple, alignItems: 'center', justifyContent: 'center', boxShadow: '0 10px 22px rgba(185, 154, 232, 0.45)' },
  heading: { color: c.ink, fontSize: 17, fontWeight: '800', textAlign: 'center' },
  formats: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 },
  format: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, borderWidth: 1, borderColor: c.blue, backgroundColor: c.card },
  formatText: { color: c.ink, fontSize: 11, fontWeight: '700' },
  destination: { color: c.ink, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  privacy: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 8 },
  privacyText: { color: c.muted, fontSize: 12, lineHeight: 17, flexShrink: 1 },
  centered: { color: c.muted, fontSize: 13, textAlign: 'center' },
  helper: { color: c.muted, fontSize: 12, lineHeight: 17, textAlign: 'center' },
  choose: { minWidth: 180, minHeight: 44, marginTop: 4, paddingHorizontal: 22, borderRadius: 999, backgroundColor: c.purple, alignItems: 'center', justifyContent: 'center' },
  chooseText: { color: c.onPurple, fontWeight: '800', fontSize: 14 },
  });
}
