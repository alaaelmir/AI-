-- #124: share a lecture summary, quiz and flashcards with one classmate.
-- The original PDF is never shared: recipients read through functions that omit storage_path.
-- Numbered 0034 so it does not collide with open branches that use 0032 and 0033.

create table public.material_shares (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  recipient_id  uuid not null references auth.users(id) on delete cascade,
  document_id   uuid not null references public.documents(id) on delete cascade,
  created_at    timestamptz not null default now(),
  revoked_at    timestamptz,
  check (owner_id <> recipient_id)
);

create unique index material_shares_active_idx
  on public.material_shares (document_id, recipient_id)
  where revoked_at is null;

alter table public.material_shares enable row level security;
revoke all on table public.material_shares from anon, authenticated;
grant select on table public.material_shares to authenticated;

create policy material_shares_select on public.material_shares
  for select to authenticated
  using (
    owner_id = auth.uid()
    or (recipient_id = auth.uid() and revoked_at is null)
  );

create function public.share_material(p_document_id uuid, p_email text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid := auth.uid();
  v_recipient uuid;
  v_id uuid;
begin
  if v_owner is null then raise exception 'Not signed in'; end if;
  if not exists (
    select 1 from public.documents
    where id = p_document_id and user_id = v_owner and status = 'READY'
  ) then
    raise exception 'Lecture not found';
  end if;
  select id into v_recipient from public.profiles where lower(email) = lower(trim(p_email));
  if v_recipient is null then raise exception 'No account uses that email'; end if;
  if v_recipient = v_owner then raise exception 'You cannot share with yourself'; end if;

  update public.material_shares
    set revoked_at = null, created_at = now()
    where id = (
      select id from public.material_shares
      where document_id = p_document_id and recipient_id = v_recipient and owner_id = v_owner
      order by created_at desc
      limit 1
    )
    returning id into v_id;
  if v_id is not null then return v_id; end if;

  insert into public.material_shares (owner_id, recipient_id, document_id)
    values (v_owner, v_recipient, p_document_id)
    returning id into v_id;
  return v_id;
end $$;

create function public.revoke_material(p_share_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.material_shares
    set revoked_at = now()
    where id = p_share_id and owner_id = auth.uid() and revoked_at is null;
  if not found then raise exception 'Share not found'; end if;
end $$;

create function public.list_document_shares(p_document_id uuid)
returns table (id uuid, email text, name text, created_at timestamptz)
language sql security definer set search_path = public as $$
  select s.id, p.email, p.name, s.created_at
  from public.material_shares s
  join public.profiles p on p.id = s.recipient_id
  join public.documents d on d.id = s.document_id
  where s.document_id = p_document_id
    and s.owner_id = auth.uid()
    and d.user_id = auth.uid()
    and s.revoked_at is null
  order by s.created_at;
$$;

create function public.shared_with_me()
returns table (
  share_id uuid,
  title text,
  owner_name text,
  summary text,
  quiz jsonb,
  cards jsonb
)
language sql security definer set search_path = public as $$
  select s.id, d.title,
         coalesce(nullif(trim(p.name), ''), p.email, 'A classmate'),
         d.summary, d.quiz,
         coalesce((
           select jsonb_agg(jsonb_build_object('front', c.front, 'back', c.back) order by c.position)
           from public.flashcards c where c.document_id = d.id
         ), '[]'::jsonb)
  from public.material_shares s
  join public.documents d on d.id = s.document_id
  join public.profiles p on p.id = s.owner_id
  where s.recipient_id = auth.uid()
    and s.revoked_at is null
    and d.status = 'READY'
  order by s.created_at desc;
$$;

revoke all on function public.share_material(uuid, text), public.revoke_material(uuid),
  public.list_document_shares(uuid), public.shared_with_me() from public, anon;
grant execute on function public.share_material(uuid, text), public.revoke_material(uuid),
  public.list_document_shares(uuid), public.shared_with_me() to authenticated;
