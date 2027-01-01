-- Push notifications (#118, ADR 0017), server side: which phones belong to a student, and which
-- notifications have been sent to them. The schedule that calls send-push is set up by hand
-- (docs/setup.md), because it needs the project's URL and a secret.

create table public.push_tokens (
  token      text primary key check (token ~ '^Expo(nent)?PushToken\[[^]]{1,200}\]$'),
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index push_tokens_user_idx on public.push_tokens (user_id);

-- A student sees and removes their own phones. Adding goes through register_push_token().
alter table public.push_tokens enable row level security;
create policy push_tokens_select on public.push_tokens
  for select to authenticated using (user_id = auth.uid());
create policy push_tokens_delete on public.push_tokens
  for delete to authenticated using (user_id = auth.uid());
revoke insert, update on public.push_tokens from anon, authenticated;

-- A token is one phone, so it belongs to one account: signing in as someone else moves it.
create function public.register_push_token(p_token text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Unauthorized';
  end if;
  insert into public.push_tokens (token, user_id) values (p_token, auth.uid())
  on conflict (token) do update set user_id = excluded.user_id, created_at = now();
end $$;

revoke all on function public.register_push_token(text) from public, anon;
grant execute on function public.register_push_token(text) to authenticated;

-- Clients may only change `state` (0006), so they cannot set this.
alter table public.notifications add column pushed_at timestamptz;

-- Marks and returns the notifications to push now: unread, at most one hour old, for students
-- with a phone. Marked before sending, so a push is sent at most once; delivery is not
-- guaranteed anyway. skip locked lets two runs at once take different rows.
create function public.claim_push_batch(p_max integer default 100)
returns table (id uuid, user_id uuid, type text)
language sql security definer set search_path = public as $$
  update public.notifications n set pushed_at = now()
  where n.id in (
    select c.id from public.notifications c
    where c.pushed_at is null
      and c.state = 'UNREAD'
      and c.created_at > now() - interval '1 hour'
      and exists (select 1 from public.push_tokens t where t.user_id = c.user_id)
    order by c.created_at
    limit p_max
    for update skip locked
  )
  returning n.id, n.user_id, n.type
$$;

revoke all on function public.claim_push_batch(integer) from public, anon, authenticated;
