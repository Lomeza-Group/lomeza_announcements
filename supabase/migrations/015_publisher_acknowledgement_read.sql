begin;

create policy "Publishers can view announcement acknowledgements"
on public.announcement_acknowledgements
for select
to authenticated
using (public.has_role('publisher'));

commit;
