// POST, called on a schedule by the database (ADR 0017): pushes the notifications that have not
// been sent to their owner's phones yet. There is no user here, so instead of a user's JWT the
// caller must send the PUSH_SECRET. Never log tokens.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { buildMessages, chunk, deadTokens } from '../_shared/push.ts';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'MethodNotAllowed' }, 405);
  // Without a configured secret nobody gets in.
  const secret = Deno.env.get('PUSH_SECRET');
  if (!secret || req.headers.get('x-push-secret') !== secret) return json({ error: 'Unauthorized' }, 401);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const claimed = await admin.rpc('claim_push_batch', { p_max: 100 });
  if (claimed.error) return json({ error: 'DbError' }, 500);
  const rows = (claimed.data ?? []) as { user_id: string; type: string }[];
  if (rows.length === 0) return json({ sent: 0 });

  const tokens = await admin
    .from('push_tokens')
    .select('user_id, token')
    .in('user_id', [...new Set(rows.map((r) => r.user_id))]);
  if (tokens.error) return json({ error: 'DbError' }, 500);

  let sent = 0;
  const dead: string[] = [];
  for (const messages of chunk(buildMessages(rows, tokens.data))) {
    try {
      const res = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(messages),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) {
        console.error('push refused', res.status);
        continue;
      }
      sent += messages.length;
      dead.push(...deadTokens(messages, (await res.json())?.data));
    } catch (e) {
      console.error('push failed', (e as Error)?.name);
    }
  }
  if (dead.length > 0) await admin.from('push_tokens').delete().in('token', dead);
  return json({ sent });
});
