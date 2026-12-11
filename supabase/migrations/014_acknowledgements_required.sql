begin;

update public.announcements
set acknowledgement_enabled = true
where acknowledgement_enabled is distinct from true;

alter table public.announcements
    alter column acknowledgement_enabled set default true;

alter table public.announcements
    add constraint announcements_acknowledgement_required
    check (acknowledgement_enabled);

commit;
