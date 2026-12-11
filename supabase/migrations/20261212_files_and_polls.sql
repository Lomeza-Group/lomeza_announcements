-- =====================================================================
-- Phase 4: cover images, attachments and polls stored in the database
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1. File storage rules (bucket: announcement-files, folder = announcement id)
--    Uploading and deleting now follow the same lock as everything else:
--    a publisher can only change files while the post is a draft or was
--    sent back. Admins can always change them.
-- ---------------------------------------------------------------------
drop policy if exists "Authors and administrators can upload announcement files" on storage.objects;
create policy "Authors and administrators can upload announcement files"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'announcement-files'
    and exists (
      select 1 from public.announcements a
      where a.id::text = (storage.foldername(objects.name))[1]
        and public.can_edit_announcement_children(a.id)
    )
  );

drop policy if exists "Authors and administrators can delete announcement files" on storage.objects;
create policy "Authors and administrators can delete announcement files"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'announcement-files'
    and exists (
      select 1 from public.announcements a
      where a.id::text = (storage.foldername(objects.name))[1]
        and public.can_edit_announcement_children(a.id)
    )
  );

-- ---------------------------------------------------------------------
-- 2. Save a poll and its options in one step.
--    The poll tables check "at least 2 options" when the transaction
--    commits, so the poll and its options must be written together.
--    Runs with the caller's rights, so the poll policies still apply.
-- ---------------------------------------------------------------------
create or replace function public.save_announcement_poll(
  p_announcement_id    uuid,
  p_question           text,
  p_allow_multiple     boolean,
  p_allow_vote_changes boolean,
  p_closes_at          timestamptz,
  p_results_visibility text,
  p_options            text[]
)
returns void
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_poll_id uuid;
  v_i       int;
begin
  select p.id into v_poll_id
  from public.announcement_polls p
  where p.announcement_id = p_announcement_id;

  -- No options means "no poll": remove it, unless people have already voted.
  if p_options is null or coalesce(array_length(p_options, 1), 0) = 0 then
    if v_poll_id is not null
       and not exists (
         select 1 from public.announcement_poll_responses r where r.poll_id = v_poll_id
       ) then
      delete from public.announcement_polls where id = v_poll_id;
    end if;
    return;
  end if;

  if v_poll_id is null then
    insert into public.announcement_polls
      (announcement_id, question, allow_multiple_choices, allow_vote_changes,
       closes_at, results_visibility)
    values
      (p_announcement_id, btrim(p_question), p_allow_multiple, p_allow_vote_changes,
       p_closes_at, p_results_visibility)
    returning id into v_poll_id;
  else
    -- Once people have voted only the closing date can change.
    if exists (
      select 1 from public.announcement_poll_responses r where r.poll_id = v_poll_id
    ) then
      update public.announcement_polls
         set closes_at = p_closes_at, updated_at = now()
       where id = v_poll_id;
      return;
    end if;

    update public.announcement_polls
       set question               = btrim(p_question),
           allow_multiple_choices = p_allow_multiple,
           allow_vote_changes     = p_allow_vote_changes,
           closes_at              = p_closes_at,
           results_visibility     = p_results_visibility,
           updated_at             = now()
     where id = v_poll_id;

    delete from public.announcement_poll_options where poll_id = v_poll_id;
  end if;

  for v_i in 1 .. array_length(p_options, 1) loop
    insert into public.announcement_poll_options (poll_id, option_text, display_order)
    values (v_poll_id, btrim(p_options[v_i]), v_i);
  end loop;
end;
$function$;

-- ---------------------------------------------------------------------
-- 3. Cast or change a vote.
--    Individual votes are never readable through the API. This function
--    checks everything the app promised: the post is published and visible
--    to you, the poll is open, the options belong to it, and so on.
-- ---------------------------------------------------------------------
create or replace function public.cast_poll_vote(
  p_announcement_id uuid,
  p_option_ids      uuid[]
)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_me          uuid := public.current_employee_id();
  v_poll        public.announcement_polls%rowtype;
  v_options     uuid[];
  v_response_id uuid;
begin
  if v_me is null then
    raise exception 'You must be signed in to vote.';
  end if;

  select * into v_poll
  from public.announcement_polls p
  where p.announcement_id = p_announcement_id;

  if not found then
    raise exception 'This announcement does not have a poll.';
  end if;

  if not exists (
       select 1 from public.announcements a
       where a.id = p_announcement_id and a.status = 'published'
     )
     or not public.can_view_announcement(p_announcement_id) then
    raise exception 'You do not have access to vote on this poll.';
  end if;

  if v_poll.closes_at is not null and v_poll.closes_at <= now() then
    raise exception 'Voting has ended for this poll.';
  end if;

  select array_agg(distinct t.opt) into v_options
  from unnest(coalesce(p_option_ids, '{}'::uuid[])) as t(opt);

  if v_options is null or array_length(v_options, 1) = 0 then
    raise exception 'Select at least one option.';
  end if;

  if exists (
    select 1
    from unnest(v_options) as t(opt)
    where not exists (
      select 1 from public.announcement_poll_options o
      where o.id = t.opt and o.poll_id = v_poll.id
    )
  ) then
    raise exception 'One or more selected options are invalid.';
  end if;

  if not v_poll.allow_multiple_choices and array_length(v_options, 1) <> 1 then
    raise exception 'Select exactly one option.';
  end if;

  select r.id into v_response_id
  from public.announcement_poll_responses r
  where r.poll_id = v_poll.id and r.employee_id = v_me;

  if v_response_id is not null then
    if not v_poll.allow_vote_changes then
      raise exception 'Your vote has already been submitted and cannot be changed.';
    end if;

    update public.announcement_poll_responses
       set submitted_at = now(), updated_at = now()
     where id = v_response_id;

    delete from public.announcement_poll_selections where response_id = v_response_id;
  else
    insert into public.announcement_poll_responses (poll_id, employee_id)
    values (v_poll.id, v_me)
    returning id into v_response_id;
  end if;

  insert into public.announcement_poll_selections (poll_id, response_id, option_id)
  select v_poll.id, v_response_id, t.opt
  from unnest(v_options) as t(opt);
end;
$function$;

-- ---------------------------------------------------------------------
-- 4. Poll results, without revealing who voted for what.
--    You always get your own vote. You get everyone's (anonymously) only
--    when the poll's rule allows it: admins and the author always; others
--    after they vote, or after the poll closes, depending on the setting.
-- ---------------------------------------------------------------------
create or replace function public.get_announcement_poll_responses(p_announcement_ids uuid[])
returns table (
  poll_id         uuid,
  announcement_id uuid,
  response_id     uuid,
  is_mine         boolean,
  option_ids      uuid[],
  submitted_at    timestamptz
)
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
  with me as (
    select public.current_employee_id() as eid,
           public.is_platform_admin()   as is_admin
  ),
  visible_polls as (
    select p.id as pid, p.announcement_id as aid, p.results_visibility as rv,
           p.closes_at as closes, a.author_id as author
    from public.announcement_polls p
    join public.announcements a on a.id = p.announcement_id
    cross join me
    where p.announcement_id = any(p_announcement_ids)
      and (me.is_admin or a.author_id = me.eid or public.can_view_announcement(a.id))
  ),
  allowed as (
    select vp.*,
           (
             me.is_admin
             or vp.author = me.eid
             or (vp.rv = 'after_vote' and exists (
                   select 1 from public.announcement_poll_responses r
                   where r.poll_id = vp.pid and r.employee_id = me.eid))
             or (vp.rv = 'after_close' and vp.closes is not null and vp.closes <= now())
           ) as can_see_all
    from visible_polls vp
    cross join me
  )
  select r.poll_id,
         al.aid,
         r.id,
         (r.employee_id = me.eid),
         coalesce(
           (select array_agg(s.option_id)
              from public.announcement_poll_selections s
             where s.response_id = r.id),
           '{}'::uuid[]
         ),
         r.submitted_at
  from allowed al
  join public.announcement_poll_responses r on r.poll_id = al.pid
  cross join me
  where r.employee_id = me.eid or al.can_see_all;
$function$;

-- ---------------------------------------------------------------------
-- 5. Who may call these
-- ---------------------------------------------------------------------
revoke all on function public.save_announcement_poll(uuid, text, boolean, boolean, timestamptz, text, text[]) from public, anon;
revoke all on function public.cast_poll_vote(uuid, uuid[]) from public, anon;
revoke all on function public.get_announcement_poll_responses(uuid[]) from public, anon;

grant execute on function public.save_announcement_poll(uuid, text, boolean, boolean, timestamptz, text, text[]) to authenticated;
grant execute on function public.cast_poll_vote(uuid, uuid[]) to authenticated;
grant execute on function public.get_announcement_poll_responses(uuid[]) to authenticated;

commit;
