import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Switch, Text, useWindowDimensions, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { useSubmit } from '../components/Busy';
import { Field } from '../components/Form';
import { avatarPath, avatarType, MAX_AVATAR_BYTES, validateAvatar } from '../lib/avatar';
import { loadAvatarUrl } from '../lib/avatar-url';
import { initials } from '../lib/design';
import { canPush, disablePush, enablePush, isPushOn } from '../lib/push';
import { badgeBoard, currentStreak, DEFAULT_WEEKLY_GOAL, MAX_WEEKLY_GOAL, MIN_WEEKLY_GOAL, totalXp, weekXp, XpEvent } from '../lib/rewards';
import { useTheme } from '../lib/ThemeProvider';
import type { Colors } from '../lib/theme';
import { COURSE_COLUMNS, Course } from '../lib/types';
import { supabase } from '../lib/supabase';

type ProfileTab = 'overview' | 'settings';

function tabFromHash(): ProfileTab {
  return typeof location !== 'undefined' && location.hash === '#settings' ? 'settings' : 'overview';
}

function setHash(tab: ProfileTab) {
  if (typeof location === 'undefined') return;
  const next = tab === 'settings' ? '#settings' : '';
  if (location.hash !== next) history.replaceState(null, '', `${location.pathname}${location.search}${next}`);
}

// FR-6.5: name only. Email change is out of v1.
export default function ProfileScreen({ email, onPhoto }: {
  email: string;
  onPhoto?: () => void;
}) {
  const { colors: c, mode, setMode } = useTheme();
  const styles = makeStyles(c);
  const { width } = useWindowDimensions();
  const phone = width < 720;
  const narrow = width < 1000;
  const [tab, setTab] = useState<ProfileTab>(tabFromHash);
  const [name, setName] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [courses, setCourses] = useState<Course[]>([]);
  const [events, setEvents] = useState<XpEvent[] | null>(null);
  const [rewardsOn, setRewardsOn] = useState(true);
  const [goal, setGoal] = useState(DEFAULT_WEEKLY_GOAL);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sync = () => setTab(tabFromHash());
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setName(data.user?.user_metadata?.name ?? ''));
    loadAvatarUrl().then(setPhoto).catch(() => {});
    Promise.all([
      supabase.from('courses').select(COURSE_COLUMNS),
      supabase.from('xp_events').select('kind, points, created_at').order('created_at', { ascending: false }),
      supabase.from('reward_settings').select('enabled, weekly_goal').maybeSingle(),
    ]).then(([courseRows, xpRows, rewardRows]) => {
      setCourses((courseRows.data ?? []) as Course[]);
      setEvents(xpRows.error ? null : (xpRows.data ?? []) as XpEvent[]);
      if (!rewardRows.error) {
        setRewardsOn(rewardRows.data?.enabled ?? true);
        setGoal(rewardRows.data?.weekly_goal ?? DEFAULT_WEEKLY_GOAL);
      }
      setLoaded(true);
    });
  }, []);

  const [saving, submitSave] = useSubmit();
  const [picking, submitPhoto] = useSubmit();

  function openTab(next: ProfileTab) {
    setTab(next);
    setHash(next);
  }

  async function save() {
    if (!name.trim()) return setMessage('Name cannot be empty.');
    const { error } = await supabase.auth.updateUser({ data: { name: name.trim() } });
    setMessage(error ? error.message : 'Saved.');
    if (!error) onPhoto?.();
  }

  async function editImage() {
    setMessage(null);
    const picked = await DocumentPicker.getDocumentAsync({
      type: ['image/jpeg', 'image/png', 'image/webp'],
      copyToCacheDirectory: true,
    });
    if (picked.canceled) return;
    const asset = picked.assets[0];
    const bad = validateAvatar(asset.name, asset.size);
    if (bad) return setMessage(bad);
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return setMessage('You are logged out.');
    const blob = await (await fetch(asset.uri)).blob();
    if (blob.size > MAX_AVATAR_BYTES) return setMessage('The image is larger than 2 MB.');
    const path = avatarPath(auth.user.id);
    const up = await supabase.storage.from('avatars').upload(path, blob, {
      contentType: avatarType(asset.name)!,
      upsert: true,
    });
    if (up.error) return setMessage(up.error.message);
    const saved = await supabase.from('profiles').update({ avatar_path: path }).eq('id', auth.user.id);
    if (saved.error) return setMessage(saved.error.message);
    setPhoto(await loadAvatarUrl());
    onPhoto?.();
    setMessage('Saved.');
  }

  async function logOut() {
    // Before signing out: removing the phone needs the session. It never blocks logging out.
    await disablePush().catch(() => {});
    await supabase.auth.signOut();
  }

  const liveCourses = courses.filter((course) => !course.archived);
  const showRewards = rewardsOn && events !== null;
  const week = events ? weekXp(events) : 0;
  const left = Math.max(0, goal - week);
  const progress = goal > 0 ? Math.min(100, Math.round((week / goal) * 100)) : 0;
  const streak = events ? currentStreak(events) : 0;
  const fresh = loaded && liveCourses.length === 0 && (!showRewards || !events || events.length === 0);

  return (
    <View style={styles.page}>
      <View style={styles.banner}>
        <View style={[styles.circle, styles.circleYellow, { backgroundColor: c.tint.yellow }]} />
        <View style={[styles.circle, styles.circleBlue, { backgroundColor: c.tint.blue }]} />
        <View style={[styles.circle, styles.circleInk, { backgroundColor: c.side.bg }]} />
      </View>
      <View style={[styles.identity, phone && styles.identityPhone]}>
        <View style={styles.avatarWrap}>
          <View style={styles.avatar}>
            {photo
              ? <Image source={{ uri: photo }} style={styles.avatarImage} accessibilityLabel="Profile photo" />
              : <Text style={styles.avatarText}>{initials(name, email)}</Text>}
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Edit image" style={[styles.camera, picking && styles.disabled]}
            disabled={picking} onPress={() => submitPhoto(editImage)}>
            <View style={styles.cameraBody} />
            <View style={styles.cameraLens} />
          </Pressable>
        </View>
        <View style={styles.who}>
          <Text accessibilityRole="header" style={styles.name}>{name.trim() || email}</Text>
          <Text style={styles.meta}>{email}</Text>
          {showRewards && events && (
            <Text style={styles.meta}>
              {totalXp(events)} XP · {streak === 0 ? 'No streak yet' : `${streak}-day streak`}
            </Text>
          )}
        </View>
      </View>
      {message && tab === 'overview' && <Text style={styles.meta}>{message}</Text>}
      <View accessibilityRole="tablist" style={styles.tabs}>
        {(['overview', 'settings'] as const).map((id) => {
          const on = tab === id;
          return (
            <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: on }}
              onPress={() => openTab(id)} style={[styles.tab, on && styles.tabOn]}>
              <Text style={[styles.tabText, on && styles.tabTextOn]}>{id === 'overview' ? 'Overview' : 'Settings'}</Text>
            </Pressable>
          );
        })}
      </View>

      {tab === 'overview' ? (
        <View style={styles.stack}>
          {fresh ? (
            <View style={styles.card}>
              <Text style={styles.section}>Nothing here yet</Text>
              <Text style={styles.meta}>Your courses and badges will show up here once you start studying.</Text>
            </View>
          ) : (
            <>
              {showRewards && events && (
                <View style={styles.card}>
                  <Text accessibilityRole="header" style={styles.section}>Weekly goal</Text>
                  <Text style={styles.goalLine}>{week} of {goal} XP this week</Text>
                  <View accessibilityRole="progressbar" accessibilityLabel="Weekly goal"
                    accessibilityValue={{ min: 0, max: goal, now: Math.min(week, goal) }} style={styles.track}>
                    <View style={[styles.fill, { width: `${progress}%` }]} />
                  </View>
                  <Text style={styles.meta}>{week >= goal ? 'Weekly goal reached.' : `${left} XP left`}</Text>
                </View>
              )}
              {showRewards && events && (
                <View style={styles.card}>
                  <Text accessibilityRole="header" style={styles.section}>Badges</Text>
                  <View style={styles.badges}>
                    {badgeBoard(events).map((badge) => (
                      <View key={badge.name} style={[styles.badge, badge.earned ? { backgroundColor: c.chips[1].bg } : styles.badgeLocked]}>
                        <Text style={[styles.badgeText, { color: badge.earned ? c.chips[1].fg : c.muted }]}>{badge.name}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}
              {liveCourses.length > 0 && (
                <View style={styles.card}>
                  <Text accessibilityRole="header" style={styles.section}>Courses</Text>
                  {liveCourses.map((course) => (
                    <Text key={course.id} style={styles.courseLine}>{course.code} · {course.name}</Text>
                  ))}
                </View>
              )}
            </>
          )}
        </View>
      ) : (
        <View style={[styles.split, narrow && styles.splitNarrow]}>
          <View style={styles.grow}>
            <View style={styles.card}>
              <Text accessibilityRole="header" style={styles.section}>Account</Text>
              <Text style={styles.meta}>{email}</Text>
              <Text style={styles.meta}>Email cannot be changed.</Text>
              <View style={[styles.nameRow, phone && styles.nameRowPhone]}>
                <Field label="Name" placeholder="Your name" value={name} onChangeText={setName} style={styles.grow} />
                <Pressable accessibilityRole="button" style={[styles.button, phone && styles.buttonPhone, saving && styles.disabled]}
                  disabled={saving} onPress={() => submitSave(save)}>
                  <Text style={styles.buttonText}>{saving ? 'Saving…' : 'Save'}</Text>
                </Pressable>
              </View>
              {message && <Text style={styles.meta}>{message}</Text>}
            </View>
            <RewardSettings onSaved={(enabled, nextGoal) => { setRewardsOn(enabled); if (nextGoal !== undefined) setGoal(nextGoal); }} />
            <View style={styles.card}>
              <Text accessibilityRole="header" style={styles.section}>App</Text>
              <View style={styles.row}>
                <Text style={styles.label}>Dark mode</Text>
                <Switch accessibilityLabel="Dark mode" value={mode === 'dark'} onValueChange={(on) => setMode(on ? 'dark' : 'light')} />
              </View>
              <Pressable accessibilityRole="button" style={styles.logout} onPress={logOut}>
                <Text style={styles.link}>Log out</Text>
              </Pressable>
            </View>
          </View>
          <View style={styles.grow}>
            <NotificationSettings />
          </View>
        </View>
      )}
    </View>
  );
}

const ALERTS = [
  ['deadline', 'Deadline within 24 hours'],
  ['exam_soon', 'Exam in the next 3 days'],
  ['missed_session', 'Unfinished study session'],
  ['behind', 'Falling behind'],
  ['task_assigned', 'Group task assigned to you'],
  ['document_ready', 'Lecture summary ready'],
] as const;
type AlertKey = (typeof ALERTS)[number][0];

const ALERT_GROUPS: { title: string; keys: AlertKey[] }[] = [
  { title: 'Deadlines', keys: ['deadline', 'exam_soon'] },
  { title: 'Study', keys: ['missed_session', 'behind', 'document_ready'] },
  { title: 'Groups', keys: ['task_assigned'] },
];

function NotificationSettings() {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  const [settings, setSettings] = useState<Partial<Record<AlertKey, boolean>> | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, submit] = useSubmit();

  useEffect(() => {
    supabase.from('notification_settings').select(ALERTS.map(([key]) => key).join(', ')).maybeSingle()
      .then(({ data, error }) => {
        if (error) return setMessage('Could not load your notification settings.');
        setSettings((data ?? {}) as Partial<Record<AlertKey, boolean>>);
      });
  }, []);

  async function save(key: AlertKey, on: boolean) {
    const { data: auth } = await supabase.auth.getUser();
    const { error } = await supabase.from('notification_settings').upsert({ user_id: auth.user?.id, [key]: on });
    if (error) return setMessage(error.message);
    setSettings((s) => ({ ...s, [key]: on }));
    setMessage('Saved.');
  }

  const labelOf = (key: AlertKey) => ALERTS.find(([id]) => id === key)![1];

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.section}>Notifications</Text>
      {settings && ALERT_GROUPS.map((group) => (
        <View key={group.title} style={styles.group}>
          <Text style={styles.groupTitle}>{group.title}</Text>
          {group.keys.map((key) => (
            <View key={key} style={styles.row}>
              <Text style={styles.label}>{labelOf(key)}</Text>
              <Switch accessibilityLabel={labelOf(key)} value={settings[key] ?? true} disabled={saving}
                onValueChange={(on) => submit(() => save(key, on))} />
            </View>
          ))}
        </View>
      ))}
      {message && <Text style={styles.meta}>{message}</Text>}
      {canPush && <PhoneNotifications />}
    </View>
  );
}

function PhoneNotifications() {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  const [on, setOn] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, submit] = useSubmit();

  useEffect(() => {
    isPushOn().then(setOn).catch(() => {});
  }, []);

  async function change(next: boolean) {
    const problem = next ? await enablePush() : await disablePush();
    setMessage(problem);
    if (!problem) setOn(next);
  }

  return (
    <View style={styles.group}>
      <Text style={styles.groupTitle}>Phone</Text>
      <View style={styles.row}>
        <Text style={styles.label}>Phone notifications</Text>
        <Switch accessibilityLabel="Phone notifications" value={on} disabled={saving}
          onValueChange={(next) => submit(() => change(next))} />
      </View>
      <Text style={styles.meta}>Reminders when the app is closed, without course names or titles.</Text>
      {message && <Text style={styles.meta}>{message}</Text>}
    </View>
  );
}

function RewardSettings({ onSaved }: { onSaved: (enabled: boolean, goal?: number) => void }) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  const [settings, setSettings] = useState<{ enabled: boolean; goal: string } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, submit] = useSubmit();

  useEffect(() => {
    supabase.from('reward_settings').select('enabled, weekly_goal').maybeSingle().then(({ data, error }) => {
      if (error) return setMessage('Could not load your reward settings.');
      setSettings({ enabled: data?.enabled ?? true, goal: String(data?.weekly_goal ?? DEFAULT_WEEKLY_GOAL) });
    });
  }, []);

  async function save(change: { enabled?: boolean; weekly_goal?: number }) {
    const { data: auth } = await supabase.auth.getUser();
    const { error } = await supabase.from('reward_settings').upsert({ user_id: auth.user?.id, ...change });
    if (error) return setMessage(error.message);
    if (change.enabled !== undefined) setSettings((s) => s && { ...s, enabled: change.enabled! });
    onSaved(change.enabled ?? settings?.enabled ?? true, change.weekly_goal);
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
      <Text accessibilityRole="header" style={styles.section}>Study rewards</Text>
      {settings && (
        <>
          <View style={styles.row}>
            <Text style={styles.label}>Show XP, streaks and badges</Text>
            <Switch accessibilityLabel="Show XP, streaks and badges" value={settings.enabled} disabled={saving}
              onValueChange={(enabled) => submit(() => save({ enabled }))} />
          </View>
          {settings.enabled && (
            <>
              <View style={styles.nameRow}>
                <Field label="Weekly goal (XP)" keyboardType="number-pad" value={settings.goal} style={styles.grow}
                  onChangeText={(goal) => setSettings({ ...settings, goal })} />
                <Pressable accessibilityRole="button" style={[styles.button, saving && styles.disabled]}
                  disabled={saving} onPress={saveGoal}>
                  <Text style={styles.buttonText}>{saving ? 'Saving…' : 'Save goal'}</Text>
                </Pressable>
              </View>
              <Text style={styles.meta}>A whole number from {MIN_WEEKLY_GOAL} to {MAX_WEEKLY_GOAL}.</Text>
            </>
          )}
        </>
      )}
      {message && <Text style={styles.meta}>{message}</Text>}
    </View>
  );
}

function makeStyles(c: Colors) {
  return StyleSheet.create({
  page: { width: '100%', maxWidth: 1110, alignSelf: 'center', gap: 16 },
  banner: { height: 148, borderRadius: 28, backgroundColor: c.tint.pink, overflow: 'hidden' },
  circle: { position: 'absolute', borderRadius: 999 },
  circleYellow: { width: 92, height: 92, top: -18, right: 72 },
  circleBlue: { width: 64, height: 64, bottom: 18, right: 28 },
  circleInk: { width: 28, height: 28, top: 28, right: 168 },
  identity: { flexDirection: 'row', alignItems: 'flex-end', gap: 16, marginTop: -52, paddingHorizontal: 8 },
  identityPhone: { flexWrap: 'wrap' },
  avatarWrap: { width: 112, height: 112 },
  avatar: { width: 112, height: 112, borderRadius: 56, backgroundColor: c.card, borderWidth: 4, borderColor: c.cream, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatarImage: { width: 112, height: 112 },
  avatarText: { fontSize: 36, fontWeight: '800', color: c.ink },
  camera: { position: 'absolute', right: 0, bottom: 4, width: 36, height: 36, borderRadius: 18, backgroundColor: c.ink, alignItems: 'center', justifyContent: 'center' },
  cameraBody: { width: 16, height: 11, borderRadius: 3, borderWidth: 2, borderColor: c.cream },
  cameraLens: { position: 'absolute', width: 6, height: 6, borderRadius: 3, backgroundColor: c.cream },
  who: { flex: 1, gap: 4, paddingBottom: 8 },
  name: { fontSize: 28, fontWeight: '800', color: c.ink },
  meta: { color: c.muted },
  tabs: { flexDirection: 'row', gap: 8 },
  tab: { minHeight: 44, paddingHorizontal: 18, borderRadius: 999, justifyContent: 'center', backgroundColor: c.card },
  tabOn: { backgroundColor: c.ink },
  tabText: { color: c.ink, fontWeight: '700' },
  tabTextOn: { color: c.cream },
  stack: { gap: 16 },
  split: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  splitNarrow: { flexDirection: 'column' },
  grow: { flex: 1, gap: 16 },
  card: { backgroundColor: c.card, borderRadius: 24, padding: 20, gap: 12, boxShadow: c.shadow },
  section: { fontSize: 18, fontWeight: '800', color: c.ink },
  goalLine: { fontSize: 22, fontWeight: '800', color: c.ink },
  track: { height: 10, borderRadius: 999, backgroundColor: c.line, overflow: 'hidden' },
  fill: { height: 10, borderRadius: 999, backgroundColor: c.ink },
  courseLine: { color: c.ink, fontWeight: '700' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  badge: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  badgeLocked: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.line, backgroundColor: 'transparent' },
  badgeText: { fontWeight: '700' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, minHeight: 44 },
  label: { color: c.ink, fontWeight: '700', flexShrink: 1 },
  group: { gap: 4 },
  groupTitle: { color: c.muted, fontWeight: '700', marginTop: 6 },
  nameRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  nameRowPhone: { flexDirection: 'column', alignItems: 'stretch' },
  button: { backgroundColor: c.coral, borderRadius: 999, minHeight: 44, paddingHorizontal: 18, justifyContent: 'center', alignItems: 'center' },
  buttonPhone: { alignSelf: 'stretch' },
  buttonText: { color: c.onAccent, fontWeight: '700' },
  link: { color: c.accent, fontWeight: '700' },
  logout: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  disabled: { opacity: 0.6 },
  });
}
