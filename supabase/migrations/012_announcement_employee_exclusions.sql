begin;

create table if not exists public.announcement_employee_exclusions (
    announcement_id uuid not null
        references public.announcements(id) on delete cascade,
    employee_id uuid not null
        references public.employees(id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (announcement_id, employee_id)
);

create index if not exists idx_announcement_employee_exclusions_employee
    on public.announcement_employee_exclusions (employee_id);

alter table public.announcement_employee_exclusions
    enable row level security;

grant select, insert, delete
on public.announcement_employee_exclusions
to authenticated;

create policy "Announcement managers can view exclusions"
on public.announcement_employee_exclusions
for select
to authenticated
using (
    public.is_platform_admin()
    or public.has_role('publisher')
);

create policy "Announcement managers can add exclusions"
on public.announcement_employee_exclusions
for insert
to authenticated
with check (
    public.is_platform_admin()
    or public.has_role('publisher')
);

create policy "Announcement managers can remove exclusions"
on public.announcement_employee_exclusions
for delete
to authenticated
using (
    public.is_platform_admin()
    or public.has_role('publisher')
);

create policy "Publishers can view active employees for targeting"
on public.employees
for select
to authenticated
using (
    public.has_role('publisher')
    and is_active = true
);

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
          and not exists (
              select 1
              from public.announcement_employee_exclusions exclusion
              where exclusion.announcement_id = a.id
                and exclusion.employee_id = public.current_employee_id()
          )
    );
$$;

commit;
