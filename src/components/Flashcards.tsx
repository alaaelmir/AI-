import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo, ActivityIndicator, Animated, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View,
} from 'react-native';
import { tap } from '../lib/design';
import { CARD_PAD } from '../lib/layout';
import { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import { deckStats, dueAt, dueCards, Flashcard, MASTERED_AFTER, Review, shuffled } from '../lib/flashcards';
import { offlineCache } from '../lib/offline';
import { supabase } from '../lib/supabase';
import { ErrorNotice, Field } from './Form';
import { BUSY_MESSAGE } from '../lib/provider';

const FAILURES: Record<string, string> = {
  ProviderBusy: BUSY_MESSAGE,
  RateLimited: 'You reached the daily limit for lecture processing. Try again tomorrow.',
  NotReady: 'This lecture is still being prepared. Try again in a minute.',
};

// Flashcards of one lecture: make them, study the due ones, reword or delete them (#91).
export default function Flashcards({ documentId }: { documentId: string }) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [cards, setCards] = useState<Flashcard[] | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [queue, setQueue] = useState<string[]>([]);
  const [shown, setShown] = useState(false);
  // The cards this study session started with, for "2 / 10" and the progress bar.
  const [session, setSession] = useState<string[]>([]);
  const [studying, setStudying] = useState(false); // the study view is open
  const [reviewed, setReviewed] = useState<string[]>([]); // answered at least once this session
  const [preview, setPreview] = useState(0);
  const [previewShown, setPreviewShown] = useState(false);
  const wide = useWindowDimensions().width >= 900;
  // The note on what "Mastered" means: shown under the pointer, or pinned by a press.
  const [hint, setHint] = useState({ over: false, pinned: false });
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Flashcard | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [showList, setShowList] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const c = await supabase.from('flashcards').select('id, front, back').eq('document_id', documentId).order('position');
    if (c.error) return setError('Could not load flashcards.');
    const r = await supabase.from('flashcard_reviews').select('card_id, knew, created_at')
      .in('card_id', c.data.map((x) => x.id));
    if (r.error) return setError('Could not load flashcards.');
    setError(null);
    setCards(c.data);
    offlineCache.save({ id: documentId, flashcards: c.data }).catch(() => {});
    setReviews(r.data);
  }, [documentId]);

  useEffect(() => { load(); }, [load]);

  const turn = useTurn([shown, queue[0]]);
  const previewTurn = useTurn([previewShown]);

  async function generate() {
    setBusy(true);
    setError(null);
    const { error } = await supabase.functions.invoke('generate-flashcards', { body: { document_id: documentId } });
    if (error) {
      const code = await error.context?.json?.().then((b: { error?: string }) => b.error, () => undefined);
      setError(FAILURES[code ?? ''] ?? 'Could not make flashcards. Try again.');
    } else await load();
    setBusy(false);
  }

  function start() {
    const ids = due.map((c) => c.id);
    setShown(false);
    setSession(ids);
    setQueue(ids);
    setReviewed([]);
    setStudying(true);
  }

  // Next and Previous turn the queue round; nothing is recorded.
  function move(step: 1 | -1) {
    setShown(false);
    setQueue((q) => (step === 1 ? [...q.slice(1), ...q.slice(0, 1)] : [...q.slice(-1), ...q.slice(0, -1)]));
  }

  async function answer(card: Flashcard, knew: boolean) {
    setShown(false);
    setReviewed((ids) => (ids.includes(card.id) ? ids : [...ids, card.id]));
    // A missed card comes round again before the session ends.
    setQueue((q) => (knew ? q.slice(1) : [...q.slice(1), card.id]));
    const { data, error } = await supabase.from('flashcard_reviews')
      .insert({ card_id: card.id, knew }).select('card_id, knew, created_at').single();
    if (error) setError('Your answer was not saved.');
    else setReviews((cur) => [...cur, data]);
  }

  async function saveEdit() {
    if (!editing) return;
    const front = editing.front.trim();
    const back = editing.back.trim();
    if (!front || !back) return setError('A card needs both a question and an answer.');
    const { error } = await supabase.from('flashcards').update({ front, back }).eq('id', editing.id);
    if (error) return setError('Could not save the card.');
    setEditing(null);
    await load();
  }

  async function remove(id: string) {
    const { error } = await supabase.from('flashcards').delete().eq('id', id);
    if (error) return setError('Could not delete the card.');
    setDeleting(null);
    // A card deleted before it was known leaves the session; a known one stays counted.
    if (queue.includes(id)) setSession((s) => s.filter((x) => x !== id));
    setQueue((q) => q.filter((x) => x !== id));
    await load();
  }

  const current = cards?.find((c) => c.id === queue[0]);
  const due = cards ? dueCards(cards, reviews) : [];
  const number = current ? session.indexOf(current.id) + 1 : 0;
  const known = session.length - queue.length;
  const total = cards?.length ?? 0;
  const stats = deckStats(cards ?? [], reviews);
  const previewAt = total ? preview % total : 0;
  const previewed = cards?.[previewAt];
  // The earliest review still to come, for when nothing is due.
  const next = cards && !due.length && total
    ? Math.min(...cards.map((card) => dueAt(reviews.filter((r) => r.card_id === card.id)))) : null;

  const progress = (
    <View style={styles.progress}>
      <View style={styles.between}>
        <Text style={styles.count}>{reviewed.length} of {session.length} reviewed</Text>
        <Text style={styles.small}>{queue.length} remaining</Text>
      </View>
      <View accessibilityRole="progressbar" accessibilityLabel="Cards known" style={styles.track}
        aria-valuemin={0} aria-valuemax={session.length} aria-valuenow={known}>
        <View style={[styles.fill, { width: `${session.length ? (known / session.length) * 100 : 0}%` }]} />
      </View>
    </View>
  );

  const button = (label: string, onPress: () => void, kind: 'primary' | 'secondary' = 'secondary', name?: string) => (
    <Pressable accessibilityRole="button" accessibilityLabel={name} onPress={onPress}
      style={(state) => [styles.pill, kind === 'primary' && styles.primary, feedback(state, styles)]}>
      <Text style={kind === 'primary' ? styles.buttonText : styles.choiceText}>{label}</Text>
    </Pressable>
  );

  if (studying && current) {
    return (
      <View style={styles.box}>
        <View style={styles.gap}>
          <View style={styles.between}>
            <Text accessibilityRole="header" style={styles.heading}>Studying</Text>
            <View style={styles.row}>
              {button('⤨ Shuffle', () => { setShown(false); setQueue((q) => shuffled(q)); }, 'secondary', 'Shuffle cards')}
              {button('‹ Back to deck', () => { setShown(false); setStudying(false); })}
            </View>
          </View>
          {error && <ErrorNotice message={error} />}
          {progress}

          <Pressable accessibilityRole="button" onPress={() => setShown((v) => !v)}
            accessibilityLabel={`${shown ? `Answer: ${current.back}` : `Question: ${current.front}`}. Press to flip the card.`}>
            <Animated.View style={[styles.card, styles.study, turn]}>
              <Text style={styles.label}>{shown ? 'ANSWER' : `QUESTION ${number}`}</Text>
              {shown && <Text style={styles.small}>{current.front}</Text>}
              <Text style={styles.question}>{shown ? current.back : current.front}</Text>
              <Text style={styles.hint}>Click the card to flip it</Text>
            </Animated.View>
          </Pressable>

          {shown ? (
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" style={(state) => [styles.action, styles.missed, feedback(state, styles)]}
                onPress={() => answer(current, false)}>
                <Text style={styles.missedText}>✕ Did not know</Text>
              </Pressable>
              <Pressable accessibilityRole="button" style={(state) => [styles.action, styles.knew, feedback(state, styles)]}
                onPress={() => answer(current, true)}>
                <Text style={styles.knewText}>✓ Knew it</Text>
              </Pressable>
            </View>
          ) : button('Show answer', () => setShown(true), 'primary')}

          <View style={styles.between}>
            {button('‹ Previous', () => move(-1), 'secondary', 'Previous card')}
            {button('Next ›', () => move(1), 'secondary', 'Next card')}
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.box}>
      <Text accessibilityRole="header" style={styles.heading}>Flashcards</Text>
      {error && <ErrorNotice message={error} onRetry={cards ? undefined : load} />}

      {cards?.length === 0 && (
        <View style={[styles.card, styles.empty]}>
          {/* Two stacked cards, drawn with views: no icon library. */}
          <View aria-hidden style={styles.stack}>
            <View style={[styles.stackCard, styles.stackBack]} />
            <View style={[styles.stackCard, styles.stackFront]}>
              <View style={styles.stackLine} />
              <View style={[styles.stackLine, styles.stackShort]} />
            </View>
          </View>
          <Text accessibilityRole="header" style={styles.emptyTitle}>Ready to study smarter?</Text>
          <Text style={styles.emptyText}>Turn your lecture into interactive flashcards and test your knowledge.</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Make Flashcards" accessibilityState={{ busy }}
            style={(state) => [styles.button, styles.make, feedback(state, styles)]} onPress={generate} disabled={busy}>
            {busy ? <ActivityIndicator color={colors.onPurple} /> : <Text style={styles.buttonText}>Make Flashcards</Text>}
          </Pressable>
        </View>
      )}

      {total > 0 && (
        <View style={[styles.card, styles.focus, wide && styles.focusWide]}>
          <View style={[styles.focusText, wide && styles.grow]}>
            <Text accessibilityRole="header" style={styles.title}>Study now</Text>
            <View style={styles.remaining}>
              {/* Two stacked cards while there is work, a tick when there is none. Drawn with views. */}
              <View aria-hidden style={styles.badge}>
                {current || due.length ? (
                  <View style={styles.mini}>
                    <View style={[styles.miniCard, styles.miniBack]} />
                    <View style={[styles.miniCard, styles.miniFront]} />
                  </View>
                ) : <Text style={styles.tick}>✓</Text>}
              </View>
              <Text style={[styles.big, styles.grow]}>{current ? `${queue.length} left in this session` : `${due.length} ${due.length === 1 ? 'card' : 'cards'} to review`}</Text>
            </View>
            <Text style={styles.muted}>
              {current ? 'Pick up where you left off.'
                : due.length ? 'A few minutes now helps you remember it later.'
                : session.length ? `Session finished. You reviewed ${reviewed.length} ${reviewed.length === 1 ? 'card' : 'cards'}.`
                : 'You are up to date.'}
            </Text>
            {current && progress}
          </View>
          {current || due.length ? (
            <Pressable accessibilityRole="button" onPress={current ? () => setStudying(true) : start}
              style={(state) => [styles.button, styles.cta, feedback(state, styles)]}>
              <Text style={styles.ctaText}>{current ? 'Continue studying' : 'Start studying'}</Text>
            </Pressable>
          ) : next !== null && <Text style={styles.muted}>Next review: {new Date(next).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}</Text>}
        </View>
      )}

      {total > 0 && previewed && (
        <View style={[styles.card, styles.panel]}>
          <View style={styles.between}>
            <View style={styles.row}>
              <Text accessibilityRole="header" style={styles.title}>Your deck</Text>
              <Text style={styles.small}>{total} {total === 1 ? 'card' : 'cards'}</Text>
            </View>
            {button(showList ? 'Hide cards' : `Edit cards (${total})`, () => setShowList((v) => !v))}
          </View>
          <Pressable accessibilityRole="button" onPress={() => setPreviewShown((v) => !v)}
            accessibilityLabel={`${previewShown ? `Answer: ${previewed.back}` : `Question: ${previewed.front}`}. Press to flip the preview.`}>
            {(state) => (
              <Animated.View style={[styles.preview, (state as { hovered?: boolean }).hovered && styles.previewOver, previewTurn]}>
                <Text style={styles.label}>{previewShown ? 'ANSWER' : `CARD ${previewAt + 1} OF ${total}`}</Text>
                {previewShown && <Text style={styles.small}>{previewed.front}</Text>}
                <Text style={styles.previewQuestion}>{previewShown ? previewed.back : previewed.front}</Text>
                <Text style={styles.hint}>{previewShown ? 'Tap to see the question' : 'Tap to reveal answer'}</Text>
              </Animated.View>
            )}
          </Pressable>
          <View style={styles.between}>
            {button('‹', () => { setPreview((previewAt + total - 1) % total); setPreviewShown(false); }, 'secondary', 'Previous preview')}
            {button(previewShown ? 'Hide answer' : 'Show answer', () => setPreviewShown((v) => !v))}
            {button('›', () => { setPreview(previewAt + 1); setPreviewShown(false); }, 'secondary', 'Next preview')}
          </View>
        </View>
      )}

      {showList && cards?.map((c) => (
        <View key={c.id} style={styles.card}>
          {editing?.id === c.id ? (
            <>
              <Field label="Question" value={editing.front} multiline maxLength={300}
                onChangeText={(front) => setEditing({ ...editing, front })} />
              <Field label="Answer" value={editing.back} multiline maxLength={800}
                onChangeText={(back) => setEditing({ ...editing, back })} />
              <View style={styles.row}>
                <Pressable accessibilityRole="button" style={styles.choice} onPress={saveEdit}><Text style={styles.choiceText}>Save card</Text></Pressable>
                <Pressable accessibilityRole="button" style={styles.choice} onPress={() => setEditing(null)}><Text style={styles.choiceText}>Cancel</Text></Pressable>
              </View>
            </>
          ) : (
            <>
              <Text style={styles.front}>{c.front}</Text>
              <Text style={styles.back}>{c.back}</Text>
              <View style={styles.row}>
                <Pressable accessibilityRole="button" style={tap} onPress={() => { setDeleting(null); setEditing(c); }}>
                  <Text style={styles.link}>Edit</Text>
                </Pressable>
                <Pressable accessibilityRole="button" style={tap} onPress={() => (deleting === c.id ? remove(c.id) : setDeleting(c.id))}>
                  <Text style={styles.link}>{deleting === c.id ? 'Confirm delete' : 'Delete'}</Text>
                </Pressable>
                {deleting === c.id && (
                  <Pressable accessibilityRole="button" style={tap} onPress={() => setDeleting(null)}>
                    <Text style={styles.link}>Cancel</Text>
                  </Pressable>
                )}
              </View>
            </>
          )}
        </View>
      ))}

      {total > 0 && (
        <View style={styles.stats}>
          <Text accessibilityRole="header" style={styles.statsTitle}>Learning statistics</Text>
          <View style={styles.statRow}>
            {([['Due now', due.length, colors.danger], ['Learning', stats.learning, colors.purple], ['Mastered', stats.mastered, colors.chips[2].fg]] as const).map(([label, value, dot]) => (
              <View key={label} accessibilityLabel={`${label}: ${value}`} style={styles.stat}>
                <View aria-hidden style={[styles.dot, { backgroundColor: dot }]} />
                <Text style={styles.statValue}>{value}</Text>
                <Text style={styles.small}>{label}</Text>
              </View>
            ))}
            <View>
              <Pressable accessibilityRole="button" accessibilityLabel={`About Mastered: known ${MASTERED_AFTER} times in a row`}
                style={styles.info} onPress={() => setHint((h) => ({ ...h, pinned: !h.pinned }))}
                onHoverIn={() => setHint((h) => ({ ...h, over: true }))} onHoverOut={() => setHint((h) => ({ ...h, over: false }))}
                onBlur={() => setHint({ over: false, pinned: false })}>
                <View style={styles.infoIcon}><Text style={styles.infoText}>i</Text></View>
              </Pressable>
              {(hint.over || hint.pinned) && (
                <View style={styles.tooltip}>
                  <Text style={styles.tooltipText}>Mastered means known {MASTERED_AFTER} times in a row.</Text>
                </View>
              )}
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

// The card turns when what it shows changes, unless the device asks for less motion.
function useTurn(changes: unknown[]) {
  const flip = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    flip.setValue(0);
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      Animated.timing(flip, { toValue: 1, duration: reduce ? 0 : 220, useNativeDriver: Platform.OS !== 'web' }).start();
    });
  }, [...changes, flip]);
  return { transform: [{ perspective: 1000 }, { rotateY: flip.interpolate({ inputRange: [0, 1], outputRange: ['80deg', '0deg'] }) }] };
}

// Lifts a little under the pointer and sinks when pressed. "hovered" exists on web only.
function feedback(state: { pressed: boolean }, styles: ReturnType<typeof makeStyles>) {
  if (state.pressed) return styles.pressed;
  return (state as { hovered?: boolean }).hovered ? styles.hovered : null;
}

function makeStyles(colors: Colors) {
  return StyleSheet.create({
  box: { gap: 12 },
  gap: { gap: 12 },
  heading: { fontWeight: '800', fontSize: 20, color: colors.ink },
  card: { gap: 8, backgroundColor: colors.card, borderRadius: 18, padding: CARD_PAD, boxShadow: colors.shadow },
  stats: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingHorizontal: CARD_PAD, paddingVertical: 4, borderRadius: 16, borderWidth: 1, borderColor: colors.line },
  statsTitle: { color: colors.muted, fontSize: 13, fontWeight: '800' },
  statRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 16 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 999 },
  statValue: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  info: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  infoIcon: { width: 20, height: 20, borderRadius: 999, borderWidth: 1.5, borderColor: colors.purple, alignItems: 'center', justifyContent: 'center' },
  infoText: { color: colors.ink, fontSize: 12, lineHeight: 15, fontWeight: '800' },
  tooltip: { position: 'absolute', bottom: 40, right: 0, width: 210, padding: 10, borderRadius: 12, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.purple, boxShadow: colors.shadow },
  tooltipText: { color: colors.ink, fontSize: 13, lineHeight: 18 },
  focus: { gap: 14, padding: CARD_PAD + 6, borderWidth: 2, borderColor: colors.purple },
  focusWide: { flexDirection: 'row', alignItems: 'center', gap: 24 },
  focusText: { gap: 6 },
  grow: { flex: 1 },
  remaining: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  badge: { width: 48, height: 48, borderRadius: 14, backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center' },
  mini: { width: 26, height: 24 },
  miniCard: { position: 'absolute', width: 20, height: 16, borderRadius: 4, borderWidth: 2, borderColor: colors.purple },
  miniBack: { top: 0, left: 6, backgroundColor: colors.cream },
  miniFront: { top: 7, left: 0, backgroundColor: colors.purple },
  tick: { color: colors.chips[2].fg, fontSize: 24, fontWeight: '800' },
  previewOver: { borderWidth: 2 },
  cta: { minHeight: 56, minWidth: 240, justifyContent: 'center', paddingHorizontal: 28 },
  ctaText: { color: colors.onPurple, fontWeight: '800', fontSize: 16 },
  panel: { gap: 10, borderWidth: 1, borderColor: colors.line },
  title: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  big: { color: colors.ink, fontSize: 28, fontWeight: '800' },
  muted: { color: colors.muted },
  preview: { minHeight: 110, justifyContent: 'center', gap: 8, padding: 14, borderRadius: 14, backgroundColor: colors.cream, borderWidth: 1, borderColor: colors.purple },
  previewQuestion: { color: colors.ink, fontSize: 16, lineHeight: 23, fontWeight: '800', textAlign: 'center' },
  study: { minHeight: 240, justifyContent: 'center', gap: 14, borderWidth: 2, borderColor: colors.purple },
  hint: { color: colors.muted, fontSize: 12, textAlign: 'center' },
  between: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  pill: { minHeight: 44, minWidth: 44, paddingHorizontal: 18, borderRadius: 999, borderWidth: 1, borderColor: colors.purple, alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: colors.purple },
  progress: { gap: 6 },
  count: { color: colors.ink, fontWeight: '800' },
  small: { color: colors.muted, fontSize: 13, textAlign: 'center' },
  track: { height: 6, borderRadius: 999, backgroundColor: colors.line, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 999, backgroundColor: colors.purple },
  label: { color: colors.muted, fontSize: 12, fontWeight: '700', letterSpacing: 1.2, textAlign: 'center' },
  question: { color: colors.ink, fontSize: 21, lineHeight: 29, fontWeight: '800', textAlign: 'center' },
  answerText: { color: colors.ink, fontSize: 15, lineHeight: 22, textAlign: 'center' },
  actions: { flexDirection: 'row', gap: 12 },
  action: { flex: 1, minHeight: 48, borderRadius: 999, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  missed: { backgroundColor: colors.warm, borderColor: colors.danger },
  missedText: { color: colors.danger, fontWeight: '700' },
  knew: { backgroundColor: colors.chips[2].bg, borderColor: colors.chips[2].fg },
  knewText: { color: colors.chips[2].fg, fontWeight: '700' },
  hovered: { transform: [{ translateY: -1 }], boxShadow: colors.shadow },
  pressed: { opacity: 0.75, transform: [{ scale: 0.98 }] },
  empty: { alignItems: 'center', gap: 12, borderWidth: 1, borderColor: colors.line },
  stack: { width: 76, height: 60 },
  stackCard: { position: 'absolute', width: 60, height: 44, borderRadius: 10, borderWidth: 2, borderColor: colors.purple },
  stackBack: { top: 0, left: 16, backgroundColor: colors.cream, transform: [{ rotate: '8deg' }] },
  stackFront: { top: 12, left: 2, backgroundColor: colors.card, justifyContent: 'center', gap: 6, paddingHorizontal: 10 },
  stackLine: { height: 4, borderRadius: 2, backgroundColor: colors.purple },
  stackShort: { width: '60%' },
  emptyTitle: { color: colors.ink, fontSize: 20, fontWeight: '800', textAlign: 'center' },
  emptyText: { color: colors.muted, lineHeight: 21, textAlign: 'center', maxWidth: 320 },
  make: { minWidth: 200, minHeight: 48, justifyContent: 'center', paddingHorizontal: 24, marginTop: 4 },
  front: { fontWeight: '800', color: colors.ink, fontSize: 16 },
  back: { color: colors.ink },
  link: { color: colors.ink, fontWeight: '700' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  choice: { backgroundColor: colors.cream, borderRadius: 999, paddingHorizontal: 16, minHeight: 44, justifyContent: 'center' },
  choiceText: { color: colors.ink, fontWeight: '700' },
  button: { backgroundColor: colors.purple, borderRadius: 999, padding: 14, alignItems: 'center' },
  buttonText: { color: colors.onPurple, fontWeight: '700' },
});
}
