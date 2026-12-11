begin;

-- Lets the app show "Published by / Edited by" names. Staff can't read other
-- employees' rows, so this returns only the people attached to announcements
-- the caller is allowed to see. Emails go to admins and to the person themselves.
create or replace function public.get_announcement_people()
returns table (id uuid, full_name text, company_email text)
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
  with me as (
    select public.current_employee_id() as eid,
           public.is_platform_admin()   as is_admin
  ),
  visible as (
    select a.author_id, a.editing_by, a.last_edited_by, a.approved_by, a.rejected_by
    from public.announcements a
    cross join me
    where me.is_admin
       or a.author_id = me.eid
       or public.can_view_announcement(a.id)
  ),
  ids as (
    select author_id      as pid from visible
    union select editing_by      from visible
    union select last_edited_by  from visible
    union select approved_by     from visible
    union select rejected_by     from visible
  )
  select e.id,
         e.full_name,
         case when me.is_admin or e.id = me.eid then e.company_email end
  from public.employees e
  join ids on ids.pid = e.id
  cross join me;
$function$;

revoke all on function public.get_announcement_people() from public, anon;
grant execute on function public.get_announcement_people() to authenticated;

-- The locations table had no policies. Signed-in users can read it
-- (needed to pick an audience); only admins can change it.
alter table public.locations enable row level security;

drop policy if exists "Signed-in users can view locations" on public.locations;
create policy "Signed-in users can view locations"
  on public.locations for select to authenticated
  using (true);

drop policy if exists "Admins can manage locations" on public.locations;
create policy "Admins can manage locations"
  on public.locations for all to authenticated
  using (public.is_platform_admin())
  with check (public.is_platform_admin());

commit;