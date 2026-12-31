import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSubmit } from '../components/Busy';
import { Field } from '../components/Form';
import { card, cardShadow, coral, ink, initials, muted, tap } from '../lib/design';
import { DEFAULT_WEEKLY_GOAL, MAX_WEEKLY_GOAL, MIN_WEEKLY_GOAL } from '../lib/rewards';
import { supabase } from '../lib/supabase';

// FR-6.5: name only. Email change is out of v1.
export default function ProfileScreen({ email }: { email: string }) {
  const [name, setName] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setName(data.user?.user_metadata?.name ?? ''));
  }, []);

  const [saving, submitSave] = useSubmit();

  async function save() {
    if (!name.trim()) return setMessage('Name cannot be empty.');
    const { error } = await supabase.auth.updateUser({ data: { name: name.trim() } });
    setMessage(error ? error.message : 'Saved.');
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.page}>
      <View style={styles.card}>
        <View style={styles.photo}><Text style={styles.photoText}>{initials(name, email)}</Text></View>
        <Text accessibilityRole="header" style={styles.title}>{name.trim() || email}</Text>
        <Text style={styles.meta}>{email}</Text>
        <Field label="Name" placeholder="Your name" value={name} onChangeText={setName} />
        <Pressable accessibilityRole="button" style={[styles.button, saving && { opacity: 0.6 }]} disabled={saving} onPress={() => submitSave(save)}>
          <Text style={styles.buttonText}>{saving ? 'Saving…' : 'Save'}</Text>
        </Pressable>
        {message && <Text style={styles.meta}>{message}</Text>}
        <Pressable accessibilityRole="button" style={tap} onPress={() => supabase.auth.signOut()}>
          <Text style={styles.link}>Log out</Text>
        </Pressable>
      </View>
      <RewardSettings />
    </ScrollView>
  );
}

// #116: rewards can be switched off. While off, nothing is shown and no points are recorded.
function RewardSettings() {
  const [settings, setSettings] = useState<{ enabled: boolean; goal: string } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, submit] = useSubmit();

  useEffect(() => {
    supabase.from('reward_settings').select('enabled, weekly_goal').maybeSingle().then(({ data, error }) => {
      // Without the saved values, do not offer controls that could overwrite them.
      if (error) return setMessage('Could not load your reward settings.');
      setSettings({ enabled: data?.enabled ?? true, goal: String(data?.weekly_goal ?? DEFAULT_WEEKLY_GOAL) });
    });
  }, []);

  async function save(change: { enabled?: boolean; weekly_goal?: number }) {
    const { data: auth } = await supabase.auth.getUser();
    const { error } = await supabase.from('reward_settings').upsert({ user_id: auth.user?.id, ...change });
    if (error) return setMessage(error.message);
    if (change.enabled !== undefined) setSettings((s) => s && { ...s, enabled: change.enabled! });
    setMessage('Saved.');
  }

  function saveGoal() {
    const goal = Number(settings?.goal);
    if (!Number.isInteger(goal) || goal < MIN_WEEKLY_GOAL || goal > MAX_WEEKLY_GOAL) {
      return setMessage(`The goal is a whole number from ${MIN_WEEKLY_GOAL} to ${MAX_WEEKLY_GOAL}.`);
    }
    submit(() => save({ weekly_goal: goal }));
  }

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>Study rewards</Text>
      {settings && (
        <>
          <View style={styles.row}>
            <Text style={styles.label}>Show XP, streaks and badges</Text>
            <Switch accessibilityLabel="Show XP, streaks and badges" value={settings.enabled} disabled={saving}
              onValueChange={(enabled) => submit(() => save({ enabled }))} />
          </View>
          {settings.enabled && (
            <>
              <Field label="Weekly goal (XP)" keyboardType="number-pad" value={settings.goal} style={styles.wide}
                onChangeText={(goal) => setSettings({ ...settings, goal })} />
              <Pressable accessibilityRole="button" style={[styles.button, saving && { opacity: 0.6 }]} disabled={saving} onPress={saveGoal}>
                <Text style={styles.buttonText}>{saving ? 'Saving…' : 'Save goal'}</Text>
              </Pressable>
            </>
          )}
        </>
      )}
      {message && <Text style={styles.meta}>{message}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  page: { gap: 16, paddingBottom: 24 },
  wide: { alignSelf: 'stretch' },
  row: { alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, minHeight: 44 },
  label: { color: ink, fontWeight: '700', flexShrink: 1 },
  card: { backgroundColor: card, borderRadius: 24, padding: 24, gap: 12, alignItems: 'center', boxShadow: cardShadow },
  photo: { width: 84, height: 84, borderRadius: 42, backgroundColor: '#f3d7c4', alignItems: 'center', justifyContent: 'center' },
  photoText: { fontSize: 28, fontWeight: '800', color: ink },
  title: { fontSize: 22, fontWeight: '800', color: ink },
  meta: { color: muted },
  input: { alignSelf: 'stretch', backgroundColor: '#f4f1ea', borderRadius: 16, padding: 14, fontSize: 16, color: ink },
  button: { alignSelf: 'stretch', backgroundColor: coral, borderRadius: 999, padding: 14, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '700' },
  link: { color: coral, fontWeight: '700', marginTop: 8 },
});
