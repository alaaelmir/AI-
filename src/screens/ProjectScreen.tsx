import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { formatDue, parseDueDate } from '../lib/dates';
import { canCreateTasks, displayName, memberError, progress } from '../lib/projects';
import { supabase } from '../lib/supabase';
import { Profile, Project, TASK_COLUMNS, Task, TaskStatus } from '../lib/types';

const STATUSES: TaskStatus[] = ['TODO', 'IN_PROGRESS', 'DONE'];
const STATUS_LABEL: Record<TaskStatus, string> = { TODO: 'To do', IN_PROGRESS: 'In progress', DONE: 'Done' };

type Props = { project: Project; meId: string; onBack: () => void; onDeleted: () => void };

export default function ProjectScreen({ project, meId, onBack, onDeleted }: Props) {
  const isOwner = project.owner_id === meId;
  const [members, setMembers] = useState<Profile[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [email, setEmail] = useState('');
  const [description, setDescription] = useState('');
  const [due, setDue] = useState('');
  const [assignee, setAssignee] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null); // 'project' | 'task:<id>' | 'member:<id>'
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [m, t] = await Promise.all([
      supabase.from('project_members').select('user_id').eq('project_id', project.id),
      supabase.from('tasks').select(TASK_COLUMNS).eq('project_id', project.id).order('due_at'),
    ]);
    if (m.error || t.error) { setError((m.error ?? t.error)!.message); return; }
    const ids = (m.data ?? []).map((r) => r.user_id);
    const p = await supabase.from('profiles').select('id, name, email').in('id', ids);
    if (p.error) { setError(p.error.message); return; }
    setMembers(p.data ?? []);
    setTasks((t.data ?? []) as Task[]);
  }, [project.id]);

  useEffect(() => { load(); }, [load]);

  const nameOf = (id: string | null) => (id ? displayName(members.find((m) => m.id === id)) : 'Unassigned');
  const prog = progress(tasks);

  async function addMember() {
    setError(null);
    if (!email.trim()) return setError('Enter the email of a registered user.');
    const { error } = await supabase.rpc('add_project_member', { p_project: project.id, p_email: email });
    if (error) return setError(memberError(error.message));
    setEmail('');
    load();
  }

  async function removeMember(id: string) {
    setConfirm(null);
    const { error } = await supabase.from('project_members').delete().eq('project_id', project.id).eq('user_id', id);
    if (error) setError(error.message);
    else load();
  }

  async function addTask() {
    setError(null);
    const dueAt = parseDueDate(due);
    if (!canCreateTasks(members.length)) return setError('Add at least one more member before creating tasks.');
    if (!description.trim()) return setError('Enter a task description.');
    if (!dueAt) return setError('Due date must be a real date like 2026-12-15.');
    const { error } = await supabase.from('tasks').insert({
      project_id: project.id,
      description: description.trim(),
      due_at: dueAt.toISOString(),
      assignee_id: assignee,
    });
    if (error) return setError(error.message);
    setDescription('');
    setDue('');
    setAssignee(null);
    load();
  }

  async function setStatus(task: Task, status: TaskStatus) {
    const { error } = await supabase.from('tasks').update({ status }).eq('id', task.id);
    if (error) setError(error.message);
    else load();
  }

  async function deleteTask(id: string) {
    setConfirm(null);
    const { error } = await supabase.from('tasks').delete().eq('id', id);
    if (error) setError(error.message);
    else load();
  }

  async function deleteProject() {
    const { error } = await supabase.from('group_projects').delete().eq('id', project.id);
    if (error) setError(error.message);
    else onDeleted();
  }

  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <Pressable onPress={onBack}><Text style={styles.link}>‹ Back</Text></Pressable>
      <Text style={styles.title}>{project.title}</Text>
      <Text style={styles.meta}>
        {project.course_label ? `${project.course_label} · ` : ''}due {formatDue(project.deadline)}
      </Text>
      <View style={styles.bar}><View style={[styles.barFill, { width: `${prog.pct}%` }]} /></View>
      <Text style={styles.meta}>{prog.done} of {prog.total} tasks done ({prog.pct}%)</Text>
      {error && <Text style={styles.error}>{error}</Text>}

      <Text style={styles.heading}>Members ({members.length})</Text>
      {members.map((m) => (
        <View key={m.id} style={styles.line}>
          <Text style={{ flex: 1 }}>{displayName(m)}{m.id === project.owner_id ? ' (owner)' : ''}</Text>
          {isOwner && m.id !== meId && (
            confirm === `member:${m.id}` ? (
              <Pressable onPress={() => removeMember(m.id)}><Text style={styles.error}>Confirm remove</Text></Pressable>
            ) : (
              <Pressable onPress={() => setConfirm(`member:${m.id}`)}><Text style={styles.error}>Remove</Text></Pressable>
            )
          )}
        </View>
      ))}
      {isOwner && (
        <View style={styles.line}>
          <TextInput style={[styles.input, { flex: 1 }]} placeholder="Member email" autoCapitalize="none"
            keyboardType="email-address" value={email} onChangeText={setEmail} />
          <Pressable style={styles.smallButton} onPress={addMember}><Text style={styles.buttonText}>Add</Text></Pressable>
        </View>
      )}

      <Text style={styles.heading}>Tasks</Text>
      {tasks.length === 0 && <Text style={styles.meta}>No tasks yet.</Text>}
      {tasks.map((t) => {
        const canSetStatus = isOwner || t.assignee_id === meId;
        return (
          <View key={t.id} style={styles.task}>
            <Text style={[styles.taskTitle, t.status === 'DONE' && styles.done]}>{t.description}</Text>
            <Text style={styles.meta}>{nameOf(t.assignee_id)} · due {formatDue(t.due_at)}</Text>
            <View style={styles.line}>
              {STATUSES.map((s) => (
                <Pressable key={s} disabled={!canSetStatus} onPress={() => setStatus(t, s)}
                  style={[styles.chip, t.status === s && styles.chipOn, !canSetStatus && styles.disabled]}>
                  <Text style={t.status === s && styles.chipOnText}>{STATUS_LABEL[s]}</Text>
                </Pressable>
              ))}
              {isOwner && (
                confirm === `task:${t.id}` ? (
                  <Pressable onPress={() => deleteTask(t.id)}><Text style={styles.error}>Confirm delete</Text></Pressable>
                ) : (
                  <Pressable onPress={() => setConfirm(`task:${t.id}`)}><Text style={styles.error}>Delete</Text></Pressable>
                )
              )}
            </View>
          </View>
        );
      })}

      <Text style={styles.heading}>New task</Text>
      {!canCreateTasks(members.length) && (
        <Text style={styles.meta}>Tasks unlock once the project has at least two members.</Text>
      )}
      <TextInput style={styles.input} placeholder="Description" value={description} onChangeText={setDescription} maxLength={500} />
      <TextInput style={styles.input} placeholder="Due date (YYYY-MM-DD)" value={due} onChangeText={setDue} />
      <View style={styles.line}>
        <Pressable onPress={() => setAssignee(null)} style={[styles.chip, assignee === null && styles.chipOn]}>
          <Text style={assignee === null && styles.chipOnText}>Unassigned</Text>
        </Pressable>
        {members.map((m) => (
          <Pressable key={m.id} onPress={() => setAssignee(m.id)} style={[styles.chip, assignee === m.id && styles.chipOn]}>
            <Text style={assignee === m.id && styles.chipOnText}>{displayName(m)}</Text>
          </Pressable>
        ))}
      </View>
      <Pressable style={[styles.button, !canCreateTasks(members.length) && styles.disabled]} onPress={addTask}>
        <Text style={styles.buttonText}>Add task</Text>
      </Pressable>

      {isOwner && (
        <View style={{ marginTop: 24 }}>
          {confirm === 'project' ? (
            <Pressable onPress={deleteProject}><Text style={styles.error}>Confirm: delete project and all its tasks</Text></Pressable>
          ) : (
            <Pressable onPress={() => setConfirm('project')}><Text style={styles.error}>Delete project</Text></Pressable>
          )}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 16, gap: 8 },
  title: { fontSize: 20, fontWeight: '700' },
  heading: { fontWeight: '700', fontSize: 16, marginTop: 16 },
  meta: { color: '#666' },
  link: { color: '#2563eb' },
  error: { color: '#b00020' },
  line: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 10, fontSize: 16 },
  button: { backgroundColor: '#2563eb', borderRadius: 8, padding: 12, alignItems: 'center' },
  smallButton: { backgroundColor: '#2563eb', borderRadius: 8, paddingHorizontal: 16, paddingVertical: 11 },
  buttonText: { color: '#fff', fontWeight: '600' },
  disabled: { opacity: 0.5 },
  chip: { borderWidth: 1, borderColor: '#ccc', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  chipOn: { backgroundColor: '#2563eb', borderColor: '#2563eb' },
  chipOnText: { color: '#fff' },
  task: { gap: 4, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#eee' },
  taskTitle: { fontWeight: '600' },
  done: { textDecorationLine: 'line-through', color: '#888' },
  bar: { height: 8, borderRadius: 4, backgroundColor: '#e5e7eb', overflow: 'hidden' },
  barFill: { height: 8, backgroundColor: '#2563eb' },
});
