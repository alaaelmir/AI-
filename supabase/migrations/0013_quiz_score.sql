-- #105: the database scores quiz attempts, so a client cannot store a score it did not earn.
-- Insert-only: attempts saved before this migration are left as they are.

-- Security invoker: the lookup runs under RLS, so another student's quiz is never read; the
-- score stays null and the insert is rejected.
create function public.score_quiz_attempt() returns trigger
language plpgsql set search_path = public as $$
begin
  new.score := null;
  new.total := null;
  if jsonb_typeof(new.answers) = 'array' then
    select count(*) filter (where new.answers -> (q.n::int - 1) = q.item -> 'correct_index'),
           count(*)
      into new.score, new.total
      from public.documents d,
           jsonb_array_elements(case when jsonb_typeof(d.quiz) = 'array' then d.quiz else '[]' end)
             with ordinality as q(item, n)
     where d.id = new.document_id;
  end if;
  return new;
end $$;

create trigger quiz_attempts_score before insert on public.quiz_attempts
  for each row execute function public.score_quiz_attempt();

revoke insert on public.quiz_attempts from anon, authenticated;
grant insert (document_id, answers) on public.quiz_attempts to authenticated;
