import { useCallback, useEffect, useState } from 'react';
import { Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { supabase } from '../lib/supabase';
import CoursesScreen from './CoursesScreen';
import DashboardScreen from './DashboardScreen';
import DocumentsScreen from './DocumentsScreen';
import GroupsScreen from './GroupsScreen';
import NotificationsScreen from './NotificationsScreen';
import PlanScreen from './PlanScreen';
import ProfileScreen from './ProfileScreen';
import UpcomingScreen from './UpcomingScreen';

type Tab = 'dashboard' | 'upcoming' | 'courses' | 'plan' | 'documents' | 'groups' | 'notifications' | 'profile';

const LABELS: Record<Tab, string> = {
  dashboard: 'Dashboard', upcoming: 'Upcoming', courses: 'Courses', plan: 'Plan', documents: 'Lectures', groups: 'Groups', notifications: 'Alerts', profile: 'Profile',
};

export default function HomeScreen({ email }: { email: string }) {
  const [tab, setTab] = useState<Tab>('dashboard');
  const [unread, setUnread] = useState(0);

  const refreshUnread = useCallback(async () => {
    const { count } = await supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('state', 'UNREAD');
    setUnread(count ?? 0);
  }, []);

  // Polling keeps the badge fresh without a websocket; 30 s is plenty for reminders.
  useEffect(() => {
    refreshUnread();
    const t = setInterval(refreshUnread, 30_000);
    return () => clearInterval(t);
  }, [refreshUnread]);
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.tabs}>
        {(Object.keys(LABELS) as Tab[]).map((t) => (
          <Pressable key={t} style={[styles.tab, tab === t && styles.tabOn]} onPress={() => setTab(t)}>
            <Text style={tab === t && styles.tabOnText}>
              {LABELS[t]}{t === 'notifications' && unread > 0 ? ` (${unread})` : ''}
            </Text>
          </Pressable>
        ))}
      </View>
      {tab === 'dashboard' && <DashboardScreen />}
      {tab === 'upcoming' && <UpcomingScreen />}
      {tab === 'courses' && <CoursesScreen />}
      {tab === 'plan' && <PlanScreen />}
      {tab === 'documents' && <DocumentsScreen />}
      {tab === 'groups' && <GroupsScreen />}
      {tab === 'notifications' && <NotificationsScreen onChanged={refreshUnread} />}
      {tab === 'profile' && <ProfileScreen email={email} />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 16, paddingBottom: 0 },
  tab: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  tabOn: { backgroundColor: '#2563eb', borderColor: '#2563eb' },
  tabOnText: { color: '#fff' },
});
