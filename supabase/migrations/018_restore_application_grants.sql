begin;

grant usage on schema public to authenticated;

grant select, insert, update, delete
on public.employees
to authenticated;

grant select
on public.profiles
to authenticated;

grant select
on public.roles
to authenticated;

grant select, insert, delete
on public.employee_roles
to authenticated;

grant select, insert, update, delete
on public.locations
to authenticated;

grant select, insert, update, delete
on public.announcements
to authenticated;

grant select, insert, delete
on public.announcement_targets
to authenticated;

grant select, insert, delete
on public.announcement_employee_exclusions
to authenticated;

grant select, insert
on public.announcement_acknowledgements
to authenticated;

grant select, insert, delete
on public.announcement_attachments
to authenticated;

grant execute on function public.current_employee_id()
to authenticated;

grant execute on function public.has_role(text)
to authenticated;

grant execute on function public.is_platform_admin()
to authenticated;

grant execute on function public.is_location_descendant(uuid, uuid)
to authenticated;

grant execute on function public.can_view_announcement(uuid)
to authenticated;

commit;
