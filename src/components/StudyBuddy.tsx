import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, TextInput, useWindowDimensions, View,
} from 'react-native';
import { CARD_PAD } from '../lib/layout';
import { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import { supabase } from '../lib/supabase';
import { BUSY_MESSAGE } from '../lib/provider';

const SUGGESTIONS = ['Explain this lecture simply.', 'Give me an example.', 'What are the key concepts?'];

type Exchange = { question: string; answer: string; covered: boolean; pages: number[] };

const NOT_COVERED = 'This lecture does not cover that. Try asking about something in the summary.';
const FAILURES: Record<string, string> = {
  ProviderBusy: BUSY_MESSAGE,
  RateLimited: 'You used all 10 questions for today. Try again tomorrow.',
  NotReady: 'This lecture is still being prepared. Try again in a minute.',
};

// Questions about one lecture (#108). The conversation lives only as long as this screen.
export default function StudyBuddy({ documentId, height, draft }: {
  documentId: string;
  height: number;
  draft: { text: string; n: number } | null; // a question to put in the box, not to send
}) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [question, setQuestion] = useState('');
  const [chat, setChat] = useState<Exchange[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canAsk = !busy && question.trim() !== '';
  const [focused, setFocused] = useState(false);
  // On a phone the button is only the arrow, so the placeholder has room.
  const narrow = useWindowDimensions().width < 500;
  // The question waiting for its answer, shown in the chat meanwhile.
  const [pending, setPending] = useState<string | null>(null);
  const messages = useRef<ScrollViewInstance>(null);
  useEffect(() => { if (draft) setQuestion(draft.text); }, [draft]);

  async function ask() {
    if (!canAsk) return;
    const asked = question.trim();
    setBusy(true);
    setError(null);
    setPending(asked);
    setQuestion('');
    const history = chat.filter((x) => x.covered).slice(-2).map((x) => ({ question: x.question, answer: x.answer }));
    const { data, error } = await supabase.functions.invoke('ask-lecture', {
      body: { document_id: documentId, question: asked, history },
    });
    if (error) {
      const code = await error.context?.json?.().then((b: { error?: string }) => b.error, () => undefined);
      // The question goes back in the box so it can be sent again.
      setQuestion((typed) => typed || asked);
      setError(FAILURES[code ?? ''] ?? 'Could not answer. Try again in a minute.');
    } else {
      setChat((cur) => [...cur, { question: asked, ...data }]);
    }
    setPending(null);
    setBusy(false);
  }

  const started = chat.length > 0 || pending !== null;
  const suggestions = SUGGESTIONS.map((text) => (
    <Pressable key={text} accessibilityRole="button" style={styles.chip} onPress={() => setQuestion(text)}>
      <Text style={styles.chipText}>{text}</Text>
    </Pressable>
  ));

  return (
    <View style={[styles.box, { height }]}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <View style={styles.titleRow}>
            <Text style={styles.sparkle}>✦</Text>
            <Text accessibilityRole="header" style={styles.heading}>Study Buddy</Text>
          </View>
          <Text style={styles.meta}>Ask about this lecture. The chat is not saved.</Text>
        </View>
        {/* The app cannot read how many were used, so it states the limit only. */}
        <Text style={styles.limit}>10 questions a day</Text>
      </View>

      <ScrollView ref={messages} style={styles.messages} contentContainerStyle={styles.messagesContent}
        onContentSizeChange={() => { if (started) messages.current?.scrollToEnd({ animated: true }); }}>
        {!started && (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}><Text style={styles.emptyIconText}>✦</Text></View>
            <Text style={styles.emptyTitle}>What would you like to understand?</Text>
            <Text style={[styles.meta, styles.centered]}>Start with one of these, or type your own question.</Text>
            <View style={styles.chips}>{suggestions}</View>
          </View>
        )}
        {chat.map((x, i) => (
          <View key={i} style={styles.exchange}>
            <View style={[styles.bubble, styles.mine]}><Text style={styles.mineText}>{x.question}</Text></View>
            <View accessibilityLiveRegion="polite" style={[styles.bubble, styles.theirs]}>
              <Text style={styles.answer}>{x.covered ? x.answer : NOT_COVERED}</Text>
              {x.covered && (
                <Text style={styles.meta}>{x.pages.length === 0 ? 'From the summary' : `${x.pages.length === 1 ? 'Page' : 'Pages'} ${x.pages.join(', ')}`}</Text>
              )}
            </View>
          </View>
        ))}
        {pending !== null && (
          <View style={styles.exchange}>
            <View style={[styles.bubble, styles.mine]}><Text style={styles.mineText}>{pending}</Text></View>
            <View accessibilityLiveRegion="polite" style={[styles.bubble, styles.theirs, styles.typing]}>
              <ActivityIndicator color={colors.ink} />
              <Text style={styles.meta}>Study Buddy is typing…</Text>
            </View>
          </View>
        )}
      </ScrollView>

      {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {started && (
        <ScrollView horizontal style={styles.quickRow} contentContainerStyle={styles.quick}>{suggestions}</ScrollView>
      )}
      <View style={styles.inputRow}>
        <View style={[styles.inputBox, focused && styles.inputBoxFocused]}>
          <Text style={styles.inputSparkle}>✦</Text>
          {/* No visible label, so the name is given to screen readers here. */}
          <TextInput accessibilityLabel="Your question" placeholder={narrow ? 'Ask a question…' : 'Ask about a concept, definition or example…'}
            placeholderTextColor={colors.muted} value={question} onChangeText={setQuestion} maxLength={500}
            returnKeyType="send" onSubmitEditing={ask} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
            style={styles.input} {...({ dataSet: { ringless: 'true' } } as object)} />
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Ask" style={[styles.button, narrow && styles.buttonNarrow, !canAsk && styles.disabled]}
          onPress={ask} disabled={!canAsk}>
          {busy ? <ActivityIndicator color={colors.onPurple} /> : <Text style={styles.buttonText}>{narrow ? '➤' : 'Ask ➤'}</Text>}
        </Pressable>
      </View>
    </View>
  );
}

function makeStyles(colors: Colors) {
  return StyleSheet.create({
  // A chat window as tall as the room under the tabs; only the messages scroll.
  box: { gap: 10, width: '100%', padding: CARD_PAD, backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.line, boxShadow: colors.shadow },
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  headerText: { flexShrink: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sparkle: { color: colors.purple, fontSize: 20 },
  limit: { color: colors.ink, fontSize: 12, fontWeight: '700', borderRadius: 999, borderWidth: 1, borderColor: colors.purple, paddingHorizontal: 10, paddingVertical: 4 },
  messages: { flex: 1, minHeight: 0, backgroundColor: colors.cream, borderRadius: 14 },
  messagesContent: { flexGrow: 1, padding: 12, gap: 14 },
  empty: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  emptyIcon: { width: 48, height: 48, borderRadius: 999, backgroundColor: colors.purple, alignItems: 'center', justifyContent: 'center' },
  emptyIconText: { color: colors.onPurple, fontSize: 22 },
  emptyTitle: { color: colors.ink, fontWeight: '800', fontSize: 17, textAlign: 'center' },
  centered: { textAlign: 'center' },
  exchange: { gap: 8 },
  bubble: { maxWidth: '85%', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, gap: 4 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.purple, borderBottomRightRadius: 4 },
  mineText: { color: colors.onPurple, fontWeight: '700', lineHeight: 21 },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderBottomLeftRadius: 4 },
  typing: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  quickRow: { flexGrow: 0, flexShrink: 0 },
  quick: { gap: 8, padding: 2 },
  inputRow: { flexDirection: 'row', gap: 8 },
  inputBox: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, minHeight: 48,
    backgroundColor: colors.cream, borderWidth: 2, borderColor: colors.purple, borderRadius: 16,
  },
  inputBoxFocused: { borderColor: colors.accent, boxShadow: '0 0 0 3px rgba(185, 154, 232, 0.4)' },
  inputSparkle: { color: colors.purple, fontSize: 16 },
  // The box around it shows the focus (see data-ringless in App.tsx).
  input: { flex: 1, minWidth: 0, minHeight: 44, fontSize: 14, color: colors.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 6 },
  chip: {
    borderRadius: 999, borderWidth: 1, borderColor: colors.purple, backgroundColor: colors.cream,
    paddingHorizontal: 14, minHeight: 44, justifyContent: 'center',
  },
  chipText: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  heading: { fontWeight: '800', fontSize: 20, color: colors.ink },
  answer: { color: colors.ink, lineHeight: 22 },
  meta: { color: colors.muted, fontSize: 12 },
  error: { color: colors.danger },
  button: { backgroundColor: colors.purple, borderRadius: 16, paddingHorizontal: 20, minWidth: 88, alignItems: 'center', justifyContent: 'center' },
  buttonNarrow: { minWidth: 52, paddingHorizontal: 0 },
  disabled: { opacity: 0.5 },
  buttonText: { color: colors.onPurple, fontWeight: '700' },
});
}
