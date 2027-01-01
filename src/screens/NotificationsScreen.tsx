import { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { tap } from '../lib/design';
import { useTheme } from '../lib/ThemeProvider';
import type { Colors } from '../lib/theme';
import { Loading, useFirstLoad } from '../components/Busy';
import { supabase } from '../lib/supabase';
import { AppNotification } from '../lib/types';

function toneOf(c: Colors): Record<AppNotification['type'], { bg: string; fg: string; mark: string }> {
  return {
    DEADLINE: { ...c.chips[0], mark: '!' },
    TASK_ASSIGNED: { ...c.chips[1], mark: 'T' },
    DOCUMENT_READY: { ...c.chips[2], mark: 'L' },
    EXAM_SOON: { ...c.chips[0], mark: 'E' },
    MISSED_SESSION: { ...c.chips[1], mark: 'S' },
    BEHIND: { ...c.chips[0], mark: '!' },
  };
}

// Where each alert type leads (issue #62): the tab that lists the related item.
type Dest = 'upcoming' | 'plan' | 'groups' | 'documents';
const DEST: Record<AppNotification['type'], Dest> = {
  DEADLINE: 'upcoming',
  TASK_ASSIGNED: 'groups',
  DOCUMENT_READY: 'documents',
  EXAM_SOON: 'upcoming',
  MISSED_SESSION: 'plan',
  BEHIND: 'plan',
};

export default function NotificationsScreen({ onChanged, onOpen }: { onChanged: () => void; onOpen: (tab: Dest) => void }) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  const TONE = toneOf(c);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('notifications')
      .select('id, type, message, state, created_at')
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) setError(error.message);
    else setItems((data ?? []) as AppNotification[]);
  }, []);

  const loaded = useFirstLoad(load);

  async function markRead(n: AppNotification) {
    if (n.state === 'READ') return;
    setItems((cur) => cur.map((x) => (x.id === n.id ? { ...x, state: 'READ' } : x)));
    const { error } = await supabase.from('notifications').update({ state: 'READ' }).eq('id', n.id);
    if (error) { setError(error.message); load(); }
    onChanged();
  }

  async function markAllRead() {
    const { error } = await supabase.from('notifications').update({ state: 'READ' }).eq('state', 'UNREAD');
    if (error) setError(error.message);
    await load();
    onChanged();
  }

  const unread = items.filter((n) => n.state === 'UNREAD').length;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.meta}>{unread} unread</Text>
        {unread > 0 && (
          <Pressable accessibilityRole="button" style={tap} onPress={markAllRead}><Text style={styles.link}>Mark all read</Text></Pressable>
        )}
      </View>
      {error && <Text style={styles.error}>{error}</Text>}
      <FlatList
        data={items}
        keyExtractor={(n) => n.id}
        ListEmptyComponent={loaded ? <Text style={styles.empty}>No notifications yet.</Text> : <Loading />}
        renderItem={({ item }) => {
          const tone = TONE[item.type];
          return (
            <Pressable accessibilityRole="button" accessibilityLabel={`${item.state === 'UNREAD' ? 'Unread. ' : ''}${item.message}`}
              style={[styles.row, item.state === 'UNREAD' && { backgroundColor: tone.bg }]}
              onPress={() => { markRead(item); onOpen(DEST[item.type]); }}>
              <View style={[styles.badge, { backgroundColor: item.state === 'UNREAD' ? c.card : tone.bg }]}>
                <Text style={[styles.badgeText, { color: tone.fg }]}>{tone.mark}</Text>
              </View>
              <View style={{ flex: 1 }}>
                {item.state === 'UNREAD' && <Text style={[styles.newTag, { color: tone.fg }]}>NEW</Text>}
                <Text style={[styles.message, item.state === 'UNREAD' && styles.bold]}>{item.message}</Text>
                <Text style={styles.meta}>{new Date(item.created_at).toLocaleString()}</Text>
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

function makeStyles(c: Colors) {
  return StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 },
  meta: { color: c.muted },
  link: { color: c.coral, fontWeight: '700' },
  error: { color: c.danger },
  empty: { color: c.muted, textAlign: 'center', marginTop: 24, backgroundColor: c.card, borderRadius: 18, padding: 24 },
  row: {
    flexDirection: 'row', gap: 12, alignItems: 'center',
    backgroundColor: c.card, borderRadius: 18, padding: 14, marginBottom: 10, boxShadow: c.shadow,
  },
  badge: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontWeight: '800' },
  message: { color: c.ink, fontWeight: '600' },
  bold: { fontWeight: '800' },
  newTag: { fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  });
}
