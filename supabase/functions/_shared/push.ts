// Pure helpers for send-push (ADR 0017). No Deno/Node APIs, like validate-doc.ts.

// Generic on purpose: no course, title or name passes through Expo and Google or shows on a
// lock screen.
const TEXT: Record<string, string> = {
  DEADLINE: 'Something is due soon',
  TASK_ASSIGNED: 'You have a new group task',
  DOCUMENT_READY: 'A summary and quiz are ready',
  EXAM_SOON: 'An exam is coming up',
  MISSED_SESSION: 'A study session is unfinished',
  BEHIND: 'Your study plan needs attention',
};

// Expo takes at most 100 messages in one request.
export const BATCH = 100;

export type Claimed = { user_id: string; type: string };
export type Token = { user_id: string; token: string };
export type Message = { to: string; title: string; body: string };

// One message per notification and phone.
export function buildMessages(claimed: Claimed[], tokens: Token[]): Message[] {
  return claimed.flatMap((n) =>
    tokens
      .filter((t) => t.user_id === n.user_id)
      .map((t) => ({ to: t.token, title: 'Study Companion', body: TEXT[n.type] ?? 'You have a new reminder' })));
}

export function chunk<T>(list: T[], size = BATCH): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

// Expo answers one ticket per message, in order. These phones removed the app.
export function deadTokens(messages: Message[], tickets: unknown): string[] {
  if (!Array.isArray(tickets)) return [];
  return messages
    .filter((_, i) => tickets[i]?.details?.error === 'DeviceNotRegistered')
    .map((m) => m.to);
}
