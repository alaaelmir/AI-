import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { supabase } from '../lib/supabase';
import { AppNotification } from '../lib/types';

const ICON: Record<AppNotification['type'], string> = { DEADLINE: '⏰', TASK_ASSIGNED: '📌', DOCUMENT_READY: '📄' };

export default function NotificationsScreen({ onChanged }: { onChanged: () => void }) {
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

  useEffect(() => { load(); }, [load]);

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
          <Pressable onPress={markAllRead}><Text style={styles.link}>Mark all read</Text></Pressable>
        )}
      </View>
      {error && <Text style={styles.error}>{error}</Text>}
      <FlatList
        data={items}
        keyExtractor={(n) => n.id}
        ListEmptyComponent={<Text style={styles.empty}>No notifications yet.</Text>}
        renderItem={({ item }) => (
          <Pressable style={[styles.row, item.state === 'UNREAD' && styles.unread]} onPress={() => markRead(item)}>
            <Text style={styles.icon}>{ICON[item.type]}</Text>
            <View style={{ flex: 1 }}>
              <Text style={item.state === 'UNREAD' && styles.bold}>{item.message}</Text>
              <Text style={styles.meta}>{new Date(item.created_at).toLocaleString()}</Text>
            </View>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  header: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  meta: { color: '#666' },
  link: { color: '#2563eb' },
  error: { color: '#b00020' },
  empty: { color: '#666', textAlign: 'center', marginTop: 24 },
  row: { flexDirection: 'row', gap: 10, paddingVertical: 10, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: '#eee' },
  unread: { backgroundColor: '#eaf1ff' },
  bold: { fontWeight: '700' },
  icon: { fontSize: 18 },
});
