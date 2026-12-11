begin;

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select public.has_role('admin');
$$;

revoke all on function public.is_platform_admin() from public, anon;

grant execute on function public.is_platform_admin()
to authenticated;

drop policy if exists "Admins can view all employees"
on public.employees;

create policy "Admins can view all employees"
on public.employees
for select
to authenticated
using (public.has_role('admin'));

drop policy if exists "Admins can update employees"
on public.employees;

create policy "Admins can update employees"
on public.employees
for update
to authenticated
using (public.has_role('admin'))
with check (public.has_role('admin'));

drop policy if exists "Admins can manage locations"
on public.locations;

create policy "Admins can manage locations"
on public.locations
for all
to authenticated
using (public.has_role('admin'))
with check (public.has_role('admin'));

drop policy if exists "Admins can manage employee roles"
on public.employee_roles;

create policy "Admins can manage employee roles"
on public.employee_roles
for all
to authenticated
using (public.has_role('admin'))
with check (public.has_role('admin'));

drop policy if exists "Admins can view all profiles"
on public.profiles;

create policy "Admins can view all profiles"
on public.profiles
for select
to authenticated
using (public.has_role('admin'));

commit;
