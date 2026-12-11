begin;

alter table public.announcements
    add column if not exists submitted_at timestamptz,
    add column if not exists editing_by uuid
        references public.employees(id) on delete set null,
    add column if not exists last_edited_by uuid
        references public.employees(id) on delete set null,
    add column if not exists last_edited_at timestamptz,
    add column if not exists approved_by uuid
        references public.employees(id) on delete set null,
    add column if not exists approved_at timestamptz,
    add column if not exists rejected_by uuid
        references public.employees(id) on delete set null,
    add column if not exists rejection_reason text;

alter table public.announcements
    drop constraint if exists announcements_status_check;

alter table public.announcements
    add constraint announcements_status_check
    check (
        status in (
            'draft',
            'pending_approval',
            'editing',
            'rejected',
            'published',
            'archived'
        )
    );

drop policy if exists "Authors and administrators can update announcements"
on public.announcements;

create policy "Authors and administrators can update announcements"
on public.announcements
for update
to authenticated
using (
    public.is_platform_admin()
    or (
        author_id = public.current_employee_id()
        and status in ('draft', 'rejected')
    )
)
with check (
    public.is_platform_admin()
    or (
        author_id = public.current_employee_id()
        and status in ('draft', 'rejected')
    )
);

create or replace function public.submit_announcement_for_approval(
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
    select *
    into announcement_record
    from public.announcements
    where id = p_announcement_id
    for update;

    if not found then
        raise exception 'Announcement not found.';
    end if;

    if announcement_record.author_id <> public.current_employee_id() then
        raise exception 'Only the publisher can submit this announcement.';
    end if;

    if announcement_record.status not in ('draft', 'rejected') then
        raise exception 'This announcement is not available to submit.';
    end if;

    if not exists (
        select 1
        from public.announcement_targets
        where announcement_id = p_announcement_id
    ) then
        raise exception 'Select at least one target audience before submitting.';
    end if;

    update public.announcements
    set
        status = 'pending_approval',
        submitted_at = now(),
        approved_by = null,
        approved_at = null,
        rejected_by = null,
        rejection_reason = null,
        editing_by = null
    where id = p_announcement_id;
end;
$$;

create or replace function public.withdraw_announcement_submission(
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
    select *
    into announcement_record
    from public.announcements
    where id = p_announcement_id
    for update;

    if not found then
        raise exception 'Announcement not found.';
    end if;

    if announcement_record.author_id <> public.current_employee_id() then
        raise exception 'Only the publisher can withdraw this announcement.';
    end if;

    if announcement_record.status <> 'pending_approval' then
        raise exception 'This announcement can no longer be withdrawn.';
    end if;

    update public.announcements
    set
        status = 'draft',
        submitted_at = null,
        editing_by = null
    where id = p_announcement_id;
end;
$$;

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

revoke all on function public.submit_announcement_for_approval(uuid)
from public, anon;
revoke all on function public.withdraw_announcement_submission(uuid)
from public, anon;
revoke all on function public.start_announcement_review(uuid)
from public, anon;
revoke all on function public.approve_announcement(uuid)
from public, anon;
revoke all on function public.reject_announcement(uuid, text)
from public, anon;

grant execute on function public.submit_announcement_for_approval(uuid)
to authenticated;
grant execute on function public.withdraw_announcement_submission(uuid)
to authenticated;
grant execute on function public.start_announcement_review(uuid)
to authenticated;
grant execute on function public.approve_announcement(uuid)
to authenticated;
grant execute on function public.reject_announcement(uuid, text)
to authenticated;

commit;
