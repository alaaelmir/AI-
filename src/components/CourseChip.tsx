import { Pressable, StyleSheet, Text } from 'react-native';
import { courseMark } from '../lib/design';
import { chipTone, Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';

export default function CourseChip({ code, name, index, selected, onPress }: {
  code: string;
  name: string;
  index: number;
  selected: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const tone = chipTone(colors, index);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={code}
      onPress={onPress}
      style={[styles.chip, { backgroundColor: selected ? tone.fg : tone.bg }]}
    >
      <Text style={[styles.mark, { color: selected ? colors.onAccent : tone.fg }]}>{courseMark(name, code)}</Text>
      <Text style={[styles.label, { color: selected ? colors.onAccent : colors.ink }]}>{code}</Text>
    </Pressable>
  );
}

function makeStyles(colors: Colors) {
  return StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 44,
    boxShadow: colors.shadow,
  },
  mark: { fontWeight: '800', fontSize: 12 },
  label: { fontWeight: '700' },
});
}
