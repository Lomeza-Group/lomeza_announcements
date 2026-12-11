begin;

drop table if exists public.announcement_comments cascade;
drop table if exists public.announcement_reactions cascade;

alter table public.announcements
    drop column if exists comments_enabled,
    drop column if exists reactions_enabled;

commit;
