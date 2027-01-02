import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { tap } from '../lib/design';
import { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import { QuizQuestion } from '../lib/types';
import { hoverCard } from '../lib/hover-card';

export type SharedMaterial = {
  share_id: string;
  title: string;
  owner_name: string;
  summary: string | null;
  quiz: QuizQuestion[] | null;
  cards: { front: string; back: string }[];
};

export default function SharedMaterialScreen({ item, onBack }: { item: SharedMaterial; onBack: () => void }) {
  const [showAnswers, setShowAnswers] = useState(false);
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const quiz = item.quiz ?? [];
  return (
    <ScrollView nativeID="lecture" contentContainerStyle={styles.pad}>
      <Pressable accessibilityRole="button" style={tap} onPress={onBack}><Text style={styles.link}>‹ Lectures</Text></Pressable>
      <Text accessibilityRole="header" style={styles.title}>{item.title}</Text>
      <Text style={styles.meta}>Shared by {item.owner_name}. The original file is not included.</Text>
      <Text accessibilityRole="header" style={styles.heading}>Summary</Text>
      <Text style={styles.body}>{item.summary ?? 'No summary.'}</Text>
      {item.cards.length > 0 && (
        <>
          <Text accessibilityRole="header" style={styles.heading}>Flashcards</Text>
          {item.cards.map((c, i) => (
            <View {...hoverCard} key={i} style={styles.card}>
              <Text style={styles.q}>{c.front}</Text>
              <Text style={styles.body}>{c.back}</Text>
            </View>
          ))}
        </>
      )}
      <Text accessibilityRole="header" style={styles.heading}>Quiz</Text>
      {quiz.length === 0 && <Text style={styles.meta}>No quiz.</Text>}
      {quiz.map((q, i) => (
        <View {...hoverCard} key={i} style={styles.card}>
          <Text style={styles.q}>{i + 1}. {q.question}</Text>
          {q.options.map((opt, oi) => (
            <Text key={oi} style={showAnswers && oi === q.correct_index ? styles.correct : styles.body}>
              {showAnswers && oi === q.correct_index ? '✓ ' : ''}{opt}
            </Text>
          ))}
        </View>
      ))}
      {quiz.length > 0 && (
        <Pressable accessibilityRole="button" style={styles.button} onPress={() => setShowAnswers(true)}>
          <Text style={styles.buttonText}>Show answers</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

function makeStyles(c: Colors) {
  return StyleSheet.create({
  pad: { gap: 10, paddingBottom: 24 },
  title: { fontSize: 24, fontWeight: '800', color: c.ink },
  heading: { fontWeight: '800', fontSize: 18, color: c.ink, marginTop: 12 },
  meta: { color: c.muted },
  body: { color: c.ink, lineHeight: 22 },
  link: { color: c.coral, fontWeight: '700' },
  card: { gap: 6, backgroundColor: c.card, borderRadius: 18, padding: 14, boxShadow: c.shadow },
  q: { fontWeight: '800', color: c.ink },
  correct: { color: c.green, fontWeight: '700' },
  button: { backgroundColor: c.coral, borderRadius: 999, padding: 14, alignItems: 'center', marginTop: 8 },
  buttonText: { color: c.onAccent, fontWeight: '700' },
});
}
