begin;

alter table public.announcements
    add column if not exists cover_image_path text,
    add column if not exists cover_image_alt text;

create table if not exists public.announcement_attachments (
    id uuid primary key default gen_random_uuid(),
    announcement_id uuid not null
        references public.announcements(id) on delete cascade,
    file_name text not null,
    file_path text not null unique,
    file_type text not null,
    file_size bigint not null
        check (file_size > 0 and file_size <= 20971520),
    uploaded_by uuid
        references public.employees(id) on delete set null,
    created_at timestamptz not null default now()
);

create index if not exists idx_announcement_attachments_announcement
    on public.announcement_attachments(announcement_id);

alter table public.announcement_attachments
    enable row level security;

grant select, insert, delete
on public.announcement_attachments
to authenticated;

create policy "Announcement viewers can view attachments"
on public.announcement_attachments
for select
to authenticated
using (
    public.can_view_announcement(announcement_id)
    or exists (
        select 1
        from public.announcements announcement
        where announcement.id = announcement_id
          and (
              announcement.author_id = public.current_employee_id()
              or public.is_platform_admin()
          )
    )
);

create policy "Authors and administrators can add attachments"
on public.announcement_attachments
for insert
to authenticated
with check (
    exists (
        select 1
        from public.announcements announcement
        where announcement.id = announcement_id
          and (
              announcement.author_id = public.current_employee_id()
              or public.is_platform_admin()
          )
    )
);

create policy "Authors and administrators can delete attachments"
on public.announcement_attachments
for delete
to authenticated
using (
    exists (
        select 1
        from public.announcements announcement
        where announcement.id = announcement_id
          and (
              announcement.author_id = public.current_employee_id()
              or public.is_platform_admin()
          )
    )
);

insert into storage.buckets (
    id,
    name,
    public,
    file_size_limit,
    allowed_mime_types
)
values (
    'announcement-files',
    'announcement-files',
    false,
    20971520,
    array[
        'image/jpeg',
        'image/png',
        'image/webp',
        'application/pdf',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.ms-powerpoint',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    ]
)
on conflict (id) do nothing;

create policy "Announcement files can be read by announcement viewers"
on storage.objects
for select
to authenticated
using (
    bucket_id = 'announcement-files'
    and exists (
        select 1
        from public.announcements announcement
        where announcement.id::text = (storage.foldername(name))[1]
          and (
              public.can_view_announcement(announcement.id)
              or announcement.author_id = public.current_employee_id()
              or public.is_platform_admin()
          )
    )
);

create policy "Authors and administrators can upload announcement files"
on storage.objects
for insert
to authenticated
with check (
    bucket_id = 'announcement-files'
    and exists (
        select 1
        from public.announcements announcement
        where announcement.id::text = (storage.foldername(name))[1]
          and (
              announcement.author_id = public.current_employee_id()
              or public.is_platform_admin()
          )
    )
);

create policy "Authors and administrators can delete announcement files"
on storage.objects
for delete
to authenticated
using (
    bucket_id = 'announcement-files'
    and exists (
        select 1
        from public.announcements announcement
        where announcement.id::text = (storage.foldername(name))[1]
          and (
              announcement.author_id = public.current_employee_id()
              or public.is_platform_admin()
          )
    )
);

commit;
