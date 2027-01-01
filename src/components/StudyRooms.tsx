import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import { elapsedMs, formatClock, stateAt, validConfig } from '../lib/focus';
import { clockOffset, Room, ROOM_COLUMNS, roomRun } from '../lib/rooms';
import { supabase } from '../lib/supabase';
import { Loading, useFirstLoad } from './Busy';
import { ErrorNotice, Field, FoldingForm } from './Form';

const LOAD_FAILED = 'Could not load. Check your connection and try again.';

function Button({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  return (
    <Pressable accessibilityRole="button" style={[styles.button, disabled && styles.disabled]} onPress={onPress} disabled={disabled}>
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

// Shared study rooms (#123, ADR 0019).
export default function StudyRooms() {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [meId, setMeId] = useState('');
  const [rooms, setRooms] = useState<Room[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [u, r] = await Promise.all([
      supabase.auth.getUser(),
      supabase.from('study_rooms').select(ROOM_COLUMNS).order('created_at', { ascending: false }),
    ]);
    if (r.error) return setError(LOAD_FAILED);
    setError(null);
    setMeId(u.data.user?.id ?? '');
    setRooms(r.data as Room[]);
  }, []);
  const loaded = useFirstLoad(load);

  async function create() {
    if (!name.trim()) return setError('Enter a room name.');
    const { error } = await supabase.from('study_rooms').insert({ name: name.trim() });
    if (error) return setError('Could not create the room.');
    setName('');
    setFormOpen(false);
    load();
  }

  if (openId) return <RoomView id={openId} meId={meId} onBack={() => { setOpenId(null); load(); }} />;

  return (
    <ScrollView contentContainerStyle={styles.list}>
      <FoldingForm open={formOpen || (loaded && rooms.length === 0)} onToggle={setFormOpen} openLabel="New room" title="New study room">
        <Field label="Room name" placeholder="e.g. Exam night" value={name} onChangeText={setName} maxLength={100} />
        <Button label="Create room" onPress={create} />
      </FoldingForm>
      {error && <ErrorNotice message={error} onRetry={load} />}
      {!loaded && <Loading />}
      {rooms.map((r) => (
        <Pressable key={r.id} accessibilityRole="button" style={styles.card} onPress={() => setOpenId(r.id)}>
          <Text style={styles.title}>{r.name}</Text>
          <Text style={styles.meta}>{r.started_at ? 'Timer started' : 'No timer running'}{r.owner_id === meId ? ' · you own this' : ''}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

type Goal = { id: string; text: string; done: boolean };
type Member = { user_id: string; name: string };

function RoomView({ id, meId, onBack }: { id: string; meId: string; onBack: () => void }) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [room, setRoom] = useState<Room | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [focus, setFocus] = useState('25');
  const [rest, setRest] = useState('5');
  const [rounds, setRounds] = useState('4');
  const [email, setEmail] = useState('');
  const [goal, setGoal] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const load = useCallback(async () => {
    const [r, m, g] = await Promise.all([
      supabase.from('study_rooms').select(ROOM_COLUMNS).eq('id', id).maybeSingle(),
      supabase.from('study_room_members').select('user_id').eq('room_id', id).order('added_at'),
      supabase.from('study_room_goals').select('id, text, done').eq('room_id', id).order('created_at'),
    ]);
    if (r.error || m.error || g.error) return setError(LOAD_FAILED);
    // Deleted, or I was removed.
    if (!r.data) return onBack();
    const ids = m.data.map((x) => x.user_id);
    const p = await supabase.from('profiles').select('id, name, email').in('id', ids);
    setRoom(r.data as Room);
    setGoals(g.data);
    setMembers(ids.map((user_id) => {
      const profile = p.data?.find((x) => x.id === user_id);
      return { user_id, name: profile?.name || profile?.email || 'Member' };
    }));
  }, [id, onBack]);

  useEffect(() => {
    const sentAt = Date.now();
    supabase.rpc('server_time').then(({ data }) => { if (data) setOffset(clockOffset(data as string, sentAt, Date.now())); });
  }, []);

  // Realtime tells us to reload; the slow poll covers a dropped connection.
  useEffect(() => {
    load();
    const channel = supabase.channel(`room:${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'study_rooms', filter: `id=eq.${id}` }, () => load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'study_room_members' }, () => load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'study_room_goals' }, () => load())
      .subscribe();
    const poll = setInterval(load, 10_000);
    return () => { clearInterval(poll); supabase.removeChannel(channel); };
    // onBack is new on every render; reloading for it would resubscribe constantly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  async function run(request: PromiseLike<{ error: { message: string } | null }>, failure: string) {
    setError(null);
    const { error } = await request;
    if (error) setError(error.message.includes('UserNotFound') ? 'No account uses that email.' : failure);
    await load();
    return !error;
  }
  const control = (action: 'start' | 'pause' | 'resume' | 'stop') => {
    const config = { focusMin: Number(focus), breakMin: Number(rest), rounds: Number(rounds) };
    if (action === 'start' && !validConfig(config)) return setError('Focus is 1 to 180 minutes, break 0 to 60, and 1 to 12 rounds.');
    run(supabase.rpc('control_room_timer', {
      p_room: id, p_action: action,
      ...(action === 'start' ? { p_focus: config.focusMin, p_break: config.breakMin, p_rounds: config.rounds } : {}),
    }), 'Could not change the timer.');
  };

  if (!room) return (
    <View style={styles.list}>
      <Button label="Back to rooms" onPress={onBack} />
      {error ? <ErrorNotice message={error} onRetry={load} /> : <Loading />}
    </View>
  );

  const owner = room.owner_id === meId;
  const timer = roomRun(room);
  const state = timer && stateAt(timer.config, elapsedMs(timer, now + offset));
  const running = state !== null && state.phase !== 'done';

  return (
    <ScrollView contentContainerStyle={styles.list}>
      <Pressable accessibilityRole="button" style={styles.plain} onPress={onBack}><Text style={styles.link}>‹ Rooms</Text></Pressable>
      <Text accessibilityRole="header" style={styles.title}>{room.name}</Text>

      <View style={[styles.card, styles.center]}>
        {state && timer ? (
          <>
            <Text accessibilityLiveRegion="polite" style={styles.title}>
              {state.phase === 'done' ? 'Finished' : `${state.phase === 'focus' ? 'Focus' : 'Break'}, round ${state.round} of ${room.rounds}`}
              {timer.pausedAt !== null ? ' (paused)' : ''}
            </Text>
            <Text accessibilityRole="timer" style={styles.clock}>{formatClock(state.remainingMs)}</Text>
          </>
        ) : <Text style={styles.meta}>No timer running. Anyone here can start one for everyone.</Text>}
        {running ? (
          <View style={styles.row}>
            <Button label={timer!.pausedAt === null ? 'Pause' : 'Resume'} onPress={() => control(timer!.pausedAt === null ? 'pause' : 'resume')} />
            <Button label="Stop" onPress={() => control('stop')} />
          </View>
        ) : (
          <>
            <View style={styles.row}>
              <Field label="Focus (min)" value={focus} onChangeText={setFocus} keyboardType="number-pad" style={styles.number} />
              <Field label="Break (min)" value={rest} onChangeText={setRest} keyboardType="number-pad" style={styles.number} />
              <Field label="Rounds" value={rounds} onChangeText={setRounds} keyboardType="number-pad" style={styles.number} />
            </View>
            <Button label="Start for everyone" onPress={() => control('start')} />
          </>
        )}
      </View>

      {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}

      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.title}>Goals</Text>
        {goals.length === 0 && <Text style={styles.meta}>No goals yet.</Text>}
        {goals.map((g) => (
          <View key={g.id} style={styles.line}>
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: g.done }} style={[styles.plain, styles.grow]}
              onPress={() => run(supabase.from('study_room_goals').update({ done: !g.done }).eq('id', g.id), 'Could not update the goal.')}>
              <Text style={[styles.text, g.done && styles.done]}>{g.done ? '☑' : '☐'} {g.text}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Remove goal ${g.text}`} style={styles.plain}
              onPress={() => run(supabase.from('study_room_goals').delete().eq('id', g.id), 'Could not remove the goal.')}>
              <Text style={styles.meta}>Remove</Text>
            </Pressable>
          </View>
        ))}
        <Field label="New goal" placeholder="e.g. Finish chapter 3" value={goal} onChangeText={setGoal} maxLength={200} />
        <Button label="Add goal" disabled={!goal.trim()} onPress={async () => {
          if (await run(supabase.from('study_room_goals').insert({ room_id: id, text: goal.trim() }), 'Could not add the goal.')) setGoal('');
        }} />
      </View>

      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.title}>Members</Text>
        {members.map((m) => (
          <View key={m.user_id} style={styles.line}>
            <Text style={[styles.text, styles.grow]}>{m.name}{m.user_id === meId ? ' (you)' : ''}</Text>
            {owner && m.user_id !== meId && (
              <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${m.name}`} style={styles.plain}
                onPress={() => run(supabase.from('study_room_members').delete().eq('room_id', id).eq('user_id', m.user_id), 'Could not remove.')}>
                <Text style={styles.meta}>Remove</Text>
              </Pressable>
            )}
          </View>
        ))}
        {owner && (
          <>
            <Field label="Invite by email" placeholder="classmate@example.com" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
            <Button label="Invite" disabled={!email.trim()} onPress={async () => {
              if (await run(supabase.rpc('add_room_member', { p_room: id, p_email: email.trim() }), 'Could not invite.')) setEmail('');
            }} />
          </>
        )}
      </View>

      <Pressable accessibilityRole="button" style={styles.plain} onPress={async () => {
        if (!confirming) return setConfirming(true);
        const request = owner
          ? supabase.from('study_rooms').delete().eq('id', id)
          : supabase.from('study_room_members').delete().eq('room_id', id).eq('user_id', meId);
        const { error } = await request;
        if (error) setError('Could not do that. Try again.');
        else onBack();
      }}>
        <Text style={styles.error}>{confirming ? 'Press again to confirm' : owner ? 'Delete room' : 'Leave room'}</Text>
      </Pressable>
    </ScrollView>
  );
}

function makeStyles(colors: Colors) {
  return StyleSheet.create({
  list: { gap: 12, paddingBottom: 24 },
  card: { gap: 10, backgroundColor: colors.card, borderRadius: 18, padding: 14, boxShadow: colors.shadow },
  center: { alignItems: 'center' },
  title: { fontWeight: '800', fontSize: 16, color: colors.ink },
  clock: { fontSize: 48, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  text: { color: colors.ink },
  done: { textDecorationLine: 'line-through', color: colors.muted },
  meta: { color: colors.muted, fontSize: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  grow: { flex: 1 },
  number: { flex: 1, minWidth: 90 },
  button: { backgroundColor: colors.coral, borderRadius: 999, paddingHorizontal: 18, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.5 },
  buttonText: { color: colors.onAccent, fontWeight: '700' },
  plain: { minHeight: 44, justifyContent: 'center' },
  link: { color: colors.coral, fontWeight: '700' },
  error: { color: colors.danger },
});
}
