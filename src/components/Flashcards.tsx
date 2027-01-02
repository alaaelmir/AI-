import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo, ActivityIndicator, Animated, Easing, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View,
} from 'react-native';
import { CARD_PAD } from '../lib/layout';
import { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import { daysUntil, deckStats, dueAt, dueCards, Flashcard, Review, shuffled } from '../lib/flashcards';
import { offlineCache } from '../lib/offline';
import { supabase } from '../lib/supabase';
import { ErrorNotice, Field } from './Form';
import { BUSY_MESSAGE } from '../lib/provider';
import { hoverCard } from '../lib/hover-card';
import { CalendarIcon, PencilIcon, TrashIcon } from './ActionIcons';

const FAILURES: Record<string, string> = {
  ProviderBusy: BUSY_MESSAGE,
  RateLimited: 'You reached the daily limit for lecture processing. Try again tomorrow.',
  NotReady: 'This lecture is still being prepared. Try again in a minute.',
};

// Flashcards of one lecture: make them, study the due ones, reword or delete them (#91).
export default function Flashcards({ documentId }: { documentId: string }) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const phone = useWindowDimensions().width < 600; // taller buttons for a finger
  const [cards, setCards] = useState<Flashcard[] | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [queue, setQueue] = useState<string[]>([]);
  const [shown, setShown] = useState(false);
  // The cards this study session started with, for "2 / 10" and the progress bar.
  const [session, setSession] = useState<string[]>([]);
  const [studying, setStudying] = useState(false); // the study view is open
  const [reviewed, setReviewed] = useState<string[]>([]); // answered at least once this session
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Flashcard | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [showList, setShowList] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rated, setRated] = useState<{ knew: boolean } | null>(null); // the rating just saved

  useEffect(() => {
    if (!rated) return;
    const t = setTimeout(() => setRated(null), 2500);
    return () => clearTimeout(t);
  }, [rated]);

  // Web rules for this tab alone: no page glow on its buttons, and no dark outline after a click.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const here = '#lecture [data-deck]';
    const style = document.createElement('style');
    style.textContent = `
      ${here} [role="button"]{transition:background-color 200ms,border-color 200ms,box-shadow 200ms,translate 200ms,transform 150ms;}
      ${here} [role="button"]:hover{filter:none;}
      ${here} [role="button"]:focus:not(:focus-visible){outline:none;}
      @media (prefers-reduced-motion:reduce){${here} *{transition:none !important;}}`;
    document.head.appendChild(style);
    return () => { style.remove(); };
  }, []);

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
    setShowList(false);
    setRated(null);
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
    else {
      setReviews((cur) => [...cur, data]);
      setRated({ knew }); // a new object each time, so the message stays its full time
    }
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

  // A small outlined control on a card in the list.
  const action = (label: string, onPress: () => void, icon?: React.ReactNode, tone?: object, text?: object) => (
    <Pressable accessibilityRole="button" onPress={onPress}
      style={(state) => [styles.compact, phone && styles.touch, tone, feedback(state, styles)]}>
      {icon}
      <Text style={[styles.smallText, text]}>{label}</Text>
    </Pressable>
  );

  // The cards of the deck, to reword or delete.
  const list = showList && (
    <View style={styles.list}>
      {cards?.map((c, i) => (
        <View {...hoverCard} key={c.id} style={styles.item}>
          <View style={styles.between}>
            <Text style={styles.number}>CARD {String(i + 1).padStart(2, '0')}</Text>
            {editing?.id !== c.id && (
              <View style={styles.itemActions}>
                {action('Edit', () => { setDeleting(null); setEditing(c); }, <PencilIcon color={colors.ink} />)}
                {deleting === c.id
                  ? action('Confirm delete', () => remove(c.id), <TrashIcon color={colors.danger} />, styles.confirm, styles.dangerText)
                  : action('Delete', () => setDeleting(c.id), <TrashIcon color={colors.danger} />, styles.delete, styles.dangerText)}
                {deleting === c.id && action('Cancel', () => setDeleting(null))}
              </View>
            )}
          </View>
          {editing?.id === c.id ? (
            <>
              <Field label="Question" value={editing.front} multiline maxLength={300}
                onChangeText={(front) => setEditing({ ...editing, front })} />
              <Field label="Answer" value={editing.back} multiline maxLength={800}
                onChangeText={(back) => setEditing({ ...editing, back })} />
              <View style={styles.itemActions}>
                {action('Save card', saveEdit, undefined, styles.save)}
                {action('Cancel', () => setEditing(null))}
              </View>
            </>
          ) : (
            <>
              <Text style={styles.front}>{c.front}</Text>
              <View style={styles.backBox}><Text style={styles.back}>{c.back}</Text></View>
            </>
          )}
        </View>
      ))}
    </View>
  );

  if (studying && current) {
    return (
      <View style={styles.box} {...({ dataSet: { deck: 'true' } } as object)}>
        <View style={styles.gap}>
          <View style={styles.between}>
            <Text accessibilityRole="header" style={styles.heading}>Studying</Text>
            <View style={styles.row}>
              {button('⤨ Shuffle', () => { setShown(false); setQueue((q) => shuffled(q)); }, 'secondary', 'Shuffle cards')}
              {button(showList ? 'Hide cards' : 'Edit cards', () => setShowList((v) => !v))}
              {button('‹ Back to deck', () => { setShown(false); setShowList(false); setStudying(false); })}
            </View>
          </View>
          {error && <ErrorNotice message={error} />}
          {progress}

          {/* What the last rating did. The line keeps its height, so the card does not jump. */}
          <View accessibilityLiveRegion="polite" style={styles.feedbackLine}>
            {rated && (
              <Text style={[styles.rated, rated.knew ? styles.ratedKnew : styles.ratedMissed]}>
                {rated.knew ? '✓ Saved as known. It comes back later.' : '↻ Saved. You will see it again before you finish.'}
              </Text>
            )}
          </View>

          <Pressable accessibilityRole="button" style={styles.stage} onPress={() => setShown((v) => !v)}
            accessibilityLabel={`${shown ? `Answer: ${current.back}` : `Question: ${current.front}`}. Press to flip the card.`}>
            <Animated.View {...hoverCard} style={[styles.card, styles.study, shown && styles.studyBack, turn]}>
              <Text style={[styles.label, shown && styles.answerLabel]}>{shown ? 'ANSWER' : `QUESTION ${number}`}</Text>
              {shown && <Text style={styles.asked}>{current.front}</Text>}
              <Text style={shown ? styles.answer : styles.question}>{shown ? current.back : current.front}</Text>
              <Text style={styles.hint}>Click the card to flip it</Text>
            </Animated.View>
          </Pressable>

          <View style={styles.stage}>
            {shown ? (
              <View style={styles.actions}>
                <Pressable accessibilityRole="button" accessibilityLabel="Didn't know" style={(state) => [styles.action, styles.missed, feedback(state, styles)]}
                  onPress={() => answer(current, false)}>
                  <Text style={styles.missedText}>✕ Didn't know</Text>
                  <Text style={styles.actionHint}>Show it again today</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Knew it" style={(state) => [styles.action, styles.knew, feedback(state, styles)]}
                  onPress={() => answer(current, true)}>
                  <Text style={styles.knewText}>✓ Knew it</Text>
                  <Text style={styles.actionHint}>Review it later</Text>
                </Pressable>
              </View>
            ) : button('Show answer', () => setShown(true), 'primary')}

            <View style={styles.between}>
              {button('‹ Previous', () => move(-1), 'secondary', 'Previous card')}
              {button('Next ›', () => move(1), 'secondary', 'Next card')}
            </View>
          </View>
        </View>
        {list}
      </View>
    );
  }

  const waiting = current ? queue.length : due.length;
  const { learning, mastered } = deckStats(cards ?? [], reviews);
  const days = next === null ? null : daysUntil(next);
  const when = days === null ? 'soon' : new Date(next!).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  // Due now has no colour: it is not a part of the bar, since a due card is also new or learning.
  const stat = (label: string, value: number, dot?: object) => (
    <View style={styles.stat}>
      {dot && <View style={[styles.statDot, dot]} />}
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );

  return (
    <View style={styles.box} {...({ dataSet: { deck: 'true' } } as object)}>
      {error && <ErrorNotice message={error} onRetry={cards ? undefined : load} />}

      {cards?.length === 0 && (
        <View style={[styles.card, styles.solo]}>
          {/* Two stacked cards, drawn with views: no icon library. */}
          <View aria-hidden style={styles.stack}>
            <View style={[styles.stackCard, styles.stackBack]} />
            <View style={[styles.stackCard, styles.stackFront]}>
              <View style={styles.stackLine} />
              <View style={[styles.stackLine, styles.stackShort]} />
            </View>
          </View>
          <Text accessibilityRole="header" style={styles.soloTitle}>Ready to study smarter?</Text>
          <Text style={styles.soloText}>Turn your lecture into interactive flashcards and test your knowledge.</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Make Flashcards" accessibilityState={{ busy }}
            style={(state) => [styles.button, feedback(state, styles)]} onPress={generate} disabled={busy}>
            {busy ? <ActivityIndicator color={colors.onPurple} /> : <Text style={styles.buttonText}>Make Flashcards</Text>}
          </Pressable>
          <Text style={styles.small}>Uses one daily lecture run.</Text>
        </View>
      )}

      {total > 0 && (
        <View style={[styles.card, styles.solo]}>
          {waiting ? (
            <View aria-hidden style={styles.badge}>
              <View style={[styles.mini, styles.bigger]}>
                <View style={[styles.miniCard, styles.miniBack]} />
                <View style={[styles.miniCard, styles.miniFront]} />
              </View>
            </View>
          ) : (
            <View aria-hidden style={styles.halo}><View style={styles.done}><Text style={styles.tick}>✓</Text></View></View>
          )}
          <Text accessibilityRole="header" style={styles.soloTitle}>{waiting ? 'Ready to study?' : 'All caught up'}</Text>
          <Text style={styles.soloText}>
            {waiting
              ? `You have ${waiting} ${waiting === 1 ? 'flashcard' : 'flashcards'} waiting for you. Spend a few minutes reviewing and improve your memory.`
              : session.length ? `You reviewed ${reviewed.length} ${reviewed.length === 1 ? 'card' : 'cards'}. Nicely done.` : 'Nothing to review right now.'}
          </Text>
          {!waiting && (
            <View style={styles.nextReview}>
              <CalendarIcon color={colors.ink} size={18} />
              <Text style={styles.nextText}>Next review: {when}{days === null ? '' : days <= 0 ? ' (today)' : days === 1 ? ' (tomorrow)' : ` (in ${days} days)`}</Text>
            </View>
          )}

          {/* The deck at a glance: one bar, and what its colours count. */}
          <View style={styles.summary}>
            <Text style={styles.deckSize}>{total} {total === 1 ? 'card' : 'cards'} in this deck</Text>
            <View accessibilityRole="progressbar" accessibilityLabel="Cards mastered" aria-valuemin={0} aria-valuemax={total} aria-valuenow={mastered} style={styles.bar}>
              <View style={[styles.barPart, styles.masteredColor, { flex: mastered }]} />
              <View style={[styles.barPart, styles.learningColor, { flex: learning }]} />
              <View style={[styles.barPart, { flex: total - mastered - learning }]} />
            </View>
            <View style={styles.stats}>
              {stat('Due now', due.length)}
              {stat('Learning', learning, styles.learningColor)}
              {stat('Mastered', mastered, styles.masteredColor)}
            </View>
          </View>

          <View style={styles.soloActions}>
            {waiting ? (
              <Pressable accessibilityRole="button" onPress={current ? () => setStudying(true) : start}
                style={(state) => [styles.button, feedback(state, styles)]}>
                <Text style={styles.buttonText}>{current ? 'Continue studying' : 'Start studying'}</Text>
              </Pressable>
            ) : null}
            {button(showList ? 'Hide cards' : 'Edit cards', () => setShowList((v) => !v))}
          </View>
        </View>
      )}

      {list}
    </View>
  );
}

// The card turns when what it shows changes, unless the device asks for less motion.
function useTurn(changes: unknown[]) {
  const flip = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    flip.setValue(0);
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      Animated.timing(flip, { toValue: 1, duration: reduce ? 0 : 360, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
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
  // The one card of the page: centred, and only as tall as what it holds.
  solo: { width: '100%', maxWidth: 620, alignSelf: 'center', alignItems: 'center', gap: 12, marginTop: 8, paddingVertical: 28, paddingHorizontal: 24, borderRadius: 24, borderWidth: 1.5, borderColor: colors.blueLine, boxShadow: '0 14px 36px rgba(28, 25, 21, 0.08)' },
  soloTitle: { color: colors.ink, fontSize: 26, lineHeight: 34, fontWeight: '800', textAlign: 'center' },
  soloText: { color: colors.muted, fontSize: 15, lineHeight: 23, textAlign: 'center', maxWidth: 420 },
  soloActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 4, width: '100%' },
  halo: { width: 88, height: 88, borderRadius: 999, backgroundColor: colors.blueWash, alignItems: 'center', justifyContent: 'center' },
  done: { width: 60, height: 60, borderRadius: 999, backgroundColor: colors.purple, alignItems: 'center', justifyContent: 'center', boxShadow: '0 10px 22px rgba(185, 154, 232, 0.5)' },
  tick: { color: colors.onPurple, fontSize: 30, fontWeight: '800' },
  nextReview: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 14, backgroundColor: colors.cream, borderWidth: 1, borderColor: colors.blueLine },
  nextText: { color: colors.ink, fontWeight: '800', fontSize: 14, flexShrink: 1 },
  summary: { width: '100%', maxWidth: 420, gap: 8, marginTop: 6, paddingTop: 16, borderTopWidth: 1, borderTopColor: colors.blueLine },
  deckSize: { color: colors.ink, fontSize: 13, fontWeight: '800', textAlign: 'center' },
  bar: { flexDirection: 'row', height: 8, borderRadius: 999, overflow: 'hidden', backgroundColor: colors.line },
  barPart: { height: 8 },
  learningColor: { backgroundColor: colors.blue },
  masteredColor: { backgroundColor: colors.purple },
  stats: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statDot: { width: 8, height: 8, borderRadius: 4 },
  statValue: { color: colors.ink, fontWeight: '800', fontSize: 14 },
  statLabel: { color: colors.muted, fontSize: 13 },
  box: { gap: 12 },
  gap: { gap: 12 },
  heading: { fontWeight: '800', fontSize: 20, color: colors.ink },
  card: { gap: 8, backgroundColor: colors.card, borderRadius: 18, padding: CARD_PAD, boxShadow: colors.shadow },
  badge: { width: 76, height: 76, borderRadius: 22, backgroundColor: colors.cream, borderWidth: 1.5, borderColor: colors.blueLine, alignItems: 'center', justifyContent: 'center' },
  bigger: { transform: [{ scale: 1.6 }] },
  mini: { width: 26, height: 24 },
  miniCard: { position: 'absolute', width: 20, height: 16, borderRadius: 4, borderWidth: 2, borderColor: colors.purple },
  miniBack: { top: 0, left: 6, backgroundColor: colors.blue, borderColor: colors.blue },
  miniFront: { top: 7, left: 0, backgroundColor: colors.purple },
  // The card and its buttons share one comfortable width.
  stage: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: 12 },
  study: { minHeight: 300, justifyContent: 'center', gap: 16, paddingVertical: 32, paddingHorizontal: 24, borderRadius: 24, borderWidth: 1.5, borderColor: colors.blue, boxShadow: '0 14px 36px rgba(28, 25, 21, 0.08)' },
  studyBack: { borderColor: colors.purple },
  answerLabel: { backgroundColor: colors.purple, color: colors.onPurple },
  feedbackLine: { minHeight: 30, alignItems: 'center', justifyContent: 'center' },
  rated: { overflow: 'hidden', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 5, color: colors.ink, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  ratedKnew: { backgroundColor: colors.chips[2].bg, color: colors.chips[2].fg },
  ratedMissed: { backgroundColor: colors.warm, color: colors.danger },
  asked: { color: colors.muted, fontSize: 14, lineHeight: 21, textAlign: 'center' },
  answer: { color: colors.ink, fontSize: 19, lineHeight: 30, fontWeight: '600', textAlign: 'center' },
  hint: { color: colors.muted, fontSize: 12, textAlign: 'center' },
  between: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  pill: { minHeight: 44, minWidth: 44, paddingHorizontal: 18, borderRadius: 999, borderWidth: 1, borderColor: colors.purple, alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: colors.purple },
  progress: { gap: 6 },
  count: { color: colors.ink, fontWeight: '800' },
  small: { color: colors.muted, fontSize: 13, textAlign: 'center' },
  track: { height: 8, borderRadius: 999, backgroundColor: colors.line, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 999, backgroundColor: colors.purple },
  label: { alignSelf: 'center', overflow: 'hidden', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 3, backgroundColor: colors.blueWash, color: colors.ink, fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  question: { color: colors.ink, fontSize: 24, lineHeight: 34, fontWeight: '800', textAlign: 'center' },
  actions: { flexDirection: 'row', gap: 12 },
  actionHint: { color: colors.muted, fontSize: 12 },
  action: { flex: 1, minHeight: 60, borderRadius: 18, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  missed: { backgroundColor: colors.warm, borderColor: colors.danger },
  missedText: { color: colors.danger, fontWeight: '700' },
  knew: { backgroundColor: colors.chips[2].bg, borderColor: colors.chips[2].fg },
  knewText: { color: colors.chips[2].fg, fontWeight: '700' },
  hovered: { transform: [{ translateY: -1 }], boxShadow: colors.shadow },
  pressed: { opacity: 0.75, transform: [{ scale: 0.98 }] },
  stack: { width: 76, height: 60 },
  stackCard: { position: 'absolute', width: 60, height: 44, borderRadius: 10, borderWidth: 2, borderColor: colors.purple },
  stackBack: { top: 0, left: 16, backgroundColor: colors.cream, transform: [{ rotate: '8deg' }] },
  stackFront: { top: 12, left: 2, backgroundColor: colors.card, justifyContent: 'center', gap: 6, paddingHorizontal: 10 },
  stackLine: { height: 4, borderRadius: 2, backgroundColor: colors.purple },
  stackShort: { width: '60%' },
  list: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: 10 },
  item: { gap: 6, backgroundColor: colors.card, borderRadius: 16, paddingVertical: 10, paddingHorizontal: 16, borderWidth: 1.5, borderColor: colors.blueLine, boxShadow: '0 4px 12px rgba(28, 25, 21, 0.05)' },
  number: { overflow: 'hidden', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, backgroundColor: colors.blueWash, color: colors.ink, fontSize: 11, fontWeight: '800', letterSpacing: 1.1 },
  itemActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  compact: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 30, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: colors.purple },
  touch: { minHeight: 44 },
  smallText: { color: colors.ink, fontWeight: '700', fontSize: 13 },
  delete: { borderColor: colors.line },
  confirm: { borderColor: colors.danger, backgroundColor: colors.warm },
  dangerText: { color: colors.danger },
  save: { backgroundColor: colors.purple },
  front: { fontWeight: '800', color: colors.ink, fontSize: 15, lineHeight: 22 },
  backBox: { borderRadius: 10, paddingVertical: 6, paddingHorizontal: 12, backgroundColor: colors.cream, borderLeftWidth: 3, borderLeftColor: colors.purple },
  back: { color: colors.ink, fontSize: 14, lineHeight: 21 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  choice: { backgroundColor: colors.cream, borderRadius: 999, paddingHorizontal: 16, minHeight: 44, justifyContent: 'center' },
  choiceText: { color: colors.ink, fontWeight: '700' },
  button: { minWidth: 220, minHeight: 48, justifyContent: 'center', backgroundColor: colors.purple, borderRadius: 999, paddingHorizontal: 28, alignItems: 'center' },
  buttonText: { color: colors.onPurple, fontWeight: '800', fontSize: 15 },
});
}
