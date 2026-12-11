begin;

drop policy if exists "Employees can view relevant announcements"
on public.announcements;

create policy "Employees can view relevant announcements"
on public.announcements
for select
to authenticated
using (
    public.can_view_announcement(id)
    or author_id = public.current_employee_id()
    or (
        public.is_platform_admin()
        and not exists (
            select 1
            from public.announcement_employee_exclusions exclusion
            where exclusion.announcement_id = announcements.id
              and exclusion.employee_id = public.current_employee_id()
        )
    )
);

create or replace function public.start_announcement_review(
    p_announcement_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    announcement_record public.announcements%rowtype;
begin
    if not public.is_platform_admin() then
        raise exception 'Only admins can review announcements.';
    end if;

    select *
    into announcement_record
    from public.announcements
    where id = p_announcement_id
    for update;

    if not found then
        raise exception 'Announcement not found.';
    end if;

    if exists (
        select 1
        from public.announcement_employee_exclusions
        where announcement_id = p_announcement_id
          and employee_id = public.current_employee_id()
    ) then
        raise exception 'You are not assigned to review this announcement.';
    end if;

    if announcement_record.status <> 'pending_approval' then
        raise exception 'This announcement is not awaiting review.';
    end if;

    update public.announcements
    set
        status = 'editing',
        editing_by = public.current_employee_id()
    where id = p_announcement_id;
end;
$$;

create or replace function public.approve_announcement(
    p_announcement_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    announcement_record public.announcements%rowtype;
begin
    if not public.is_platform_admin() then
        raise exception 'Only admins can approve announcements.';
    end if;

    select *
    into announcement_record
    from public.announcements
    where id = p_announcement_id
    for update;

    if not found then
        raise exception 'Announcement not found.';
    end if;

    if exists (
        select 1
        from public.announcement_employee_exclusions
        where announcement_id = p_announcement_id
          and employee_id = public.current_employee_id()
    ) then
        raise exception 'You are not assigned to review this announcement.';
    end if;

    if announcement_record.status <> 'editing' then
        raise exception 'Open the announcement for review before approving it.';
    end if;

    update public.announcements
    set
        status = 'published',
        approved_by = public.current_employee_id(),
        approved_at = now(),
        rejected_by = null,
        rejection_reason = null,
        editing_by = null
    where id = p_announcement_id;
end;
$$;

create or replace function public.reject_announcement(
    p_announcement_id uuid,
    p_reason text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    announcement_record public.announcements%rowtype;
    cleaned_reason text;
begin
    if not public.is_platform_admin() then
        raise exception 'Only admins can decline announcements.';
    end if;

    cleaned_reason := btrim(coalesce(p_reason, ''));

    if cleaned_reason = '' then
        raise exception 'A reason is required when declining an announcement.';
    end if;

    select *
    into announcement_record
    from public.announcements
    where id = p_announcement_id
    for update;

    if not found then
        raise exception 'Announcement not found.';
    end if;

    if exists (
        select 1
        from public.announcement_employee_exclusions
        where announcement_id = p_announcement_id
          and employee_id = public.current_employee_id()
    ) then
        raise exception 'You are not assigned to review this announcement.';
    end if;

    if announcement_record.status <> 'editing' then
        raise exception 'Open the announcement for review before declining it.';
    end if;

    update public.announcements
    set
        status = 'rejected',
        rejected_by = public.current_employee_id(),
        rejection_reason = cleaned_reason,
        approved_by = null,
        approved_at = null,
        editing_by = null,
        submitted_at = null
    where id = p_announcement_id;
end;
$$;

grant execute on function public.start_announcement_review(uuid)
to authenticated;
grant execute on function public.approve_announcement(uuid)
to authenticated;
grant execute on function public.reject_announcement(uuid, text)
to authenticated;

commit;
