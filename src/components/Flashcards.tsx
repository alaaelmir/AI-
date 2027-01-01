import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { tap } from '../lib/design';
import { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import { dueCards, Flashcard, Review } from '../lib/flashcards';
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

  async function answer(card: Flashcard, knew: boolean) {
    setShown(false);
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
    setQueue((q) => q.filter((x) => x !== id));
    await load();
  }

  const current = cards?.find((c) => c.id === queue[0]);
  const due = cards ? dueCards(cards, reviews) : [];

  return (
    <View style={styles.box}>
      <Text accessibilityRole="header" style={styles.heading}>Flashcards</Text>
      {error && <ErrorNotice message={error} onRetry={cards ? undefined : load} />}

      {cards?.length === 0 && (
        <Pressable accessibilityRole="button" style={styles.button} onPress={generate} disabled={busy}>
          {busy ? <ActivityIndicator color={colors.onAccent} /> : <Text style={styles.buttonText}>Make flashcards</Text>}
        </Pressable>
      )}

      {current ? (
        <View style={styles.card}>
          <Text style={styles.meta}>{queue.length} left</Text>
          <Text style={styles.front}>{current.front}</Text>
          {shown ? (
            <>
              <Text style={styles.back}>{current.back}</Text>
              <View style={styles.row}>
                <Pressable accessibilityRole="button" style={styles.choice} onPress={() => answer(current, false)}>
                  <Text style={styles.choiceText}>✗ Did not know</Text>
                </Pressable>
                <Pressable accessibilityRole="button" style={styles.choice} onPress={() => answer(current, true)}>
                  <Text style={styles.choiceText}>✓ Knew it</Text>
                </Pressable>
              </View>
            </>
          ) : (
            <Pressable accessibilityRole="button" style={styles.button} onPress={() => setShown(true)}>
              <Text style={styles.buttonText}>Show answer</Text>
            </Pressable>
          )}
        </View>
      ) : cards && cards.length > 0 ? (
        due.length > 0 ? (
          <Pressable accessibilityRole="button" style={styles.button}
            onPress={() => { setShown(false); setQueue(due.map((c) => c.id)); }}>
            <Text style={styles.buttonText}>Study {due.length} due card(s)</Text>
          </Pressable>
        ) : (
          <Text style={styles.meta}>No cards are due. Come back later.</Text>
        )
      ) : null}

      {cards && cards.length > 0 && (
        <Pressable accessibilityRole="button" style={tap} onPress={() => setShowList((v) => !v)}>
          <Text style={styles.link}>{showList ? 'Hide cards' : `Edit cards (${cards.length})`}</Text>
        </Pressable>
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
    </View>
  );
}

function makeStyles(colors: Colors) {
  return StyleSheet.create({
  box: { gap: 10, marginTop: 12 },
  heading: { fontWeight: '800', fontSize: 18, color: colors.ink },
  card: { gap: 8, backgroundColor: colors.card, borderRadius: 18, padding: 14, boxShadow: colors.shadow },
  front: { fontWeight: '800', color: colors.ink, fontSize: 16 },
  back: { color: colors.ink },
  meta: { color: colors.muted },
  link: { color: colors.coral, fontWeight: '700' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  choice: { backgroundColor: colors.cream, borderRadius: 999, paddingHorizontal: 16, minHeight: 44, justifyContent: 'center' },
  choiceText: { color: colors.ink, fontWeight: '700' },
  button: { backgroundColor: colors.coral, borderRadius: 999, padding: 14, alignItems: 'center' },
  buttonText: { color: colors.onAccent, fontWeight: '700' },
});
}
