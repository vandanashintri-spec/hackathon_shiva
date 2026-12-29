create or replace function public.current_profile_district()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.district
  from public.profiles p
  where p.id = auth.uid()
    and p.is_active;
$$;

create or replace function public.can_read_profile(target_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin()
    or (
      public.is_supervisor()
      and exists (
        select 1
        from public.profiles target
        where target.id = target_profile_id
          and (
            target.district = public.current_profile_district()
            or exists (
              select 1
              from public.police_stations ps
              where ps.id = target.police_station_id
                and ps.district = public.current_profile_district()
            )
          )
      )
    );
$$;

revoke all on function public.current_profile_district() from public, anon, authenticated;
grant execute on function public.current_profile_district() to authenticated;
revoke all on function public.can_read_profile(uuid) from public, anon, authenticated;
grant execute on function public.can_read_profile(uuid) to authenticated;

drop policy if exists profiles_self_or_authorized_read on public.profiles;
drop policy if exists profiles_self_read on public.profiles;
drop policy if exists profiles_supervisor_admin_read on public.profiles;

create policy profiles_self_read on public.profiles
  for select to authenticated
  using (auth.uid() = id);

create policy profiles_supervisor_admin_read on public.profiles
  for select to authenticated
  using (public.can_read_profile(id));

drop policy if exists police_stations_authorized_read on public.police_stations;
create policy police_stations_authorized_read on public.police_stations
  for select to authenticated
  using (
    public.is_active_profile()
    and (
      public.is_admin()
      or district = public.current_profile_district()
    )
  );
