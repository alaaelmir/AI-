import { useEffect, useState } from 'react';
import { Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { tap } from '../lib/design';
import { useTheme } from '../lib/ThemeProvider';
import type { Colors } from '../lib/theme';
import { offlineCache } from '../lib/offline';
import type { SavedLecture } from '../lib/offline-cache';

// #121: read-only view of the lectures saved on this device.
export default function OfflineScreen({ offline, onBack }: { offline: boolean; onBack?: () => void }) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  const [lectures, setLectures] = useState<SavedLecture[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = lectures?.find((l) => l.id === openId);

  useEffect(() => { offlineCache.list().then(setLectures); }, []);

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.pad}>
        <View accessibilityRole="alert" style={styles.notice}>
          <Text style={styles.noticeText}>
            {offline ? 'You are offline.' : 'Could not reach the server.'} Saved lectures are read-only.
          </Text>
        </View>
        {(open || onBack) && (
          <Pressable accessibilityRole="button" style={tap} onPress={() => (open ? setOpenId(null) : onBack?.())}>
            <Text style={styles.link}>‹ Back</Text>
          </Pressable>
        )}
        {open ? (
          <>
            <Text accessibilityRole="header" style={styles.title}>{open.title}</Text>
            {open.page_count != null && <Text style={styles.meta}>{open.page_count} page(s)</Text>}
            <Text accessibilityRole="header" style={styles.heading}>Summary</Text>
            <Text style={styles.body}>{open.summary}</Text>
            <Text accessibilityRole="header" style={styles.heading}>Flashcards</Text>
            {open.flashcards.length === 0 && <Text style={styles.meta}>No flashcards saved for this lecture.</Text>}
            {open.flashcards.map((c) => (
              <View key={c.id} style={styles.card}>
                <Text style={styles.cardTitle}>{c.front}</Text>
                <Text style={styles.body}>{c.back}</Text>
              </View>
            ))}
          </>
        ) : (
          <>
            <Text accessibilityRole="header" style={styles.title}>Saved lectures</Text>
            {lectures?.length === 0 && (
              <Text style={styles.meta}>Nothing saved yet. Open a lecture while online to keep a copy here.</Text>
            )}
            {lectures?.map((l) => (
              <Pressable key={l.id} accessibilityRole="button" style={styles.card} onPress={() => setOpenId(l.id)}>
                <Text style={styles.cardTitle}>{l.title}</Text>
                <Text style={styles.meta}>{l.flashcards.length} flashcard(s)</Text>
              </Pressable>
            ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function makeStyles(c: Colors) {
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: c.cream },
  pad: { padding: 20, gap: 10 },
  notice: { backgroundColor: c.warm, borderRadius: 14, padding: 14 },
  noticeText: { color: c.danger, fontWeight: '700' },
  title: { fontSize: 24, fontWeight: '800', color: c.ink },
  heading: { fontSize: 18, fontWeight: '800', color: c.ink, marginTop: 12 },
  card: { backgroundColor: c.card, borderRadius: 18, padding: 14, gap: 6, boxShadow: c.shadow },
  cardTitle: { fontWeight: '800', color: c.ink },
  body: { color: c.ink },
  meta: { color: c.muted },
  link: { color: c.coral, fontWeight: '700' },
  });
}
