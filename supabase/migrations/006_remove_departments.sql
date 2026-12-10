begin;

alter table if exists public.employees
    drop column if exists department_id;

drop table if exists public.departments cascade;

commit;
