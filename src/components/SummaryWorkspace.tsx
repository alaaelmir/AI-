import { type MutableRefObject, type RefObject, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, type NativeScrollEvent, type NativeSyntheticEvent, Platform, Pressable, type ScrollViewInstance,
  StyleSheet, Text, useWindowDimensions, View, type ViewStyle,
} from 'react-native';
import { downloadTextFile, printSummary, summaryExport, type SummaryKind } from '../lib/export-summary';
import { findConcept, isDefinition, type Section, type SectionId, segments, summarySections } from '../lib/summary-text';
import { BUSY_MESSAGE } from '../lib/provider';
import { supabase } from '../lib/supabase';
import { CARD_PAD } from '../lib/layout';
import type { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import { Doc } from '../lib/types';
import Translated, { Language, LANGUAGE_OPTIONS } from './Translated';

export type ScrollHandler = (e: NativeSyntheticEvent<NativeScrollEvent>) => void;

type Props = {
  doc: Doc;
  concepts: string[];
  active: boolean; // the Summary tab is the one showing
  scroll: RefObject<ScrollViewInstance | null>;
  viewport: RefObject<unknown>; // the box the page scrolls in
  onScrollRef: MutableRefObject<ScrollHandler | null>;
  choosingFormat: boolean;
  setChoosingFormat: (open: boolean) => void;
  onAsk: (question: string) => void;
};

// Headings in the language of the summary on screen; the buttons stay in the app's English.
const WORDS: Record<Language, Record<SectionId | 'contents' | 'definition', string>> = {
  original: { overview: 'Overview', points: 'Key points', takeaway: 'Key takeaway', contents: 'Contents', definition: 'Definition' },
  fr: { overview: 'Aperçu', points: 'Points clés', takeaway: 'À retenir', contents: 'Sommaire', definition: 'Définition' },
  ar: { overview: 'نظرة عامة', points: 'النقاط الرئيسية', takeaway: 'الخلاصة', contents: 'المحتويات', definition: 'تعريف' },
};

type Notes = { examples: { title: string; text: string }[]; definitions: { term: string; meaning: string }[] };
// The sections made by study-notes; they are written in the lecture's language only.
const NOTE_TITLES = { examples: 'Examples & Applications', definitions: 'Important Definitions' } as const;
type NoteId = keyof typeof NOTE_TITLES;
type AnyId = SectionId | NoteId;
const NOTE_FAILURES: Record<string, string> = {
  ProviderBusy: BUSY_MESSAGE,
  RateLimited: 'You reached the daily limit for lecture processing. Try again tomorrow.',
  NotReady: 'This lecture is still being prepared. Try again in a minute.',
};

type Measurable = { measureInWindow: (done: (x: number, y: number) => void) => void };
const topOf = (node: unknown) => new Promise<number>((done) => {
  if (!node) return done(0);
  (node as Measurable).measureInWindow((_x, y) => done(y));
});

export default function SummaryWorkspace(props: Props) {
  const { doc, concepts, active, scroll, viewport, onScrollRef, choosingFormat, setChoosingFormat } = props;
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  const wide = useWindowDimensions().width >= 1100;
  const [language, setLanguage] = useState<Language>('original'); // never translated until chosen
  const [collapsed, setCollapsed] = useState<AnyId[]>([]);
  const [current, setCurrent] = useState<AnyId>('overview');
  const [progress, setProgress] = useState(0);
  const [concept, setConcept] = useState<string | null>(null);
  const [marked, setMarked] = useState<string | null>(null); // the sentence a concept led to
  const [message, setMessage] = useState<string | null>(null);
  // What is on screen, in the chosen language, for save, print and the contents list.
  const [shown, setShown] = useState({ text: doc.summary ?? '', language: 'original' as Language });
  const nodes = useRef<Record<string, unknown>>({});
  const offset = useRef(0);
  // While a click is still scrolling, the clicked section stays highlighted: the last ones may
  // be too short to reach the top.
  const heldUntil = useRef(0);
  const [notes, setNotes] = useState<Notes | null>(null); // null until they are made
  const [making, setMaking] = useState(false);
  const [notesError, setNotesError] = useState<string | null>(null);

  useEffect(() => {
    void supabase.from('study_notes').select('examples, definitions').eq('document_id', doc.id).maybeSingle()
      .then(({ data }) => { if (data) setNotes(data as Notes); });
  }, [doc.id]);

  async function makeNotes() {
    setMaking(true);
    setNotesError(null);
    const { data, error } = await supabase.functions.invoke('study-notes', { body: { document_id: doc.id } });
    if (error) {
      const code = await error.context?.json?.().then((b: { error?: string }) => b.error, () => undefined);
      setNotesError(NOTE_FAILURES[code ?? ''] ?? 'Could not make them. Try again.');
    } else setNotes(data as Notes);
    setMaking(false);
  }

  const sections = summarySections(shown.text);
  const words = WORDS[shown.language];
  const original = shown.language === 'original';
  // Only lists with something in them become sections.
  const noteIds = original && notes ? (['examples', 'definitions'] as const).filter((id) => notes[id].length > 0) : [];
  const contents: { id: AnyId; title: string }[] = [
    ...sections.map((s) => ({ id: s.id, title: words[s.id] })),
    ...noteIds.map((id) => ({ id, title: NOTE_TITLES[id] })),
  ];

  onScrollRef.current = (e) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    offset.current = contentOffset.y;
    if (!active) return;
    const room = contentSize.height - layoutMeasurement.height;
    setProgress(room > 0 ? Math.min(1, Math.max(0, contentOffset.y / room)) : 0);
    void Promise.all([topOf(viewport.current), ...contents.map((s) => topOf(nodes.current[s.id]))]).then(([top, ...tops]) => {
      let at = contents[0]?.id;
      tops.forEach((y, i) => { if (y - top < 140) at = contents[i].id; });
      // At the very end the last section is the one being read, even if it cannot reach the top.
      if (room > 0 && contentOffset.y >= room - 40) at = contents[contents.length - 1]?.id;
      if (at && Date.now() >= heldUntil.current) setCurrent(at);
    });
  };

  // Waits for a collapsed section to open before measuring.
  function scrollTo(key: string) {
    heldUntil.current = Date.now() + 1000;
    setTimeout(() => {
      void Promise.all([topOf(viewport.current), topOf(nodes.current[key])]).then(([top, y]) => {
        scroll.current?.scrollTo({ y: Math.max(0, offset.current + y - top - 12), animated: true });
      });
    }, 60);
  }

  function goTo(id: AnyId) {
    setCollapsed((ids) => ids.filter((x) => x !== id));
    setCurrent(id);
    scrollTo(id);
  }

  function choose(name: string) {
    setConcept(name);
    const found = findConcept(sections, name);
    if (!found) {
      setMarked(null);
      setMessage(`The summary does not mention “${name}”. Study Buddy can look in the lecture.`);
      return;
    }
    setMessage(null);
    const key = `${found.section}-${found.index}`;
    setMarked(key);
    setCollapsed((ids) => ids.filter((x) => x !== found.section));
    setCurrent(found.section);
    scrollTo(key);
  }

  function save(kind: SummaryKind) {
    if (!shown.text.trim()) return setMessage('This lecture has no summary to export.');
    const file = summaryExport(doc.title, shown.text, kind);
    setChoosingFormat(false);
    if (!downloadTextFile(file.name, file.body, file.mime)) setMessage('Open the app in a browser to download the summary.');
  }

  function print() {
    if (!printSummary(doc.title, shown.text, shown.language === 'ar')) setMessage('Open the app in a browser to export a PDF.');
  }

  const pill = (label: string, onPress: () => void, name?: string) => (
    <Pressable accessibilityRole="button" accessibilityLabel={name} style={styles.pill} onPress={onPress}>
      <Text style={styles.strong}>{label}</Text>
    </Pressable>
  );

  const side = (
    <View style={[styles.side, wide && styles.sideWide, wide && Platform.OS === 'web' && (styles.sticky as ViewStyle)]}>
      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.sideTitle}>{words.contents}</Text>
        <View style={wide ? styles.list : styles.wrap}>
          {contents.map((s, i) => (
            <Pressable key={s.id} accessibilityRole="button" aria-current={current === s.id ? 'true' : undefined}
              accessibilityLabel={`Go to section ${i + 1}, ${s.title}`} style={[styles.entry, current === s.id && styles.on]}
              onPress={() => goTo(s.id)}>
              <Text style={current === s.id ? styles.onText : styles.strong}>{i + 1}. {s.title}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      {concepts.length > 0 && (
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.sideTitle}>Key concepts</Text>
          {original ? (
            <>
              <View style={styles.wrap}>
                {concepts.map((name) => (
                  <Pressable key={name} accessibilityRole="button" accessibilityState={{ selected: concept === name }}
                    style={[styles.tag, concept === name && styles.on]} onPress={() => choose(name)}>
                    <Text style={concept === name ? styles.onText : styles.tagText}>{name}</Text>
                  </Pressable>
                ))}
              </View>
              {concept && pill('✦ Ask Study Buddy', () => props.onAsk(`Explain "${concept}" from this lecture.`), `Ask Study Buddy about ${concept}`)}
            </>
          ) : (
            // They come from the quiz, which is not translated: showing them would mix languages.
            <Text style={styles.meta}>Key concepts, examples and definitions are shown with the original summary.</Text>
          )}
        </View>
      )}
    </View>
  );

  const header = (id: AnyId, number: number, title: string, open: boolean) => (
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} aria-expanded={open} style={styles.sectionHead}
      onPress={() => setCollapsed((ids) => (open ? [...ids, id] : ids.filter((x) => x !== id)))}>
      <View style={styles.number}><Text style={styles.onText}>{number}</Text></View>
      <Text accessibilityRole="header" style={styles.heading}>{title}</Text>
      <Text style={styles.strong}>{open ? '▾' : '▸'}</Text>
    </Pressable>
  );

  const section = (s: Section, number: number, rtl: boolean) => {
    const open = !collapsed.includes(s.id);
    return (
      <View key={s.id} ref={(node) => { nodes.current[s.id] = node; }} style={[styles.section, s.id !== 'points' && styles.boxed]}>
        {header(s.id, number, words[s.id], open)}
        {open && s.sentences.map((sentence, i) => {
          const key = `${s.id}-${i}`;
          const definition = isDefinition(sentence);
          return (
            <View key={key} ref={(node) => { nodes.current[key] = node; }}
              style={[styles.sentence, definition && styles.definition, marked === key && styles.marked]}>
              {definition && <Text style={[styles.definitionLabel, rtl && styles.rtl]}>{words.definition}</Text>}
              <View style={[styles.row, rtl && styles.rowRtl]}>
                {s.id === 'points' && <View style={styles.dot} />}
                <Text style={[styles.text, rtl && styles.rtl]}>
                  {segments(sentence, original ? concepts : []).map((part, j) => (
                    <Text key={j} style={part.kind === 'concept' ? styles.term : part.kind === 'code' ? styles.code : undefined}>{part.text}</Text>
                  ))}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
    );
  };

  const allClosed = contents.every((s) => collapsed.includes(s.id));

  return (
    <View style={styles.box}>
      {progress > 0 && (
        <View accessibilityRole="progressbar" accessibilityLabel="Reading progress" aria-valuemin={0} aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)} style={[styles.track, Platform.OS === 'web' && (styles.sticky as ViewStyle)]}>
          <View style={[styles.fill, { width: `${progress * 100}%` }]} />
        </View>
      )}
      {message && <Text accessibilityRole="alert" style={styles.message}>{message}</Text>}

      <View style={[styles.layout, wide && styles.split]}>
        {!wide && side}
        <View style={[styles.card, styles.main]}>
          <View style={styles.toolbar}>
            <View accessibilityRole="radiogroup" accessibilityLabel="Summary language" style={styles.wrap}>
              {LANGUAGE_OPTIONS.map((o) => (
                <Pressable key={o.id} accessibilityRole="radio" accessibilityState={{ checked: language === o.id }} aria-checked={language === o.id}
                  style={[styles.pill, language === o.id && styles.on]} onPress={() => { setLanguage(o.id); setConcept(null); setMessage(null); }}>
                  <Text style={language === o.id ? styles.onText : styles.strong}>{language === o.id ? '● ' : ''}{o.label}</Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" style={styles.link} onPress={() => setCollapsed(allClosed ? [] : contents.map((s) => s.id))}>
                <Text style={styles.strong}>{allClosed ? 'Expand all' : 'Collapse all'}</Text>
              </Pressable>
              {pill('Export PDF', print)}
            </View>
          </View>
          {/* Opened by the save icon in the lecture header. */}
          {choosingFormat && (
            <View style={styles.actions}>
              <Text style={styles.meta}>Save as</Text>
              {pill('.md', () => save('md'))}
              {pill('.txt', () => save('txt'))}
              {pill('Cancel', () => setChoosingFormat(false))}
            </View>
          )}
          <Translated documentId={doc.id} language={language} original={doc.summary}
            onShown={(text, of) => { setShown({ text, language: of }); setMarked(null); }}
            render={(text, rtl) => <View style={styles.sections}>{summarySections(text).map((s, i) => section(s, i + 1, rtl))}</View>} />

          {noteIds.length > 0 && (
            <View style={styles.sections}>
              {noteIds.map((id, i) => {
                const open = !collapsed.includes(id);
                const items = id === 'examples'
                  ? notes!.examples.map((e) => [e.title, e.text]) : notes!.definitions.map((d) => [d.term, d.meaning]);
                return (
                  <View key={id} ref={(node) => { nodes.current[id] = node; }} style={styles.section}>
                    {header(id, sections.length + i + 1, NOTE_TITLES[id], open)}
                    {open && items.map(([name, body]) => (
                      <View key={name} style={[styles.note, id === 'definitions' && styles.definition]}>
                        <Text style={styles.noteName}>{name}</Text>
                        <Text style={styles.noteText}>{body}</Text>
                      </View>
                    ))}
                  </View>
                );
              })}
            </View>
          )}
          {original && !notes && (
            <View style={styles.make}>
              <Pressable accessibilityRole="button" accessibilityState={{ busy: making }} disabled={making} style={styles.pill} onPress={makeNotes}>
                {making ? <ActivityIndicator color={c.ink} /> : <Text style={styles.strong}>✦ Find examples and definitions</Text>}
              </Pressable>
              <Text style={styles.meta}>The AI reads the lecture once. It counts as one of your daily lecture runs.</Text>
              {notesError && <Text accessibilityRole="alert" style={styles.message}>{notesError}</Text>}
            </View>
          )}
          {original && notes && noteIds.length === 0 && (
            <Text style={styles.meta}>This lecture gives no examples or definitions.</Text>
          )}
        </View>
        {wide && side}
      </View>
    </View>
  );
}

function makeStyles(c: Colors) {
  return StyleSheet.create({
  box: { gap: 10 },
  sticky: { position: 'sticky', top: 0, zIndex: 1 } as unknown as ViewStyle,
  track: { height: 5, borderRadius: 999, backgroundColor: c.line, overflow: 'hidden' },
  fill: { height: 5, backgroundColor: c.purple },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  pill: { minHeight: 44, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 999, borderWidth: 1, borderColor: c.purple, backgroundColor: c.cream },
  layout: { gap: 12 },
  split: { flexDirection: 'row', alignItems: 'flex-start' },
  main: { flex: 1, gap: 14 },
  side: { gap: 12 },
  sideWide: { width: 280, alignSelf: 'flex-start' },
  card: { backgroundColor: c.card, borderRadius: 18, borderWidth: 1, borderColor: c.line, padding: CARD_PAD, gap: 10, boxShadow: c.shadow },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  sideTitle: { color: c.ink, fontWeight: '800', fontSize: 16 },
  list: { gap: 4 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  entry: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 12 },
  on: { backgroundColor: c.purple, borderColor: c.purple },
  onText: { color: c.onPurple, fontWeight: '700' },
  tag: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: c.purple, backgroundColor: c.cream },
  tagText: { color: c.ink, fontWeight: '700', fontSize: 13 },
  link: { minHeight: 44, justifyContent: 'center' },
  strong: { color: c.ink, fontWeight: '700' },
  meta: { color: c.muted },
  message: { color: c.ink },
  // A comfortable line length, however wide the card is.
  sections: { gap: 14, width: '100%', maxWidth: 760 },
  section: { gap: 10 },
  boxed: { borderRadius: 16, padding: 14, backgroundColor: c.cream, borderWidth: 1, borderColor: c.purple },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  number: { width: 28, height: 28, borderRadius: 999, backgroundColor: c.purple, alignItems: 'center', justifyContent: 'center' },
  heading: { flex: 1, color: c.ink, fontWeight: '800', fontSize: 18 },
  sentence: { borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2, gap: 2 },
  definition: { borderLeftWidth: 4, borderLeftColor: c.purple, borderRadius: 4, paddingLeft: 10 },
  definitionLabel: { color: c.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' },
  marked: { backgroundColor: 'rgba(185, 154, 232, 0.35)' },
  row: { flexDirection: 'row', gap: 10 },
  rowRtl: { flexDirection: 'row-reverse' },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: c.purple, marginTop: 11 },
  text: { flex: 1, color: c.ink, fontSize: 16, lineHeight: 28 },
  term: { fontWeight: '800' },
  note: { gap: 2, paddingHorizontal: 6, paddingVertical: 4 },
  noteName: { color: c.ink, fontWeight: '800', fontSize: 15 },
  noteText: { color: c.ink, fontSize: 16, lineHeight: 26 },
  make: { gap: 6, alignItems: 'flex-start' },
  code: { fontFamily: Platform.OS === 'web' ? 'monospace' : 'Courier', backgroundColor: c.wash },
  rtl: { writingDirection: 'rtl', textAlign: 'right' },
  });
}
