import { useState } from 'react';
import { Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { supabase } from '../lib/supabase';
import CoursesScreen from './CoursesScreen';
import PlanScreen from './PlanScreen';
import UpcomingScreen from './UpcomingScreen';

type Tab = 'upcoming' | 'courses' | 'plan';

const LABELS: Record<Tab, string> = { upcoming: 'Upcoming', courses: 'Courses', plan: 'Plan' };

export default function HomeScreen({ email }: { email: string }) {
  const [tab, setTab] = useState<Tab>('upcoming');
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.email}>{email}</Text>
        <Pressable onPress={() => supabase.auth.signOut()}>
          <Text style={styles.link}>Log out</Text>
        </Pressable>
      </View>
      <View style={styles.tabs}>
        {(['upcoming', 'courses', 'plan'] as const).map((t) => (
          <Pressable key={t} style={[styles.tab, tab === t && styles.tabOn]} onPress={() => setTab(t)}>
            <Text style={tab === t && styles.tabOnText}>{LABELS[t]}</Text>
          </Pressable>
        ))}
      </View>
      {tab === 'upcoming' && <UpcomingScreen />}
      {tab === 'courses' && <CoursesScreen />}
      {tab === 'plan' && <PlanScreen />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  header: { flexDirection: 'row', justifyContent: 'space-between', padding: 16, paddingBottom: 0 },
  email: { color: '#666' },
  link: { color: '#2563eb' },
  tabs: { flexDirection: 'row', gap: 8, padding: 16, paddingBottom: 0 },
  tab: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, paddingHorizontal: 14, paddingVertical: 8 },
  tabOn: { backgroundColor: '#2563eb', borderColor: '#2563eb' },
  tabOnText: { color: '#fff' },
});
