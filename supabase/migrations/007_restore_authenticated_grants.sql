begin;

grant usage on schema public to authenticated;

grant select on public.profiles to authenticated;
grant select on public.employees to authenticated;
grant select on public.roles to authenticated;
grant select on public.employee_roles to authenticated;
grant select on public.locations to authenticated;

grant execute on function public.current_employee_id() to authenticated;
grant execute on function public.has_role(text) to authenticated;
grant execute on function public.is_platform_admin() to authenticated;

commit;
