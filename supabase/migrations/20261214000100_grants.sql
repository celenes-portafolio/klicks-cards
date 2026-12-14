-- Table privileges. Newer Supabase projects do not grant them to the API roles by default.
-- Grants only open the door; Row Level Security (previous migration) still decides which ROWS each role sees:
--   anon          → active products, active zones, public settings (nothing else: no policy = no rows)
--   authenticated → everything, but only if is_admin() is true
grant usage on schema public to anon, authenticated, service_role;

grant select on public.settings, public.products, public.shipping_zones to anon;

grant select, insert, update, delete on
  public.settings, public.admins, public.customers, public.products, public.shipping_zones,
  public.orders, public.order_items, public.changes
to authenticated;
grant select on public.audit_log to authenticated;

grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

grant execute on function public.is_admin() to authenticated, anon;
grant execute on function public.purge_expired_data() to service_role;
