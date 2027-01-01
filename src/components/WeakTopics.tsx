import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import { supabase } from '../lib/supabase';
import { Doc } from '../lib/types';
import { Attempt, MIN_ANSWERS, weakTopics } from '../lib/weak-topics';

// Topics of this course the student misses most, with the lectures to revise (#93).
export default function WeakTopics({ docs, onOpen }: { docs: Doc[]; onOpen: (id: string) => void }) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [attempts, setAttempts] = useState<Attempt[] | null>(null);
  const [failed, setFailed] = useState(false);
  const tagged = docs.filter((d) => d.quiz?.some((q) => q.topic));
  const ids = tagged.map((d) => d.id).join(',');

  useEffect(() => {
    if (!ids) return;
    void supabase.from('quiz_attempts').select('document_id, answers, created_at')
      .in('document_id', ids.split(','))
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        setFailed(!!error);
        if (!error) setAttempts(data as Attempt[]);
      });
  }, [ids]);

  // Nothing to say until at least one quiz of the course has topics.
  if (!ids) return null;
  const weak = weakTopics(tagged, attempts ?? []);

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.section}>Weak topics</Text>
      {failed && <Text style={styles.error}>Your quiz results could not be loaded.</Text>}
      {!failed && attempts && weak.length === 0 && (
        <Text style={styles.meta}>No weak topic found. A topic needs at least {MIN_ANSWERS} answered quiz questions.</Text>
      )}
      {weak.map((t) => (
        <View key={t.topic} style={styles.row}>
          <Text style={styles.topic}>{t.topic}</Text>
          <Text style={styles.meta}>{t.correct} of {t.total} correct. Revise:</Text>
          {t.lectures.map((l) => (
            <Pressable key={l.id} accessibilityRole="button" style={styles.lecture} onPress={() => onOpen(l.id)}>
              <Text style={styles.link}>{l.title}</Text>
            </Pressable>
          ))}
        </View>
      ))}
    </View>
  );
}

function makeStyles(colors: Colors) {
  return StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 20, padding: 18, gap: 10, boxShadow: colors.shadow },
  section: { fontSize: 17, fontWeight: '800', color: colors.ink },
  row: { gap: 2, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.line },
  topic: { fontWeight: '700', color: colors.ink },
  meta: { color: colors.muted },
  lecture: { minHeight: 44, justifyContent: 'center' },
  link: { color: colors.coral, fontWeight: '700' },
  error: { color: colors.danger },
});
}
