import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { badges, currentStreak, nextQuote, totalXp, weekDays, weekXp, XpEvent } from '../lib/rewards';
import { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import Flame from './Flame';

export default function StreakCard({ events, goal, now }: { events: XpEvent[]; goal: number; now: Date }) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const streak = currentStreak(events, now);
  const week = weekDays(events, now);
  const xp = weekXp(events, now);
  const earned = badges(events);
  const done = week.filter((d) => d.done).length;
  // Picked once per visit: leaving the tab unmounts the card, coming back picks another.
  const [quote] = useState(nextQuote);

  return (
    <View style={styles.card}>
      <View style={styles.hero} accessible accessibilityLabel={`${streak} day streak`}>
        <Flame size={48} flicker />
        <Text style={styles.number}>{streak}</Text>
        <Text style={styles.caption}>day streak!</Text>
      </View>
      <View style={styles.week} accessible accessibilityLabel={`${done} of 7 days studied this week`}>
        {week.map((d, i) => (
          <View key={d.label} style={styles.day}>
            <Text style={[styles.label, d.today && styles.labelToday]}>{d.label}</Text>
            <View style={[styles.dot, d.done && styles.dotDone]}>
              <Text style={[styles.mark, !d.done && styles.markStar]}>{d.done ? '✓' : i === 6 ? '★' : ''}</Text>
            </View>
          </View>
        ))}
      </View>
      <Text style={styles.progress}>
        {done === 7 ? 'A perfect week!' : `${done} of 7 days towards your perfect week.`}
      </Text>
      <View style={styles.xpRow}>
        <Text style={styles.xp}>{xp} of {goal} XP this week{xp >= goal ? ' · Goal reached' : ''}</Text>
        <Text style={styles.total}>{totalXp(events)} XP in total</Text>
      </View>
      <View accessibilityRole="progressbar" accessibilityLabel="Weekly goal"
        accessibilityValue={{ min: 0, max: goal, now: Math.min(xp, goal) }} style={styles.track}>
        <View style={[styles.fill, { width: `${Math.min(100, Math.round((xp / goal) * 100))}%` }]} />
      </View>
      {events.length === 0 && <Text style={styles.total}>Finish a study session, deadline, group task or quiz to earn XP.</Text>}
      {earned.length > 0 && (
        <View style={styles.badges}>
          {earned.map((name) => (
            <View key={name} style={styles.badge}><Text style={styles.badgeText}>{name}</Text></View>
          ))}
        </View>
      )}
      <Text style={styles.quote}>“{quote}”</Text>
    </View>
  );
}

function makeStyles(colors: Colors) {
  return StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 18, padding: 12, gap: 8, boxShadow: colors.shadow },
  hero: { alignItems: 'center' },
  number: { fontSize: 24, lineHeight: 28, fontWeight: '900', color: colors.flame.text },
  caption: { fontSize: 13, fontWeight: '800', color: colors.flame.text },
  week: { flexDirection: 'row', justifyContent: 'space-between' },
  day: { alignItems: 'center', gap: 4 },
  label: { color: colors.muted, fontWeight: '700', fontSize: 11 },
  labelToday: { color: colors.flame.text },
  dot: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  dotDone: { backgroundColor: colors.flame.outer },
  mark: { color: colors.flame.number, fontWeight: '900', fontSize: 12 },
  markStar: { color: colors.ink },
  progress: { textAlign: 'center', color: colors.ink, fontWeight: '700', fontSize: 12 },
  xpRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 6 },
  xp: { color: colors.ink, fontWeight: '700', fontSize: 12 },
  total: { color: colors.muted, fontSize: 12 },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.cream, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: colors.accent },
  badges: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 },
  badge: { backgroundColor: colors.chips[1].bg, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { color: colors.chips[1].fg, fontWeight: '700', fontSize: 11 },
  quote: { textAlign: 'center', color: colors.muted, fontStyle: 'italic', fontSize: 12 },
});
}
