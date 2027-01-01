import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Loading, useFirstLoad, useSubmit } from '../components/Busy';
import { Field } from '../components/Form';
import SuggestTasks from '../components/SuggestTasks';
import { formatDue, parseDueDate } from '../lib/dates';
import { tap } from '../lib/design';
import { useTheme } from '../lib/ThemeProvider';
import type { Colors } from '../lib/theme';
import { canCreateTasks, displayName, isOverdue, memberError, memberWork, progress } from '../lib/projects';
import { supabase } from '../lib/supabase';
import { Profile, Project, TASK_COLUMNS, Task, TaskStatus } from '../lib/types';

const STATUSES: TaskStatus[] = ['TODO', 'IN_PROGRESS', 'DONE'];
const STATUS_LABEL: Record<TaskStatus, string> = { TODO: 'To do', IN_PROGRESS: 'In progress', DONE: 'Done' };

type Props = { project: Project; meId: string; onBack: () => void; onDeleted: () => void };

export default function ProjectScreen({ project, meId, onBack, onDeleted }: Props) {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  const isOwner = project.owner_id === meId;
  const [members, setMembers] = useState<Profile[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [email, setEmail] = useState('');
  const [description, setDescription] = useState('');
  const [due, setDue] = useState('');
  const [assignee, setAssignee] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null); // 'project' | 'task:<id>' | 'member:<id>'
  // Errors show next to the control that failed (issue #62): 'member' = invite form,
  // 'task' = new-task form, 'page' = everything else (load, status, deletes).
  const [err, setErr] = useState<{ where: 'member' | 'task' | 'page'; msg: string } | null>(null);
  const setError = (msg: string | null, where: 'member' | 'task' | 'page' = 'page') => setErr(msg ? { where, msg } : null);
  const errorFor = (where: 'member' | 'task' | 'page') =>
    err?.where === where ? <Text accessibilityRole="alert" style={styles.error}>{err.msg}</Text> : null;

  const load = useCallback(async () => {
    const [m, t] = await Promise.all([
      supabase.from('project_members').select('user_id').eq('project_id', project.id).order('added_at'),
      supabase.from('tasks').select(TASK_COLUMNS).eq('project_id', project.id).order('due_at'),
    ]);
    if (m.error || t.error) { setError((m.error ?? t.error)!.message); return; }
    const ids = (m.data ?? []).map((r) => r.user_id);
    const p = await supabase.from('profiles').select('id, name, email').in('id', ids);
    if (p.error) { setError(p.error.message); return; }
    // Join order: suggest-tasks numbers the members the same way.
    setMembers(ids.flatMap((id) => (p.data ?? []).filter((x) => x.id === id)));
    setTasks((t.data ?? []) as Task[]);
  }, [project.id]);

  const loaded = useFirstLoad(load);
  const [addingMember, submitMember] = useSubmit();
  const [addingTask, submitTask] = useSubmit();

  const nameOf = (id: string | null) => (id ? displayName(members.find((m) => m.id === id)) : 'Unassigned');
  const prog = progress(tasks);
  const work = memberWork(tasks, members.map((m) => m.id));

  async function addMember() {
    setError(null);
    if (!email.trim()) return setError('Enter the email of a registered user.', 'member');
    const { error } = await supabase.rpc('add_project_member', { p_project: project.id, p_email: email });
    if (error) return setError(memberError(error.message), 'member');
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
    if (!canCreateTasks(members.length)) return setError('Add at least one more member before creating tasks.', 'task');
    if (!description.trim()) return setError('Enter a task description.', 'task');
    if (!dueAt) return setError('Due date must be a real date like 2026-12-15.', 'task');
    const { error } = await supabase.from('tasks').insert({
      project_id: project.id,
      description: description.trim(),
      due_at: dueAt.toISOString(),
      assignee_id: assignee,
    });
    if (error) return setError(error.message, 'task');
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

  async function reassign(task: Task, to: string | null) {
    setError(null);
    const { error } = await supabase.rpc('reassign_task', { p_task: task.id, p_assignee: to });
    if (error) setError('Could not reassign the task.');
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
      <Pressable accessibilityRole="button" style={tap} onPress={onBack}><Text style={styles.link}>‹ Back</Text></Pressable>
      <Text accessibilityRole="header" style={styles.title}>{project.title}</Text>
      <Text style={styles.meta}>
        {project.course_label ? `${project.course_label} · ` : ''}due {formatDue(project.deadline)}
      </Text>
      <View style={styles.bar}><View style={[styles.barFill, { width: `${prog.pct}%` }]} /></View>
      <Text style={styles.meta}>{prog.done} of {prog.total} tasks done ({prog.pct}%)</Text>
      {errorFor('page')}

      <Text accessibilityRole="header" style={styles.heading}>Members ({members.length})</Text>
      {members.map((m) => (
        <View key={m.id} style={styles.line}>
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{displayName(m)}{m.id === project.owner_id ? ' (owner)' : ''}</Text>
            <Text style={styles.meta}>
              {work[m.id].done} done · {work[m.id].open} open{work[m.id].overdue > 0 ? ` · ${work[m.id].overdue} overdue` : ''}
            </Text>
          </View>
          {isOwner && m.id !== meId && (
            confirm === `member:${m.id}` ? (
              <>
                <Pressable accessibilityRole="button" style={tap} onPress={() => removeMember(m.id)}><Text style={styles.error}>Confirm remove</Text></Pressable>
                <Pressable accessibilityRole="button" style={tap} onPress={() => setConfirm(null)}><Text style={styles.link}>Cancel</Text></Pressable>
              </>
            ) : (
              <Pressable accessibilityRole="button" style={tap} onPress={() => setConfirm(`member:${m.id}`)}><Text style={styles.error}>Remove</Text></Pressable>
            )
          )}
        </View>
      ))}
      {isOwner && (
        <View style={[styles.box, styles.inviteRow]}>
          <Field style={{ flex: 1 }} label="Invite a member" placeholder="classmate@university.edu" autoCapitalize="none"
            keyboardType="email-address" value={email} onChangeText={setEmail}
            hint="They need an account in the app first." />
          <Pressable accessibilityRole="button" style={[styles.smallButton, addingMember && styles.disabled]} disabled={addingMember} onPress={() => submitMember(addMember)}><Text style={styles.buttonText}>{addingMember ? 'Adding…' : 'Add'}</Text></Pressable>
        </View>
      )}
      {isOwner && errorFor('member')}

      <Text accessibilityRole="header" style={styles.heading}>Tasks</Text>
      {!loaded ? <Loading /> : tasks.length === 0 && <Text style={styles.meta}>No tasks yet.</Text>}
      {tasks.map((t) => {
        const canSetStatus = isOwner || t.assignee_id === meId;
        return (
          <View key={t.id} style={styles.task}>
            <Text style={[styles.taskTitle, t.status === 'DONE' && styles.done]}>{t.description}</Text>
            <Text style={styles.meta}>{nameOf(t.assignee_id)} · due {formatDue(t.due_at)}</Text>
            {isOverdue(t) && <Text style={styles.error}>Overdue</Text>}
            {isOwner && t.status !== 'DONE' && (
              <View accessibilityRole="radiogroup" accessibilityLabel={`Reassign ${t.description}`} style={styles.line}>
                <Text style={styles.meta}>Assign to</Text>
                {[null, ...members.map((m) => m.id)].map((id) => (
                  <Pressable key={id ?? 'none'} accessibilityRole="radio" accessibilityState={{ checked: t.assignee_id === id }}
                    onPress={() => reassign(t, id)} style={[styles.chip, t.assignee_id === id && styles.chipOn]}>
                    <Text style={t.assignee_id === id && styles.chipOnText}>{nameOf(id)}</Text>
                  </Pressable>
                ))}
              </View>
            )}
            <View style={styles.line}>
              {STATUSES.map((s) => (
                <Pressable key={s} accessibilityRole="radio" accessibilityState={{ checked: t.status === s, disabled: !canSetStatus }}
                  disabled={!canSetStatus} onPress={() => setStatus(t, s)}
                  style={[styles.chip, t.status === s && styles.chipOn, !canSetStatus && styles.disabled]}>
                  <Text style={t.status === s && styles.chipOnText}>{STATUS_LABEL[s]}</Text>
                </Pressable>
              ))}
              {isOwner && (
                confirm === `task:${t.id}` ? (
                  <>
                    <Pressable accessibilityRole="button" style={tap} onPress={() => deleteTask(t.id)}><Text style={styles.error}>Confirm delete</Text></Pressable>
                    <Pressable accessibilityRole="button" style={tap} onPress={() => setConfirm(null)}><Text style={styles.link}>Cancel</Text></Pressable>
                  </>
                ) : (
                  <Pressable accessibilityRole="button" style={tap} onPress={() => setConfirm(`task:${t.id}`)}><Text style={styles.error}>Delete</Text></Pressable>
                )
              )}
            </View>
          </View>
        );
      })}

      {isOwner && canCreateTasks(members.length) && <SuggestTasks projectId={project.id} members={members} onSaved={load} />}

      <View style={styles.box}>
      <Text accessibilityRole="header" style={styles.heading}>New task</Text>
      {!canCreateTasks(members.length) && (
        <Text style={styles.meta}>Tasks unlock once the project has at least two members.</Text>
      )}
      <Field label="What needs doing?" placeholder="e.g. Write the introduction section" value={description}
        onChangeText={setDescription} maxLength={500} />
      <Field label="Due date" placeholder="2026-12-01" value={due} onChangeText={setDue}
        hint="Format: YYYY-MM-DD" error={due.trim().length >= 10 && !parseDueDate(due) ? 'Use a real date, like 2026-12-01.' : null} />
      <Text style={styles.label}>Assign to</Text>
      <View style={styles.line}>
        <Pressable accessibilityRole="radio" accessibilityState={{ checked: assignee === null }}
          onPress={() => setAssignee(null)} style={[styles.chip, assignee === null && styles.chipOn]}>
          <Text style={assignee === null && styles.chipOnText}>Unassigned</Text>
        </Pressable>
        {members.map((m) => (
          <Pressable key={m.id} accessibilityRole="radio" accessibilityState={{ checked: assignee === m.id }}
            onPress={() => setAssignee(m.id)} style={[styles.chip, assignee === m.id && styles.chipOn]}>
            <Text style={assignee === m.id && styles.chipOnText}>{displayName(m)}</Text>
          </Pressable>
        ))}
      </View>
      {errorFor('task')}
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: addingTask || !canCreateTasks(members.length) }}
        style={[styles.button, (addingTask || !canCreateTasks(members.length)) && styles.disabled]}
        onPress={() => submitTask(addTask)}>
        <Text style={styles.buttonText}>{addingTask ? 'Adding…' : 'Add task'}</Text>
      </Pressable>
      </View>

      {isOwner && (
        <View style={{ marginTop: 24 }}>
          {confirm === 'project' ? (
            <View style={styles.line}>
              <Pressable accessibilityRole="button" style={tap} onPress={deleteProject}><Text style={styles.error}>Confirm: delete project and all its tasks</Text></Pressable>
              <Pressable accessibilityRole="button" style={tap} onPress={() => setConfirm(null)}><Text style={styles.link}>Cancel</Text></Pressable>
            </View>
          ) : (
            <Pressable accessibilityRole="button" style={tap} onPress={() => setConfirm('project')}><Text style={styles.error}>Delete project</Text></Pressable>
          )}
        </View>
      )}
    </ScrollView>
  );
}

function makeStyles(c: Colors) {
  return StyleSheet.create({
  pad: { gap: 10, paddingBottom: 24 },
  title: { fontSize: 24, fontWeight: '800', color: c.ink },
  heading: { fontWeight: '800', fontSize: 18, color: c.ink, marginTop: 8 },
  name: { color: c.ink },
  meta: { color: c.muted },
  link: { color: c.coral, fontWeight: '700' },
  error: { color: c.danger },
  line: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  label: { color: c.ink, fontWeight: '700', fontSize: 13 },
  box: { gap: 10, backgroundColor: c.card, borderRadius: 18, padding: 16, boxShadow: c.shadow, marginTop: 8 },
  inviteRow: { flexDirection: 'row', alignItems: 'flex-start' },
  button: { backgroundColor: c.coral, borderRadius: 999, padding: 14, alignItems: 'center' },
  smallButton: { backgroundColor: c.coral, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 12, marginTop: 20 },
  buttonText: { color: c.onAccent, fontWeight: '700' },
  disabled: { opacity: 0.5 },
  chip: { backgroundColor: c.chips[1].bg, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, minHeight: 44, justifyContent: 'center' },
  chipOn: { backgroundColor: c.chips[1].fg },
  chipOnText: { color: c.onAccent, fontWeight: '700' },
  task: { gap: 6, backgroundColor: c.card, borderRadius: 18, padding: 14, boxShadow: c.shadow },
  taskTitle: { fontWeight: '800', color: c.ink },
  done: { textDecorationLine: 'line-through', color: c.muted },
  bar: { height: 8, borderRadius: 4, backgroundColor: c.line, overflow: 'hidden' },
  barFill: { height: 8, backgroundColor: c.green },
  });
}
