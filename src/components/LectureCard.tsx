import { FILE_TYPES, fileType, unitCount } from '../lib/file-types';
import { useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, useWindowDimensions, View, type ViewInstance } from 'react-native';
import { useTheme } from '../lib/ThemeProvider';
import { CalendarIcon, FileTextIcon, UserIcon } from './ActionIcons';
import type { Colors } from '../lib/theme';
import type { Course, Doc } from '../lib/types';

// One lecture of the library: its file, where it belongs, its state and its actions.
export default function LectureCard({ doc, course, stale, onOpen, onRetry, onDelete }: {
  doc: Doc;
  course: Course | undefined;
  stale: boolean;
  onOpen: () => void;
  onRetry: () => void;
  onDelete: () => void;
}) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  const width = useWindowDimensions().width;
  const small = width < 880; // the actions go under the details, before the title gets squeezed
  const narrow = width < 520; // a phone: the button takes the rest of its row
  const more = useRef<ViewInstance>(null);
  const [menu, setMenu] = useState<{ top: number; right: number } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const ready = doc.status === 'READY';
  const failed = doc.status === 'FAILED' || stale;
  const tone = failed ? c.chips[0] : ready ? c.chips[2] : c.chips[1];
  const status = failed ? 'Failed' : ready ? 'Ready' : doc.kind === 'AUDIO' ? 'Transcribing…' : 'Processing…';
  const type = doc.kind === 'AUDIO' ? null : fileType(doc.storage_path) ?? 'pdf';
  const slides = type === 'pptx' || type === 'ppt';
  const uploaded = new Date(doc.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  const fact = (Icon: typeof UserIcon, value: string) => (
    <View style={styles.fact}>
      <Icon color={c.muted} />
      <Text style={styles.factText}>{value}</Text>
    </View>
  );

  // The menu opens under the three dots, wherever the card has scrolled to.
  function openMenu() {
    more.current?.measureInWindow((x: number, y: number, w: number, h: number) => setMenu({ top: y + h + 4, right: Math.max(8, width - x - w) }));
  }

  return (
    // The page's hover rule finds the card by this attribute.
    <View style={[styles.card, small && styles.cardSmall]} {...({ dataSet: { lecturecard: 'true', card: 'true' } } as object)}>
      {/* Covers the card, so any click opens it. It sits beside the other buttons, not around
          them, and they are stacked above it. */}
      {ready && (
        <Pressable accessibilityRole="button" accessibilityLabel={`Open ${doc.title}`} style={styles.link} onPress={onOpen}
          {...({ dataSet: { cardlink: 'true' } } as object)} />
      )}
      <View style={[styles.main, small && styles.mainSmall]}>
        {/* A sheet of paper with the file type on a band. */}
        <View aria-hidden style={[styles.file, slides && styles.fileSlides]}>
          {/* The turned-down corner. */}
          <View style={[styles.fold, slides && styles.foldSlides]} />
          <View style={styles.fileLine} /><View style={styles.fileLine} /><View style={[styles.fileLine, styles.fileLineShort]} />
          <View style={[styles.fileBand, slides && styles.fileBandSlides]}><Text style={styles.fileType}>{type ? FILE_TYPES[type].label : 'REC'}</Text></View>
        </View>
        <View style={styles.text}>
          <Text numberOfLines={2} style={styles.title}>{doc.title}</Text>
          {course && (
            <View style={styles.course}>
              <View style={styles.code}><Text style={styles.codeText}>{course.code}</Text></View>
              <Text numberOfLines={1} style={styles.courseName}>{course.name}</Text>
            </View>
          )}
          <View style={styles.facts}>
            {course?.professor ? fact(UserIcon, course.professor) : null}
            {fact(CalendarIcon, uploaded)}
            {doc.page_count != null ? fact(FileTextIcon, unitCount(doc.storage_path, doc.page_count)) : null}
          </View>
          {failed && <Text style={styles.error}>Failed: {stale ? 'processing timed out.' : doc.fail_reason ?? 'unknown error.'}</Text>}
        </View>
      </View>

      <View style={[styles.actions, small && styles.actionsSmall, narrow && styles.actionsNarrow]}>
        <View style={[styles.status, { backgroundColor: tone.bg }]}>
          <View style={[styles.statusDot, { backgroundColor: tone.fg }]} />
          <Text style={[styles.statusText, { color: tone.fg }]}>{status}</Text>
        </View>
        {ready && (
          <Pressable accessibilityRole="button" style={[styles.open, narrow && styles.openNarrow]} onPress={onOpen}>
            <Text style={styles.openText}>Open summary and quiz →</Text>
          </Pressable>
        )}
        {failed && (
          <Pressable accessibilityRole="button" style={[styles.open, narrow && styles.openNarrow]} onPress={onRetry}>
            <Text style={styles.openText}>Retry ↻</Text>
          </Pressable>
        )}
      </View>

      <Pressable ref={more} accessibilityRole="button" accessibilityLabel={`More actions for ${doc.title}`}
        style={[styles.dots, small && styles.dotsSmall]} onPress={openMenu}>
        <Text style={styles.dotsText}>⋮</Text>
      </Pressable>

      <Modal visible={!!menu} transparent animationType="none" onRequestClose={() => setMenu(null)}>
        <Pressable accessibilityLabel="Close menu" style={styles.fill} onPress={() => setMenu(null)} />
        <View accessibilityRole="menu" style={[styles.menu, menu]}>
          {ready && (
            <Pressable accessibilityRole="menuitem" style={styles.item} onPress={() => { setMenu(null); onOpen(); }}>
              <Text style={styles.itemText}>Open lecture</Text>
            </Pressable>
          )}
          <Pressable accessibilityRole="menuitem" style={styles.item} onPress={() => { setMenu(null); setConfirming(true); }}>
            <Text style={styles.danger}>Delete</Text>
          </Pressable>
        </View>
      </Modal>

      <Modal visible={confirming} transparent animationType="fade" onRequestClose={() => setConfirming(false)}>
        <View style={styles.backdrop}>
          <View accessibilityRole="alert" style={styles.dialog}>
            <Text accessibilityRole="header" style={styles.dialogTitle}>Delete this lecture?</Text>
            <Text style={styles.meta}>“{doc.title}” and its summary, quiz and flashcards will be removed. This cannot be undone.</Text>
            <View style={styles.choices}>
              <Pressable accessibilityRole="button" style={styles.cancel} onPress={() => setConfirming(false)}>
                <Text style={styles.itemText}>Cancel</Text>
              </Pressable>
              <Pressable accessibilityRole="button" style={styles.confirm} onPress={() => { setConfirming(false); onDelete(); }}>
                <Text style={styles.danger}>Delete lecture</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function makeStyles(c: Colors) {
  return StyleSheet.create({
  // One row on a wide screen: file, details, state and actions. On a narrow one the state and the
  // button go below, and the dots stay in the top right corner.
  card: {
    flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 12,
    paddingVertical: 16, paddingLeft: 16, paddingRight: 10,
    backgroundColor: c.card, borderRadius: 20, borderWidth: 1, borderColor: c.blueLine, boxShadow: c.shadow,
  },
  cardSmall: { flexDirection: 'column', alignItems: 'stretch', gap: 12, paddingRight: 16 },
  link: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderRadius: 19, zIndex: 1 },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 16, minWidth: 0 },
  mainSmall: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', alignItems: 'flex-start', gap: 12, paddingRight: 28 },
  // A sheet of paper: turned corner, three lines of writing and the type on a coloured band.
  file: { width: 52, height: 64, borderRadius: 10, borderTopRightRadius: 16, backgroundColor: c.card, borderWidth: 1.5, borderColor: c.blue, justifyContent: 'flex-end', gap: 4, padding: 6, boxShadow: '0 4px 10px rgba(185, 205, 233, 0.55)' },
  fileSlides: { borderColor: c.purple, boxShadow: '0 4px 10px rgba(185, 154, 232, 0.35)' },
  fold: { position: 'absolute', top: -1.5, right: -1.5, width: 17, height: 17, backgroundColor: c.blue, borderBottomLeftRadius: 8, borderTopRightRadius: 12 },
  foldSlides: { backgroundColor: c.purple },
  fileLine: { width: 26, height: 2.5, borderRadius: 2, backgroundColor: c.blueWash },
  fileLineShort: { width: 17 },
  fileBand: { alignSelf: 'stretch', alignItems: 'center', marginTop: 3, paddingVertical: 3, borderRadius: 6, backgroundColor: c.blue },
  fileBandSlides: { backgroundColor: c.purple },
  fileType: { color: c.onPurple, fontSize: 10, fontWeight: '800', letterSpacing: 0.4 },
  text: { flex: 1, gap: 6, minWidth: 0 },
  title: { color: c.ink, fontSize: 16, lineHeight: 21, fontWeight: '800' },
  course: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  code: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 7, backgroundColor: 'rgba(185, 154, 232, 0.25)' },
  codeText: { color: c.ink, fontSize: 11, fontWeight: '800' },
  courseName: { color: c.ink, fontSize: 13, fontWeight: '600', flexShrink: 1 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 4 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  factText: { color: c.muted, fontSize: 12, lineHeight: 17 },
  meta: { color: c.muted, fontSize: 13, lineHeight: 19 },
  // Above the card's link, while clicks between its children still reach the link.
  actions: { zIndex: 2, pointerEvents: 'box-none', flexDirection: 'row', alignItems: 'center', gap: 14 },
  // Under the text, in line with it: the file icon's width and the gap beside it.
  actionsSmall: { flexWrap: 'wrap', paddingLeft: 68, gap: 10 },
  actionsNarrow: { paddingLeft: 0, justifyContent: 'space-between' },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusText: { fontSize: 12, fontWeight: '800' },
  error: { color: c.danger, fontSize: 13 },
  open: { zIndex: 2, minHeight: 44, paddingHorizontal: 18, borderRadius: 999, backgroundColor: c.purple, alignItems: 'center', justifyContent: 'center' },
  openNarrow: { flexGrow: 1 },
  openText: { color: c.onPurple, fontWeight: '800', fontSize: 13 },
  dots: { zIndex: 2, width: 44, height: 44, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  dotsSmall: { position: 'absolute', top: 10, right: 4 },
  dotsText: { color: c.ink, fontSize: 20, fontWeight: '800' },
  fill: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  menu: { position: 'absolute', minWidth: 170, paddingVertical: 4, backgroundColor: c.card, borderRadius: 14, borderWidth: 1, borderColor: c.blueLine, boxShadow: c.shadow },
  item: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16 },
  itemText: { color: c.ink, fontWeight: '700' },
  danger: { color: c.danger, fontWeight: '700' },
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20, backgroundColor: 'rgba(0, 0, 0, 0.4)' },
  dialog: { width: '100%', maxWidth: 400, gap: 12, padding: 20, backgroundColor: c.card, borderRadius: 20 },
  dialogTitle: { color: c.ink, fontSize: 18, fontWeight: '800' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 10 },
  cancel: { minHeight: 44, paddingHorizontal: 18, borderRadius: 999, borderWidth: 1, borderColor: c.blueLine, justifyContent: 'center' },
  confirm: { minHeight: 44, paddingHorizontal: 18, borderRadius: 999, borderWidth: 1, borderColor: c.danger, backgroundColor: c.warm, justifyContent: 'center' },
  });
}
