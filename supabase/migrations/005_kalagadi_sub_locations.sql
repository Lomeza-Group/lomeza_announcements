begin;

insert into public.locations (name, code, parent_id, is_assignable)
select 'Kalagadi Underground', 'KALU', id, true
from public.locations
where code = 'KAL'
on conflict (code) do nothing;

insert into public.locations (name, code, parent_id, is_assignable)
select 'Kalagadi Opencast', 'KALO', id, true
from public.locations
where code = 'KAL'
on conflict (code) do nothing;

create or replace function public.is_location_descendant(
    ancestor_location_id uuid,
    candidate_location_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    with recursive descendants as (
        select id
        from public.locations
        where parent_id = ancestor_location_id

        union all

        select location.id
        from public.locations location
        join descendants on location.parent_id = descendants.id
    )
    select exists (
        select 1
        from descendants
        where id = candidate_location_id
    );
$$;

revoke all on function public.is_location_descendant(uuid, uuid)
from public, anon;

grant execute on function public.is_location_descendant(uuid, uuid)
to authenticated;

create or replace function public.can_view_announcement(
    target_announcement_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select exists (
        select 1
        from public.announcements a
        join public.employees e
            on e.id = public.current_employee_id()
        join public.locations employee_location
            on employee_location.id = e.location_id
        join public.announcement_targets t
            on t.announcement_id = a.id
        where a.id = target_announcement_id
          and a.status = 'published'
          and (a.expires_at is null or a.expires_at > now())
          and (
              t.location_id is null
              or t.location_id = employee_location.id
              or t.location_id = employee_location.parent_id
              or (
                  public.has_role('noticeboard')
                  and public.is_location_descendant(
                      employee_location.id,
                      t.location_id
                  )
              )
          )
    );
$$;

commit;
