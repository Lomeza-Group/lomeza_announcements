begin;

create or replace function public.discard_announcement(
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
        raise exception 'Only the publisher can discard this announcement.';
    end if;

    if announcement_record.status not in ('draft', 'rejected') then
        raise exception 'This announcement cannot be discarded.';
    end if;

    update public.announcements
    set
        status = 'archived',
        submitted_at = null,
        editing_by = null,
        approved_by = null,
        approved_at = null
    where id = p_announcement_id;
end;
$$;

revoke all on function public.discard_announcement(uuid)
from public, anon;

grant execute on function public.discard_announcement(uuid)
to authenticated;

commit;
