import { Pressable, StyleSheet, Text } from 'react-native';
import { cardShadow, chipTone, courseMark, ink } from '../lib/design';

export default function CourseChip({ code, name, index, selected, onPress }: {
  code: string;
  name: string;
  index: number;
  selected: boolean;
  onPress: () => void;
}) {
  const tone = chipTone(index);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={code}
      onPress={onPress}
      style={[styles.chip, { backgroundColor: selected ? tone.fg : tone.bg }]}
    >
      <Text style={[styles.mark, { color: selected ? '#fff' : tone.fg }]}>{courseMark(name, code)}</Text>
      <Text style={[styles.label, { color: selected ? '#fff' : ink }]}>{code}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 44,
    boxShadow: cardShadow,
  },
  mark: { fontWeight: '800', fontSize: 12 },
  label: { fontWeight: '700' },
});
