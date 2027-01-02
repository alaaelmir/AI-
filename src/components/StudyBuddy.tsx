import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, type LayoutChangeEvent, Platform, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, TextInput,
  useWindowDimensions, View,
} from 'react-native';
import { CARD_PAD } from '../lib/layout';
import { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import { supabase } from '../lib/supabase';
import { BUSY_MESSAGE } from '../lib/provider';
import { answerBlocks, spans } from '../lib/answer-blocks';

// A suggestion sends its question at once.
const SUGGESTIONS = ['Explain this lecture simply.', 'Give me a real-world example.', 'What are the key concepts?', 'Test my understanding.'];
// Offered under the latest answer; the exchange goes with them, so "that" is understood.
const FOLLOW_UPS = [
  ['Explain more simply', 'Explain that more simply.'],
  ['Give another example', 'Give another example.'],
  ['Compare concepts', 'Compare that with a related one.'],
  ['Practice question', 'Ask me a practice question about this.'],
] as const;

type Exchange = { question: string; answer: string; covered: boolean; pages: number[] };

const NOT_COVERED = 'This lecture does not cover that. Try asking about something in the summary.';
const FAILURES: Record<string, string> = {
  ProviderBusy: BUSY_MESSAGE,
  RateLimited: 'You used all 10 questions for today. Try again tomorrow.',
  NotReady: 'This lecture is still being prepared. Try again in a minute.',
};

// Questions about one lecture (#108). The conversation lives only as long as this screen.
export default function StudyBuddy({ documentId, unit = 'page', height, draft }: {
  documentId: string;
  unit?: string; // what the file is made of: page, slide or section
  height: number;
  draft: { text: string; n: number } | null; // a question to put in the box, not to send
}) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [question, setQuestion] = useState('');
  const [chat, setChat] = useState<Exchange[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<{ question: string; code: string } | null>(null);
  const [usedUp, setUsedUp] = useState(false); // the server said no more today
  const canAsk = !busy && question.trim() !== '';
  const [focused, setFocused] = useState(false);
  // On a phone the button is only the arrow, so the placeholder has room.
  const narrow = useWindowDimensions().width < 500;
  // The question waiting for its answer, shown in the chat meanwhile.
  const [pending, setPending] = useState<string | null>(null);
  const messages = useRef<ScrollViewInstance>(null);
  // Whether the reader is at the end of the chat; someone reading further up is not moved.
  const atEnd = useRef(true);
  useEffect(() => { if (draft) setQuestion(draft.text); }, [draft]);

  // Web rules for the chat alone: hovers, and no dark outline after a mouse click.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const here = '#lecture [data-buddy]';
    const style = document.createElement('style');
    style.textContent = `
      ${here} [role="button"]:hover{filter:none;}
      ${here} [role="button"]:focus:not(:focus-visible){outline:none;}
      ${here} [data-chip]{transition:background-color 200ms,border-color 200ms,translate 200ms,box-shadow 200ms;}
      @media (hover:hover){${here} [data-chip]:hover{background-color:${colors.blueWash};border-color:${colors.blue};translate:0 -1px;box-shadow:0 4px 12px ${colors.blueWash};}}
      @media (prefers-reduced-motion:reduce){${here} [data-chip]{transition:none;translate:none !important;}}`;
    document.head.appendChild(style);
    return () => { style.remove(); };
  }, [colors.blue, colors.blueWash]);

  async function send(text: string) {
    const asked = text.trim();
    if (busy || !asked) return;
    setBusy(true);
    setFailed(null);
    setPending(asked);
    setQuestion((typed) => (typed.trim() === asked ? '' : typed));
    atEnd.current = true;
    const history = chat.filter((x) => x.covered).slice(-2).map((x) => ({ question: x.question, answer: x.answer }));
    const { data, error } = await supabase.functions.invoke('ask-lecture', {
      body: { document_id: documentId, question: asked, history },
    });
    if (error) {
      const code = await error.context?.json?.().then((b: { error?: string }) => b.error, () => undefined);
      // The question goes back in the box so it can be sent again.
      setQuestion((typed) => typed || asked);
      setFailed({ question: asked, code: code ?? '' });
      if (code === 'RateLimited') setUsedUp(true);
    } else {
      setChat((cur) => [...cur, { question: asked, ...data }]);
    }
    setPending(null);
    setBusy(false);
  }

  // Enter sends and Shift+Enter starts a new line. Not while a character is still being composed.
  function onKeyPress(e: unknown) {
    const event = e as { nativeEvent: { key: string; shiftKey?: boolean; isComposing?: boolean }; preventDefault: () => void };
    const { key, shiftKey, isComposing } = event.nativeEvent;
    if (Platform.OS !== 'web' || key !== 'Enter' || shiftKey || isComposing) return;
    event.preventDefault();
    send(question);
  }

  const started = chat.length > 0 || pending !== null;
  // The box grows with the question, up to four lines.
  const lines = question.split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length / (narrow ? 30 : 90))), 0);
  const chip = (label: string, text: string, small = false) => (
    <Pressable key={label} accessibilityRole="button" disabled={busy} style={[styles.chip, small && styles.chipSmall]}
      onPress={() => send(text)} {...({ dataSet: { chip: 'true' } } as object)}>
      <Text style={styles.chipText}>{label}</Text>
    </Pressable>
  );

  const mine = (text: string) => (
    <View style={[styles.bubble, styles.mine]}><Text style={styles.mineText}>{text}</Text></View>
  );
  const theirs = (children: ReactNode) => (
    <View style={styles.reply}>
      {!narrow && <View aria-hidden style={styles.avatar}><Text style={styles.avatarText}>✦</Text></View>}
      <View accessibilityLiveRegion="polite" style={[styles.bubble, styles.theirs]}>{children}</View>
    </View>
  );
  // The latest question goes to the top of the window, so a long answer is read from its start.
  const follow = (latest: boolean) => (e: LayoutChangeEvent) => {
    if (latest && atEnd.current) messages.current?.scrollTo({ y: Math.max(0, e.nativeEvent.layout.y - 12), animated: true });
  };

  return (
    <View style={[styles.box, started && { height: narrow ? Math.max(height, 460) : height }]} {...({ dataSet: { buddy: 'true' } } as object)}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <View style={styles.titleRow}>
            <Text style={styles.sparkle}>✦</Text>
            <Text accessibilityRole="header" style={styles.heading}>Study Buddy</Text>
          </View>
          {/* Left out of a phone's chat, where the messages need the room. */}
          {!(narrow && started) && <Text style={styles.meta}>Ask about this lecture. The chat is not saved.</Text>}
        </View>
        {/* The app cannot read how many were used, so it states the limit, or that it was reached. */}
        <View style={[styles.limit, usedUp && styles.limitUsed]}>
          <View style={[styles.limitDot, usedUp && styles.limitDotUsed]} />
          <Text style={styles.limitText}>{usedUp ? 'No questions left today' : '10 questions a day'}</Text>
        </View>
      </View>

      {!started ? (
        <View style={styles.welcome}>
          <View style={styles.emptyIcon}><Text style={styles.emptyIconText}>✦</Text></View>
          <Text accessibilityRole="header" style={styles.emptyTitle}>What would you like to understand?</Text>
          <Text style={[styles.meta, styles.centered]}>Pick a question to send it, or type your own.</Text>
          <View style={styles.chips}>{SUGGESTIONS.map((text) => chip(text, text))}</View>
        </View>
      ) : (
        <ScrollView ref={messages} style={styles.messages} contentContainerStyle={styles.messagesContent}
          scrollEventThrottle={100} onScroll={(e) => {
            const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
            atEnd.current = contentSize.height - layoutMeasurement.height - contentOffset.y < 80;
          }}>
          {chat.map((x, i) => {
            const latest = i === chat.length - 1 && pending === null;
            return (
              <View key={i} style={styles.exchange} onLayout={follow(latest)}>
                {mine(x.question)}
                {theirs(x.covered ? (
                  <>
                    <Answer text={x.answer} styles={styles} />
                    <Text style={styles.source}>{x.pages.length === 0 ? 'From the summary' : `${unit[0].toUpperCase() + unit.slice(1)}${x.pages.length === 1 ? '' : 's'} ${x.pages.join(', ')}`}</Text>
                  </>
                ) : <Text style={styles.answer}>{NOT_COVERED}</Text>)}
                {latest && x.covered && !usedUp && (
                  <View style={[styles.followUps, narrow && styles.followUpsNarrow]}>{FOLLOW_UPS.map(([label, text]) => chip(label, text, true))}</View>
                )}
              </View>
            );
          })}
          {pending !== null && (
            <View style={styles.exchange} onLayout={follow(true)}>
              {mine(pending)}
              {theirs(
                <View style={styles.typing}>
                  <ActivityIndicator color={colors.ink} />
                  <Text style={styles.meta}>Study Buddy is typing…</Text>
                </View>,
              )}
            </View>
          )}
        </ScrollView>
      )}

      {failed && (
        <View style={styles.failure}>
          <Text accessibilityRole="alert" style={styles.error}>{FAILURES[failed.code] ?? 'Could not answer. Try again in a minute.'}</Text>
          {failed.code !== 'RateLimited' && (
            <Pressable accessibilityRole="button" style={styles.retry} onPress={() => send(failed.question)}>
              <Text style={styles.chipText}>↻ Try again</Text>
            </Pressable>
          )}
        </View>
      )}
      <View style={styles.inputRow}>
        <View style={[styles.inputBox, focused && styles.inputBoxFocused]}>
          <Text style={styles.inputSparkle}>✦</Text>
          {/* No visible label, so the name is given to screen readers here. */}
          <TextInput accessibilityLabel="Your question" placeholder={narrow ? 'Ask a question…' : 'Ask about a concept, definition or example…'}
            placeholderTextColor={colors.muted} value={question} onChangeText={setQuestion} maxLength={500}
            multiline numberOfLines={Math.min(4, lines)} onKeyPress={onKeyPress} returnKeyType="send"
            submitBehavior={Platform.OS === 'web' ? 'newline' : 'submit'} onSubmitEditing={() => send(question)}
            onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
            style={styles.input} {...({ dataSet: { ringless: 'true' } } as object)} />
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Ask" accessibilityState={{ busy }} style={[styles.button, narrow && styles.buttonNarrow, !canAsk && styles.disabled]}
          onPress={() => send(question)} disabled={!canAsk}>
          {busy ? <ActivityIndicator color={colors.onPurple} /> : <Text style={styles.buttonText}>{narrow ? '➤' : 'Ask ➤'}</Text>}
        </Pressable>
      </View>
    </View>
  );
}

// An answer as study notes.
function Answer({ text, styles }: { text: string; styles: ReturnType<typeof makeStyles> }) {
  const inline = (value: string) => spans(value).map((part, i) => (
    <Text key={i} style={part.kind === 'bold' ? styles.bold : part.kind === 'code' ? styles.inlineCode : undefined}>{part.text}</Text>
  ));
  return (
    <View style={styles.notes}>
      {answerBlocks(text).map((block, i) => {
        if (block.kind === 'heading') return <Text key={i} accessibilityRole="header" style={[styles.subheading, block.level < 3 && styles.mainHeading]}>{inline(block.text)}</Text>;
        if (block.kind === 'item') return (
          <View key={i} style={styles.item}>
            <Text style={styles.marker}>{block.marker}</Text>
            <Text style={[styles.answer, styles.itemText]}>{inline(block.text)}</Text>
          </View>
        );
        if (block.kind === 'code') return <View key={i} style={styles.codeBlock}><Text style={styles.codeText}>{block.text}</Text></View>;
        if (block.kind === 'example') return <View key={i} style={styles.example}><Text style={styles.answer}>{inline(block.text)}</Text></View>;
        return <Text key={i} style={styles.answer}>{inline(block.text)}</Text>;
      })}
    </View>
  );
}

function makeStyles(colors: Colors) {
  return StyleSheet.create({
  // Compact until the first question; then as tall as the room under the tabs, and only the messages scroll.
  box: { gap: 12, width: '100%', padding: CARD_PAD, backgroundColor: colors.card, borderRadius: 20, borderWidth: 1, borderColor: colors.blueLine, boxShadow: colors.shadow },
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  headerText: { flexShrink: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sparkle: { color: colors.purple, fontSize: 20 },
  heading: { fontWeight: '800', fontSize: 20, color: colors.ink },
  limit: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, borderWidth: 1, borderColor: colors.blueLine, backgroundColor: colors.cream, paddingHorizontal: 12, paddingVertical: 5 },
  limitUsed: { borderColor: colors.danger },
  limitDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.purple },
  limitDotUsed: { backgroundColor: colors.danger },
  limitText: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  welcome: { alignItems: 'center', gap: 6, paddingVertical: 24, paddingHorizontal: 12, backgroundColor: colors.cream, borderRadius: 16 },
  emptyIcon: { width: 44, height: 44, borderRadius: 15, backgroundColor: colors.purple, alignItems: 'center', justifyContent: 'center', marginBottom: 4, boxShadow: '0 8px 18px rgba(185, 154, 232, 0.45)' },
  emptyIconText: { color: colors.onPurple, fontSize: 21 },
  emptyTitle: { color: colors.ink, fontWeight: '800', fontSize: 19, textAlign: 'center' },
  centered: { textAlign: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 10, maxWidth: 640 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: colors.blueLine, backgroundColor: colors.card, paddingHorizontal: 16, minHeight: 44, justifyContent: 'center' },
  chipSmall: { paddingHorizontal: 12, minHeight: 36 },
  chipText: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  messages: { flex: 1, minHeight: 0, backgroundColor: colors.cream, borderRadius: 16 },
  messagesContent: { padding: 14, gap: 22, width: '100%', maxWidth: 860, alignSelf: 'center' },
  exchange: { gap: 12 },
  bubble: { borderRadius: 18, paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  mine: { alignSelf: 'flex-end', maxWidth: '85%', backgroundColor: colors.purple, borderBottomRightRadius: 6 },
  mineText: { color: colors.onPurple, fontWeight: '700', lineHeight: 21 },
  reply: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  avatar: { width: 30, height: 30, borderRadius: 11, backgroundColor: colors.blue, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.onPurple, fontSize: 14 },
  theirs: { flexShrink: 1, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.blueLine, borderTopLeftRadius: 6 },
  followUps: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingLeft: 38 },
  followUpsNarrow: { paddingLeft: 0 },
  typing: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  notes: { gap: 10 },
  answer: { color: colors.ink, fontSize: 15, lineHeight: 24 },
  bold: { fontWeight: '800' },
  mainHeading: { fontSize: 17 },
  subheading: { color: colors.ink, fontWeight: '800', fontSize: 15, marginTop: 4 },
  item: { flexDirection: 'row', gap: 8, paddingLeft: 4 },
  itemText: { flex: 1 },
  marker: { color: colors.muted, fontSize: 15, lineHeight: 24, fontWeight: '800', minWidth: 14 },
  example: { borderLeftWidth: 4, borderLeftColor: colors.blue, backgroundColor: colors.blueWash, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  codeBlock: { backgroundColor: colors.wash, borderRadius: 10, padding: 12 },
  codeText: { color: colors.ink, fontSize: 13, lineHeight: 20, fontFamily: Platform.OS === 'web' ? 'monospace' : 'Courier' },
  inlineCode: { fontFamily: Platform.OS === 'web' ? 'monospace' : 'Courier', backgroundColor: colors.wash },
  source: { color: colors.muted, fontSize: 12, paddingTop: 6, borderTopWidth: 1, borderTopColor: colors.line },
  meta: { color: colors.muted, fontSize: 13 },
  failure: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 14, backgroundColor: colors.warm },
  error: { color: colors.danger, flexShrink: 1 },
  retry: { minHeight: 44, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 999, borderWidth: 1, borderColor: colors.danger, backgroundColor: colors.card },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  inputBox: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 4, minHeight: 46,
    backgroundColor: colors.cream, borderWidth: 1.5, borderColor: colors.blue, borderRadius: 16,
  },
  inputBoxFocused: { borderColor: colors.purple, boxShadow: '0 0 0 3px rgba(185, 154, 232, 0.35)' },
  inputSparkle: { color: colors.purple, fontSize: 16 },
  // The box around it shows the focus (see data-ringless in App.tsx).
  input: { flex: 1, minWidth: 0, paddingVertical: 7, fontSize: 14, lineHeight: 20, color: colors.ink },
  button: { height: 46, backgroundColor: colors.purple, borderRadius: 16, paddingHorizontal: 20, minWidth: 88, alignItems: 'center', justifyContent: 'center' },
  buttonNarrow: { minWidth: 48, paddingHorizontal: 0 },
  disabled: { opacity: 0.5 },
  buttonText: { color: colors.onPurple, fontWeight: '800' },
});
}
