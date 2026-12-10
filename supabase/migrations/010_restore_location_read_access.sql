begin;

grant usage on schema public to authenticated;
grant select on public.locations to authenticated;

grant execute on function public.current_employee_id() to authenticated;
grant execute on function public.is_platform_admin() to authenticated;

drop policy if exists "Authenticated employees can view active locations"
on public.locations;

create policy "Authenticated employees can view active locations"
on public.locations
for select
to authenticated
using (
    is_active = true
    and public.current_employee_id() is not null
);

drop policy if exists "Administrators can manage locations"
on public.locations;

create policy "Administrators can manage locations"
on public.locations
for all
to authenticated
using (public.is_platform_admin())
with check (public.is_platform_admin());

commit;
