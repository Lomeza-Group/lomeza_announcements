begin;

do $$
declare
    admin_role_id uuid;
    legacy_super_role_id uuid;
    legacy_admin_role_id uuid;
begin
    select id
    into admin_role_id
    from public.roles
    where code = 'admin';

    select id
    into legacy_super_role_id
    from public.roles
    where code = 'super_administrator';

    select id
    into legacy_admin_role_id
    from public.roles
    where code = 'administrator';

    if admin_role_id is null then
        if legacy_super_role_id is not null then
            update public.roles
            set
                code = 'admin',
                name = 'Admin',
                description = 'Full platform access.'
            where id = legacy_super_role_id
            returning id into admin_role_id;

            legacy_super_role_id := null;
        else
            insert into public.roles (code, name, description)
            values ('admin', 'Admin', 'Full platform access.')
            returning id into admin_role_id;
        end if;
    end if;

    if legacy_super_role_id is not null then
        insert into public.employee_roles (employee_id, role_id)
        select employee_id, admin_role_id
        from public.employee_roles
        where role_id = legacy_super_role_id
        on conflict do nothing;

        delete from public.employee_roles
        where role_id = legacy_super_role_id;

        delete from public.roles
        where id = legacy_super_role_id;
    end if;

    if legacy_admin_role_id is not null then
        insert into public.employee_roles (employee_id, role_id)
        select employee_id, admin_role_id
        from public.employee_roles
        where role_id = legacy_admin_role_id
        on conflict do nothing;

        delete from public.employee_roles
        where role_id = legacy_admin_role_id;

        delete from public.roles
        where id = legacy_admin_role_id;
    end if;
end $$;

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select public.has_role('admin');
$$;

create or replace function public.validate_role_assignment()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    assigned_role_code text;
begin
    select code
    into assigned_role_code
    from public.roles
    where id = new.role_id;

    if assigned_role_code = 'admin' then
        if coalesce(auth.role(), '') <> 'service_role'
           and auth.uid() is not null
           and not public.has_role('admin') then
            raise exception
                'Only admins can assign the admin role.';
        end if;
    end if;

    return new;
end;
$$;

commit;
