import { type MutableRefObject, type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, type NativeScrollEvent, type NativeSyntheticEvent, Platform, Pressable, type ScrollViewInstance,
  ScrollView, StyleSheet, Text, useWindowDimensions, View, type ViewStyle,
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
import { hoverCard } from '../lib/hover-card';

export type ScrollHandler = (e: NativeSyntheticEvent<NativeScrollEvent>) => void;

type Props = {
  doc: Doc;
  concepts: string[];
  active: boolean; // the Summary tab is the one showing
  scroll: RefObject<ScrollViewInstance | null>;
  viewport: RefObject<unknown>; // the box the page scrolls in
  onScrollRef: MutableRefObject<ScrollHandler | null>;
  room: number; // height of the scrolling area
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
  const { doc, concepts, active, scroll, viewport, onScrollRef, room, choosingFormat, setChoosingFormat } = props;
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
  // Sections fading out, just before they close.
  const [closing, setClosing] = useState<AnyId[]>([]);
  const [barHeight, setBarHeight] = useState(0); // the contents bar that stays on top of a narrow screen
  const covered = wide ? 0 : barHeight;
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

  // Web rules for the summary alone: hovers, and the short fades of a section opening or closing.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const here = '#lecture [data-summary]';
    const style = document.createElement('style');
    // The page's glow on hovered buttons is too much for text that is being read.
    style.textContent = `
      ${here} :focus:not(:focus-visible){outline:none;}
      ${here} :focus-visible{outline-color:${c.accent};}
      ${here} [role="button"]:hover,${here} [role="radio"]:hover{filter:none;}
      ${here} [data-entry],${here} [data-tag],${here} [data-segment],${here} [data-tool]{transition:background-color 200ms,border-color 200ms,box-shadow 200ms,translate 200ms;}
      @media (hover:hover){
        ${here} [data-entry="off"]:hover,${here} [data-segment="off"]:hover{background-color:${c.blueWash};}
        ${here} [data-tool]:hover{background-color:${c.blueWash};border-color:${c.blue};}
        ${here} [data-tag="off"]:hover{background-color:${c.blueWash};border-color:${c.blue};translate:0 -1px;}
        ${here} [data-head]:hover [data-number]{box-shadow:0 0 0 3px ${c.blueWash};}}
      ${here} [data-body]{animation:summary-open 220ms ease-out;transition:opacity 150ms,translate 150ms;}
      ${here} [data-body="closing"]{opacity:0;translate:0 -4px;}
      ${here} [data-chevron]{transition:transform 200ms;}
      @keyframes summary-open{from{opacity:0;translate:0 -6px;}}
      @media (prefers-reduced-motion:reduce){${here} *{animation:none !important;transition:none !important;}}`;
    document.head.appendChild(style);
    return () => { style.remove(); };
  }, [c.accent, c.blue, c.blueWash]);

  function collapse(ids: AnyId[]) {
    if (Platform.OS !== 'web') return setCollapsed((now) => [...now, ...ids]);
    setClosing(ids);
    setTimeout(() => { setCollapsed((now) => [...now, ...ids]); setClosing([]); }, 150);
  }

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
      tops.forEach((y, i) => { if (y - top < 140 + covered) at = contents[i].id; });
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
        scroll.current?.scrollTo({ y: Math.max(0, offset.current + y - top - 12 - covered), animated: true });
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
    <Pressable accessibilityRole="button" accessibilityLabel={name} style={styles.pill} onPress={onPress}
      {...({ dataSet: { tool: 'true' } } as object)}>
      <Text style={styles.toolText}>{label}</Text>
    </Pressable>
  );

  const data = (values: Record<string, string>) => ({ dataSet: values } as object);
  // On a narrow screen the contents are one line that scrolls sideways.
  const row = (children: ReactNode) => (wide ? <View style={styles.list}>{children}</View>
    : <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.line}>{children}</ScrollView>);

  const contentsCard = (
    <View style={[styles.card, !wide && styles.bar, !wide && Platform.OS === 'web' && (styles.sticky as ViewStyle), !wide && styles.below]}
      onLayout={(e) => setBarHeight(e.nativeEvent.layout.height)}>
      <Text accessibilityRole="header" style={styles.sideTitle}>{words.contents}</Text>
      {row(contents.map((s, i) => {
        const on = current === s.id;
        return (
          <Pressable key={s.id} accessibilityRole="button" aria-current={on ? 'true' : undefined}
            accessibilityLabel={`Go to section ${i + 1}, ${s.title}`} style={[styles.entry, on && styles.entryOn]}
            onPress={() => goTo(s.id)} {...data({ entry: on ? 'on' : 'off' })}>
            <View aria-hidden style={[styles.indicator, on && styles.indicatorOn]} />
            <Text style={[styles.entryNumber, on && styles.entryNumberOn]}>{i + 1}.</Text>
            <Text style={[styles.entryText, on && styles.entryTextOn]}>{s.title}</Text>
          </Pressable>
        );
      }))}
    </View>
  );

  const conceptsCard = concepts.length > 0 && (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.sideTitle}>Key concepts</Text>
      {original ? (
        <>
          <View style={styles.wrap}>
            {concepts.map((name) => (
              <Pressable key={name} accessibilityRole="button" accessibilityState={{ selected: concept === name }}
                style={[styles.tag, concept === name && styles.on]} onPress={() => choose(name)}
                {...data({ tag: concept === name ? 'on' : 'off' })}>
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
  );

  // Beside the summary it stays in view, and scrolls by itself if it is taller than the window.
  const side = (
    <View style={[styles.side, Platform.OS === 'web' && (styles.sticky as ViewStyle), styles.below, room > 0 && { maxHeight: room - 24 },
      Platform.OS === 'web' && ({ overflowY: 'auto' } as unknown as ViewStyle)]}>
      {contentsCard}
      {conceptsCard}
    </View>
  );

  const header = (id: AnyId, number: number, title: string, open: boolean) => (
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} aria-expanded={open} style={styles.sectionHead}
      onPress={() => (open ? collapse([id]) : setCollapsed((ids) => ids.filter((x) => x !== id)))} {...data({ head: 'true' })}>
      <View style={styles.number} {...data({ number: 'true' })}><Text style={styles.numberText}>{number}</Text></View>
      <Text accessibilityRole="header" style={styles.heading}>{title}</Text>
      <View style={[styles.chevron, open && !closing.includes(id) && styles.chevronOpen]} {...data({ chevron: 'true' })}>
        <Text style={styles.chevronText}>›</Text>
      </View>
    </Pressable>
  );

  const body = (id: AnyId) => data({ body: closing.includes(id) ? 'closing' : 'open' });

  const section = (s: Section, number: number, rtl: boolean) => {
    const open = !collapsed.includes(s.id);
    return (
      <View key={s.id} ref={(node) => { nodes.current[s.id] = node; }} style={[styles.section, number > 1 && styles.divided]}>
        {header(s.id, number, words[s.id], open)}
        {open && (
          // The opening and closing words of the summary sit on a light tint.
          <View style={[styles.body, s.id !== 'points' && styles.boxed]} {...body(s.id)}>
            {s.sentences.map((sentence, i) => {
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
        )}
      </View>
    );
  };

  const allClosed = contents.every((s) => collapsed.includes(s.id));

  return (
    <View style={styles.box} {...data({ summary: 'true' })}>
      {progress > 0 && (
        <View accessibilityRole="progressbar" accessibilityLabel="Reading progress" aria-valuemin={0} aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)} style={[styles.track, Platform.OS === 'web' && (styles.sticky as ViewStyle)]}>
          <View style={[styles.fill, { width: `${progress * 100}%` }]} />
        </View>
      )}
      {message && <Text accessibilityRole="alert" style={styles.message}>{message}</Text>}

      <View style={[styles.layout, wide && styles.split]}>
        {!wide && contentsCard}
        {!wide && conceptsCard}
        <View style={[styles.card, styles.main]}>
          <View style={[styles.toolbar, styles.column]}>
            <View accessibilityRole="radiogroup" accessibilityLabel="Summary language" style={styles.languages}>
              {LANGUAGE_OPTIONS.map((o) => (
                <Pressable key={o.id} accessibilityRole="radio" accessibilityState={{ checked: language === o.id }} aria-checked={language === o.id}
                  style={[styles.segment, language === o.id && styles.on]} onPress={() => { setLanguage(o.id); setConcept(null); setMessage(null); }}
                  {...data({ segment: language === o.id ? 'on' : 'off' })}>
                  <Text style={language === o.id ? styles.onText : styles.toolText}>{o.label}</Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.actions}>
              {pill(allClosed ? 'Expand all' : 'Collapse all', () => (allClosed ? setCollapsed([]) : collapse(contents.map((s) => s.id))))}
              {pill('Export PDF', print)}
            </View>
          </View>
          {/* Opened by the save icon in the lecture header. */}
          {choosingFormat && (
            <View style={[styles.actions, styles.column]}>
              <Text style={styles.meta}>Save as</Text>
              {pill('.md', () => save('md'))}
              {pill('.txt', () => save('txt'))}
              {pill('Cancel', () => setChoosingFormat(false))}
            </View>
          )}
          <Translated documentId={doc.id} language={language} original={doc.summary}
            onShown={(text, of) => { setShown({ text, language: of }); setMarked(null); }}
            render={(text, rtl) => <View style={[styles.sections, styles.column]}>{summarySections(text).map((s, i) => section(s, i + 1, rtl))}</View>} />

          {noteIds.length > 0 && (
            <View style={[styles.sections, styles.column]}>
              {noteIds.map((id, i) => {
                const open = !collapsed.includes(id);
                const items = id === 'examples'
                  ? notes!.examples.map((e) => [e.title, e.text]) : notes!.definitions.map((d) => [d.term, d.meaning]);
                return (
                  <View key={id} ref={(node) => { nodes.current[id] = node; }} style={[styles.section, styles.divided]}>
                    {header(id, sections.length + i + 1, NOTE_TITLES[id], open)}
                    {open && (
                      <View style={styles.body} {...body(id)}>
                        {items.map(([name, text]) => (
                          <View key={name} style={[styles.note, id === 'definitions' && styles.definition]}>
                            <Text style={styles.noteName}>{name}</Text>
                            <Text style={styles.noteText}>{text}</Text>
                          </View>
                        ))}
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          )}
          {original && notes && noteIds.length === 0 && (
            <Text style={[styles.meta, styles.column]}>This lecture gives no examples or definitions.</Text>
          )}
        </View>
        {wide && side}
      </View>

      {/* Its own banner, after the summary, its contents and its key concepts. */}
      {original && !notes && (
        <View {...hoverCard} style={styles.more}>
          <View style={styles.moreInfo}>
            <View aria-hidden style={styles.spark}><Text style={styles.sparkText}>✦</Text></View>
            <View style={styles.moreText}>
              <Text accessibilityRole="header" style={styles.moreTitle}>Need more explanations?</Text>
              <Text style={styles.small}>Discover additional examples and definitions from your lecture.</Text>
              <Text style={styles.runs}>Uses one daily lecture run.</Text>
              {notesError && <Text accessibilityRole="alert" style={styles.message}>{notesError}</Text>}
            </View>
          </View>
          <Pressable accessibilityRole="button" accessibilityState={{ busy: making }} disabled={making} style={styles.find} onPress={makeNotes}>
            {making ? <ActivityIndicator color={c.onPurple} /> : <Text style={styles.findText}>Find examples & definitions</Text>}
          </Pressable>
        </View>
      )}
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
  pill: { minHeight: 44, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 999, borderWidth: 1, borderColor: c.blueLine, backgroundColor: c.card },
  layout: { gap: 14 },
  split: { flexDirection: 'row', alignItems: 'flex-start', gap: 18 },
  main: { flex: 1, gap: 18 },
  // A comfortable line length, in the middle of the card however wide it is.
  column: { width: '100%', maxWidth: 760, alignSelf: 'center' },
  side: { width: 280, alignSelf: 'flex-start', gap: 14, paddingBottom: 4 },
  card: { backgroundColor: c.card, borderRadius: 18, borderWidth: 1, borderColor: c.blueLine, padding: CARD_PAD, gap: 12, boxShadow: c.shadow },
  below: { top: 10 }, // clear of the reading progress line
  bar: { paddingVertical: 10, gap: 6, zIndex: 2 },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: c.blueLine },
  // The three languages are one control.
  languages: { flexDirection: 'row', flexWrap: 'wrap', gap: 2, padding: 3, borderRadius: 999, borderWidth: 1, borderColor: c.blueLine, backgroundColor: c.cream },
  segment: { minHeight: 38, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 999 },
  toolText: { color: c.ink, fontWeight: '700', fontSize: 13 },
  sideTitle: { color: c.ink, fontWeight: '800', fontSize: 15 },
  list: { gap: 4 },
  line: { gap: 6 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  entry: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingRight: 12, paddingVertical: 6, borderRadius: 12 },
  entryOn: { backgroundColor: 'rgba(185, 154, 232, 0.24)' },
  indicator: { width: 4, height: 20, borderRadius: 2, marginLeft: 4, backgroundColor: 'transparent' },
  indicatorOn: { backgroundColor: c.purple },
  entryNumber: { color: c.muted, fontSize: 13, fontWeight: '700', minWidth: 16 },
  entryNumberOn: { color: c.ink },
  entryText: { color: c.muted, fontSize: 14, fontWeight: '600', flexShrink: 1 },
  entryTextOn: { color: c.ink, fontWeight: '800' },
  on: { backgroundColor: c.purple, borderColor: c.purple },
  onText: { color: c.onPurple, fontWeight: '800', fontSize: 13 },
  tag: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: c.blueLine, backgroundColor: c.cream },
  tagText: { color: c.ink, fontWeight: '700', fontSize: 13 },
  strong: { color: c.ink, fontWeight: '700' },
  meta: { color: c.muted },
  message: { color: c.ink },
  sections: { gap: 18 },
  section: { gap: 12 },
  divided: { paddingTop: 16, borderTopWidth: 1, borderTopColor: c.blueLine },
  body: { gap: 10 },
  boxed: { borderRadius: 14, paddingVertical: 12, paddingHorizontal: 12, backgroundColor: c.blueWash },
  // The button sits beside the text, and takes its own full line when there is no room.
  more: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 14, marginTop: 8, paddingVertical: 14, paddingHorizontal: CARD_PAD, borderRadius: 18, borderWidth: 1.5, borderColor: c.blue, backgroundColor: c.blueWash, boxShadow: c.shadow },
  moreInfo: { flexDirection: 'row', alignItems: 'center', gap: 14, flexGrow: 999, flexShrink: 1, flexBasis: 300 },
  spark: { width: 44, height: 44, borderRadius: 14, backgroundColor: c.purple, alignItems: 'center', justifyContent: 'center' },
  sparkText: { color: c.onPurple, fontSize: 20 },
  moreText: { flex: 1, gap: 2 },
  moreTitle: { color: c.ink, fontWeight: '800', fontSize: 16 },
  small: { color: c.muted, fontSize: 14, lineHeight: 20 },
  runs: { color: c.muted, fontSize: 12 },
  find: { flexGrow: 1, minHeight: 48, paddingHorizontal: 22, justifyContent: 'center', alignItems: 'center', borderRadius: 999, backgroundColor: c.purple },
  findText: { color: c.onPurple, fontWeight: '800', fontSize: 14 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  number: { width: 32, height: 32, borderRadius: 11, backgroundColor: c.purple, alignItems: 'center', justifyContent: 'center' },
  numberText: { color: c.onPurple, fontWeight: '800', fontSize: 14 },
  heading: { flex: 1, color: c.ink, fontWeight: '800', fontSize: 19 },
  chevron: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  chevronOpen: { transform: [{ rotate: '90deg' }] },
  chevronText: { color: c.muted, fontSize: 22, lineHeight: 24, fontWeight: '800' },
  sentence: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2, gap: 2 },
  definition: { borderLeftWidth: 4, borderLeftColor: c.purple, borderRadius: 4, paddingLeft: 10 },
  definitionLabel: { color: c.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' },
  marked: { backgroundColor: 'rgba(185, 154, 232, 0.35)' },
  row: { flexDirection: 'row', gap: 10 },
  rowRtl: { flexDirection: 'row-reverse' },
  dot: { width: 8, height: 8, borderRadius: 3, backgroundColor: c.purple, marginTop: 10 },
  text: { flex: 1, color: c.ink, fontSize: 16, lineHeight: 28 },
  term: { fontWeight: '800' },
  note: { gap: 2, paddingHorizontal: 8, paddingVertical: 4 },
  noteName: { color: c.ink, fontWeight: '800', fontSize: 15 },
  noteText: { color: c.ink, fontSize: 16, lineHeight: 26 },
  code: { fontFamily: Platform.OS === 'web' ? 'monospace' : 'Courier', backgroundColor: c.wash },
  rtl: { writingDirection: 'rtl', textAlign: 'right' },
  });
}
