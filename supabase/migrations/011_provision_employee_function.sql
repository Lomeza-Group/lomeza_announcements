begin;

create or replace function public.provision_employee(
    target_email text,
    target_full_name text,
    target_location_code text,
    target_role_code text default 'employee',
    target_employee_number text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    auth_user_id uuid;
    employee_id uuid;
    location_id uuid;
    role_id uuid;
    employee_number_value text;
begin
    if target_email is null or length(trim(target_email)) = 0 then
        raise exception 'Email is required.';
    end if;

    if target_full_name is null or length(trim(target_full_name)) = 0 then
        raise exception 'Full name is required.';
    end if;

    select id
    into auth_user_id
    from auth.users
    where lower(email) = lower(trim(target_email))
    limit 1;

    if auth_user_id is null then
        raise exception 'No Supabase Auth user exists for %.', target_email;
    end if;

    select id
    into location_id
    from public.locations
    where lower(code) = lower(trim(target_location_code))
      and is_active = true
      and is_assignable = true
    limit 1;

    if location_id is null then
        raise exception
            'No active, assignable location exists for code %.',
            target_location_code;
    end if;

    if exists (
        select 1
        from public.profiles
        where id = auth_user_id
    ) then
        raise exception 'This Auth user already has an employee profile.';
    end if;

    if exists (
        select 1
        from public.employees
        where lower(company_email) = lower(trim(target_email))
    ) then
        raise exception 'An employee with this email already exists.';
    end if;

    employee_number_value := coalesce(
        nullif(trim(target_employee_number), ''),
        'LMS-' || upper(
            substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)
        )
    );

    insert into public.employees (
        employee_number,
        full_name,
        company_email,
        location_id
    )
    values (
        employee_number_value,
        trim(target_full_name),
        lower(trim(target_email)),
        location_id
    )
    returning id into employee_id;

    insert into public.profiles (id, employee_id)
    values (auth_user_id, employee_id);

    if target_role_code is not null
       and length(trim(target_role_code)) > 0
       and lower(trim(target_role_code)) <> 'employee' then
        select id
        into role_id
        from public.roles
        where lower(code) = lower(trim(target_role_code))
        limit 1;

        if role_id is null then
            raise exception 'Role % does not exist.', target_role_code;
        end if;

        insert into public.employee_roles (employee_id, role_id)
        values (employee_id, role_id)
        on conflict do nothing;
    end if;

    return employee_id;
end;
$$;

revoke all on function public.provision_employee(
    text,
    text,
    text,
    text,
    text
) from public, anon, authenticated;

grant execute on function public.provision_employee(
    text,
    text,
    text,
    text,
    text
) to service_role;

commit;
