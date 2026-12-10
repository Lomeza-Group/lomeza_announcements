begin;

insert into public.roles (code, name, description)
values (
    'noticeboard',
    'Noticeboard',
    'Read-only display access to the Digital Noticeboard for the assigned location.'
)
on conflict (code) do nothing;

commit;
