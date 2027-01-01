import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Field } from './Form';
import { gradeNeed } from '../lib/grade';
import { card, cardShadow, ink, muted } from '../lib/design';
import { Item } from '../lib/types';

export default function GradeCalculator({ items }: { items: Item[] }) {
  const [target, setTarget] = useState('70');
  const want = Number(target);
  const result = gradeNeed(items, Number.isFinite(want) ? want : NaN);
  const graded = items.some((i) => i.weight != null && i.weight > 0 && i.grade != null);
  const text = result.kind === 'empty'
    ? 'Add a weight to an exam or assignment to use this.'
    : !graded && result.kind === 'needed'
      ? `No grades entered yet. You need ${result.needed.toFixed(1)}% across the weighted work.`
      : result.kind === 'met'
        ? `You are at ${result.current.toFixed(1)}%. That already reaches ${target || '0'}%.`
        : result.kind === 'impossible'
          ? `You are at ${result.current.toFixed(1)}%. Even 100% on the rest cannot reach ${target}%.`
          : `You are at ${result.current.toFixed(1)}%. You need ${result.needed.toFixed(1)}% on the rest.`;
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.section}>Grade needed</Text>
      <Text style={styles.meta}>Uses each item's weight. The weights do not have to add up to 100.</Text>
      <Field label="Target grade (%)" keyboardType="numeric" value={target} onChangeText={setTarget} />
      <Text accessibilityLiveRegion="polite" style={styles.body}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: card, borderRadius: 20, padding: 18, gap: 10, boxShadow: cardShadow },
  section: { fontSize: 17, fontWeight: '800', color: ink },
  meta: { color: muted },
  body: { color: ink, fontWeight: '700', lineHeight: 22 },
});
