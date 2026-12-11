begin;

drop policy if exists "Publishers can view announcement acknowledgements"
on public.announcement_acknowledgements;

create policy "Authors and admins can view acknowledgement details"
on public.announcement_acknowledgements
for select
to authenticated
using (
    public.is_platform_admin()
    or exists (
        select 1
        from public.announcements announcement
        where announcement.id = announcement_acknowledgements.announcement_id
          and announcement.author_id = public.current_employee_id()
    )
);

commit;
