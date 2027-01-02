import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, useWindowDimensions, View, type ViewInstance, Platform } from 'react-native';
import { SaveIcon, ShareIcon } from '../components/ActionIcons';
import Flashcards from '../components/Flashcards';
import Quiz from '../components/Quiz';
import ShareMaterial from '../components/ShareMaterial';
import StudyBuddy from '../components/StudyBuddy';
import { FILE_TYPES, fileType, unitCount } from '../lib/file-types';
import SummaryWorkspace, { type ScrollHandler } from '../components/SummaryWorkspace';
import { useTheme } from '../lib/ThemeProvider';
import type { Colors } from '../lib/theme';
import { PAGE_MAX } from '../lib/layout';
import { offlineCache } from '../lib/offline';
import { supabase } from '../lib/supabase';
import { Doc } from '../lib/types';
import { useHoverCards } from '../lib/hover-card';

const TABS = [['summary', 'Summary'], ['ask', 'Ask'], ['cards', 'Flashcards'], ['quiz', 'Quiz'], ['share', 'Share']] as const;
type TabId = (typeof TABS)[number][0];

// Summary and quiz for one READY document (FR-3.9).
export default function DocumentScreen({ doc, onBack, backLabel = 'Back to Lectures' }: {
  doc: Doc;
  onBack: () => void;
  backLabel?: string; // where onBack leads, when it is not the lecture list
}) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  const quiz = doc.quiz ?? [];
  const narrow = useWindowDimensions().width < 500;
  const [error, setError] = useState<string | null>(null);
  const [choosingFormat, setChoosingFormat] = useState(false);
  const [draft, setDraft] = useState<{ text: string; n: number } | null>(null);
  const viewport = useRef<ViewInstance>(null);
  const onSummaryScroll = useRef<ScrollHandler | null>(null);
  const [tab, setTab] = useState<TabId>('summary');
  const [room, setRoom] = useState(0); // height of the scrolling area, for the chat window
  const scroll = useRef<ScrollViewInstance>(null);
  const topics = [...new Set(quiz.map((q) => q.topic?.trim()).filter((t): t is string => !!t))];
  const [courseCode, setCourseCode] = useState('');
  useEffect(() => {
    void supabase.from('courses').select('code').eq('id', doc.course_id).maybeSingle()
      .then(({ data }) => setCourseCode(data?.code ?? ''));
  }, [doc.course_id]);

  function open(next: TabId) {
    setTab(next);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }

  // Opening a lecture keeps a copy for reading offline (#121). Failing to is not an error.
  useEffect(() => {
    offlineCache.save({ id: doc.id, title: doc.title, page_count: doc.page_count, summary: doc.summary ?? '' })
      .catch(() => {});
  }, [doc.id, doc.title, doc.page_count, doc.summary]);

  // Lectures processed before page text was stored get it filled in quietly (ADR 0009).
  // Nothing on this screen depends on it, so a failure is retried on the next visit.
  useEffect(() => {
    void (async () => {
      const { count, error } = await supabase
        .from('document_pages')
        .select('page_number', { count: 'exact', head: true })
        .eq('document_id', doc.id);
      if (!error && count === 0) {
        await supabase.functions.invoke('process-document', { body: { document_id: doc.id } });
      }
    })();
  }, [doc.id]);

  useHoverCards(c.blue);

  // A pastel blue glow on hover and keyboard focus, inside the lecture page only. A filter leaves
  // each element's own shadow and outline alone.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const style = document.createElement('style');
    const glow = `{filter:drop-shadow(0 0 5px ${c.blue});}`;
    style.textContent = `#lecture :focus-visible:not([data-ringless])${glow}`
      + `@media (hover:hover){#lecture [role="button"]:hover,#lecture [role="tab"]:hover${glow}}`
      + `#lecture textarea{border-color:${c.blue};}`;
    document.head.appendChild(style);
    return () => { style.remove(); };
  }, [c.blue]);

  return (
    <View nativeID="lecture" style={styles.screen}>
      <View style={styles.gutter}>
      <View style={styles.column}>
        <Pressable accessibilityRole="button" style={(s) => [styles.back, isHovered(s) && styles.hover]} onPress={onBack}>
          <View style={styles.backIcon}><Text style={styles.backArrow}>←</Text></View>
          <Text style={styles.link}>{backLabel}</Text>
        </Pressable>
        <View style={styles.head}>
          <View style={styles.fileIcon}><Text style={styles.fileIconText}>{doc.kind === 'AUDIO' ? 'REC' : FILE_TYPES[fileType(doc.storage_path) ?? 'pdf'].label}</Text></View>
          <View style={styles.headText}>
            <Text accessibilityRole="header" numberOfLines={2} style={[styles.title, narrow && styles.titleNarrow]}>{doc.title}</Text>
            <Text style={styles.meta}>
              {[doc.page_count != null ? unitCount(doc.storage_path, doc.page_count) : '', courseCode,
                new Date(doc.created_at).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })]
                .filter(Boolean).join(' • ')}
            </Text>
          </View>
          {/* Kept together, so on a phone they never split onto two lines. */}
          <View style={styles.headActions}>
            <Pressable accessibilityRole="button" accessibilityLabel="Share this lecture" style={(s) => [styles.iconButton, isHovered(s) && styles.hover]} onPress={() => open('share')}>
              <ShareIcon color={c.ink} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Download summary" style={(s) => [styles.iconButton, isHovered(s) && styles.hover]}
              onPress={() => { open('summary'); setChoosingFormat(true); }}>
              <SaveIcon color={c.ink} />
            </Pressable>
          </View>
        </View>
        {doc.sampled && (
          <Text style={styles.meta}>Long {doc.kind === 'AUDIO' ? 'recording' : 'lecture'}: the summary and quiz use parts taken from across it, not every word.{doc.kind === 'AUDIO' ? '' : ' Study Buddy searches all of it.'}</Text>
        )}
        <View accessibilityRole="tablist" style={[styles.tabs, narrow && styles.tabsNarrow]}>
          {TABS.map(([id, label]) => (
            <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: tab === id }} aria-selected={tab === id}
              style={(s) => [styles.tab, narrow && styles.tabNarrow, isHovered(s) && styles.hover, tab === id && styles.tabOn]} onPress={() => open(id)}>
              <Text style={[styles.tabText, narrow && styles.tabTextNarrow, tab === id && styles.tabTextOn]}>{label}</Text>
            </Pressable>
          ))}
        </View>
        {error && <Text style={styles.error}>{error}</Text>}
      </View>
      </View>

      {/* Every panel stays mounted, so answers, the chat and a card session survive switching tabs. */}
      <View ref={viewport} style={styles.screen}>
      <ScrollView ref={scroll} style={styles.scroller} contentContainerStyle={[styles.column, styles.pad]}
        onLayout={(e) => setRoom(e.nativeEvent.layout.height)}
        scrollEventThrottle={50} onScroll={(e) => onSummaryScroll.current?.(e)}>
        <View style={[styles.panel, tab !== 'summary' && styles.hidden]}>
          <SummaryWorkspace doc={doc} concepts={topics} active={tab === 'summary'} scroll={scroll} viewport={viewport}
            onScrollRef={onSummaryScroll} room={room} choosingFormat={choosingFormat} setChoosingFormat={setChoosingFormat}
            onAsk={(text) => { setDraft({ text, n: Date.now() }); open('ask'); }} />
        </View>

        <View style={[styles.panel, tab !== 'ask' && styles.hidden]}>
          <StudyBuddy documentId={doc.id} unit={FILE_TYPES[fileType(doc.storage_path) ?? 'pdf'].unit} height={Math.max(360, room - 36)} draft={draft} />
        </View>

        <View style={[styles.panel, tab !== 'cards' && styles.hidden]}>
          <Flashcards documentId={doc.id} />
        </View>

        <View style={[styles.panel, tab !== 'quiz' && styles.hidden]}>
          <Quiz documentId={doc.id} title={doc.title} quiz={quiz}
            onTop={() => scroll.current?.scrollTo({ y: 0, animated: false })} onBack={() => open('summary')} />
        </View>

        <View style={[styles.panel, tab !== 'share' && styles.hidden]}>
          <ShareMaterial documentId={doc.id} />
        </View>
      </ScrollView>
      </View>
    </View>
  );
}

// "hovered" exists on web only.
const isHovered = (state: { pressed: boolean }) => !!(state as { hovered?: boolean }).hovered;

// Keeps room for the scrollbar above and inside the scroll area, so both have the same edges.
const SCROLLBAR = { scrollbarGutter: 'stable' } as object;

function makeStyles(c: Colors) {
  return StyleSheet.create({
  screen: { flex: 1 },
  // The bottom padding leaves room for the focus outline of the tabs.
  gutter: { overflow: 'hidden', paddingBottom: 4, ...SCROLLBAR },
  scroller: { ...SCROLLBAR },
  // Centred on wide screens. The padding keeps focus rings whole.
  column: { width: '100%', maxWidth: PAGE_MAX, alignSelf: 'center', paddingHorizontal: 4 },
  pad: { paddingTop: 8, paddingBottom: 24 },
  panel: { gap: 12 },
  hidden: { display: 'none' },
  back: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 8, minHeight: 44, paddingLeft: 8, paddingRight: 14, borderRadius: 999, borderWidth: 1, borderColor: c.blueLine, marginTop: 4, marginBottom: 10 },
  backIcon: { width: 28, height: 28, borderRadius: 999, backgroundColor: c.purple, alignItems: 'center', justifyContent: 'center' },
  backArrow: { color: c.onPurple, fontWeight: '800', fontSize: 15, lineHeight: 18 },
  // A light blue wash under the pointer.
  hover: { backgroundColor: c.blueWash, borderColor: c.blue },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  tab: { minHeight: 44, minWidth: 108, paddingHorizontal: 18, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: c.cream, borderWidth: 1, borderColor: c.purple, ...({ transitionDuration: '150ms' } as object) },
  // Five tabs share one row on a phone.
  tabNarrow: { flexGrow: 1, minWidth: 44, paddingHorizontal: 4 },
  tabsNarrow: { gap: 4 },
  tabOn: { backgroundColor: c.purple },
  tabText: { color: c.ink, fontWeight: '700' },
  tabTextNarrow: { fontSize: 12.5 },
  tabTextOn: { color: c.onPurple },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headText: { flex: 1, minWidth: 0 },
  headActions: { flexDirection: 'row', gap: 8 },
  fileIcon: { width: 44, height: 48, borderRadius: 12, backgroundColor: c.purple, alignItems: 'center', justifyContent: 'center' },
  fileIconText: { color: c.onPurple, fontWeight: '800', fontSize: 12 },
  iconButton: { width: 44, height: 44, borderRadius: 14, backgroundColor: c.cream, borderWidth: 1, borderColor: c.purple, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 24, fontWeight: '800', color: c.ink },
  titleNarrow: { fontSize: 18 },
  meta: { color: c.muted },
  link: { color: c.ink, fontWeight: '700' },
  error: { color: c.danger },
  });
}
