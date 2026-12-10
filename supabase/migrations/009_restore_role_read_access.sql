begin;

grant usage on schema public to authenticated;

grant select on public.employee_roles to authenticated;
grant select on public.roles to authenticated;

grant execute on function public.current_employee_id() to authenticated;
grant execute on function public.is_platform_admin() to authenticated;

drop policy if exists "Employees can view their own role assignments"
on public.employee_roles;

create policy "Employees can view their own role assignments"
on public.employee_roles
for select
to authenticated
using (
    employee_id = public.current_employee_id()
    or public.is_platform_admin()
);

drop policy if exists "Authenticated employees can view roles"
on public.roles;

create policy "Authenticated employees can view roles"
on public.roles
for select
to authenticated
using (
    public.current_employee_id() is not null
);

commit;
