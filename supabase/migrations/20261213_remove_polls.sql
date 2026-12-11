begin;

drop function if exists public.save_announcement_poll(
    uuid, text, boolean, boolean, timestamptz, text, text[]
);

drop function if exists public.cast_poll_vote(uuid, uuid[]);

drop function if exists public.get_announcement_poll_responses(uuid[]);

drop table if exists public.announcement_poll_selections cascade;
drop table if exists public.announcement_poll_responses cascade;
drop table if exists public.announcement_poll_options cascade;
drop table if exists public.announcement_polls cascade;

commit;
