-- Klicks Digital Cards — initial schema.  Supabase project: klicks-cards (London).
-- Money is stored in pence (integer). RLS is ON for every table:
--   * anon (public builder)  -> may only read active products, active shipping zones and public settings
--   * admins                 -> full access through is_admin()
--   * clients                -> never touch tables directly; their edit token is checked inside Edge Functions
--   * Edge Functions use the service-role key (server only), which bypasses RLS.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- settings
create table public.settings (
  key text primary key,
  value jsonb not null,
  is_public boolean not null default false,   -- readable by the public builder
  description text,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- admins
create table public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
     and (
       coalesce((select (value)::text::boolean from public.settings where key = 'require_mfa'), false) = false
       or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
     );
$$;

-- ---------------------------------------------------------------- customers
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  company text,
  email text not null,
  phone text,
  created_at timestamptz not null default now()
);
create unique index customers_email_key on public.customers (lower(email));

-- ---------------------------------------------------------------- catalogue
create table public.products (
  id uuid primary key default gen_random_uuid(),
  name_en text not null,
  name_es text not null,
  desc_en text,
  desc_es text,
  price integer not null check (price >= 0),        -- pence
  photo_path text,                                   -- in bucket product-photos
  active boolean not null default true,
  sort_order integer not null default 0,
  has_nfc boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.shipping_zones (
  id uuid primary key default gen_random_uuid(),
  country text not null,
  zone text not null,
  cities text[] default '{}',
  carrier text not null,
  rate integer not null check (rate >= 0),           -- pence
  active boolean not null default true,
  sort_order integer not null default 0
);

-- ---------------------------------------------------------------- orders
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers(id) on delete cascade,
  config jsonb not null,
  status text not null default 'pending_payment' check (status in
    ('pending_payment','new_paid','in_review','awaiting_changes','published','cancelled')),
  lang text not null default 'en' check (lang in ('en','es')),
  currency text not null default 'GBP',
  card_price integer not null,
  extras_total integer not null default 0,
  shipping_cost integer not null default 0,
  amount_total integer not null,
  stripe_session_id text unique,
  stripe_payment_intent text,
  paid_at timestamptz,
  domain_type text not null default 'klicks' check (domain_type in ('klicks','custom')),
  custom_domain text,
  domain_repo text,                                   -- GitHub repo created for a custom domain
  domain_status text,                                 -- pending_dns | verified | https_ready | error
  slug text unique,
  published_url text,
  published_at timestamptz,
  first_published_at timestamptz,                     -- start of the free-changes period
  edit_token_hash text unique,                        -- sha256 of the private edit token (token itself is never stored)
  edit_token_revoked boolean not null default false,
  client_notes text,
  admin_notes text,
  contact_email text not null,
  terms_version text not null,
  terms_accepted_at timestamptz not null,
  terms_lang text not null,
  nfc_color text check (nfc_color in ('white','black')),   -- null = client does not want the free cards
  nfc_free_qty integer not null default 0,
  shipping_zone_id uuid references public.shipping_zones(id) on delete set null,
  shipping_address jsonb,                             -- personal data: only for shipping, purged after delivery
  shipping_status text not null default 'not_required' check (shipping_status in
    ('not_required','pending','nfc_programmed','shipped','delivered')),
  tracking_number text,
  shipped_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index orders_status_idx on public.orders (status);
create index orders_customer_idx on public.orders (customer_id);

-- Snapshot of each accessory at purchase time (price changes never alter paid orders)
create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  name_en text not null,
  name_es text not null,
  unit_price integer not null,
  quantity integer not null check (quantity > 0),
  has_nfc boolean not null default false
);

-- ---------------------------------------------------------------- change requests
create table public.changes (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  config jsonb not null,
  is_free boolean not null,
  amount integer not null default 0,
  stripe_session_id text unique,
  status text not null default 'pending_review' check (status in
    ('pending_payment','pending_review','approved','published','rejected')),
  client_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index changes_order_idx on public.changes (order_id);

-- ---------------------------------------------------------------- audit log
create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid,
  actor_email text,
  action text not null,
  entity text not null,
  entity_id text,
  details jsonb,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- triggers
create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger orders_touch before update on public.orders for each row execute function public.touch_updated_at();
create trigger changes_touch before update on public.changes for each row execute function public.touch_updated_at();
create trigger settings_touch before update on public.settings for each row execute function public.touch_updated_at();

-- Every change made from the admin panel (an authenticated admin) is logged automatically.
create or replace function public.log_admin_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  diff jsonb := '{}'::jsonb; k text; o jsonb; n jsonb;
begin
  if auth.uid() is null then return coalesce(new, old); end if;   -- service-role/functions log explicitly
  if tg_op = 'UPDATE' then
    o := to_jsonb(old); n := to_jsonb(new);
    for k in select jsonb_object_keys(n) loop
      if k not in ('updated_at','config') and (o -> k) is distinct from (n -> k) then
        diff := diff || jsonb_build_object(k, jsonb_build_object('from', o -> k, 'to', n -> k));
      end if;
    end loop;
    if (o -> 'config') is distinct from (n -> 'config') then diff := diff || '{"config":"edited"}'; end if;
    -- never copy personal data into the log
    diff := diff - 'shipping_address' - 'email' - 'phone' - 'edit_token_hash';
  end if;
  insert into public.audit_log (actor_id, actor_email, action, entity, entity_id, details)
  values (auth.uid(), auth.jwt() ->> 'email', lower(tg_op), tg_table_name,
          coalesce((to_jsonb(new) ->> 'id'), (to_jsonb(old) ->> 'id'), (to_jsonb(new) ->> 'key'), (to_jsonb(old) ->> 'key')),
          case when tg_op = 'UPDATE' then diff else null end);
  return coalesce(new, old);
end $$;
do $$ declare t text; begin
  foreach t in array array['orders','changes','customers','products','shipping_zones','settings','admins'] loop
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function public.log_admin_change()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------- RLS
alter table public.settings       enable row level security;
alter table public.admins         enable row level security;
alter table public.customers      enable row level security;
alter table public.products       enable row level security;
alter table public.shipping_zones enable row level security;
alter table public.orders         enable row level security;
alter table public.order_items    enable row level security;
alter table public.changes        enable row level security;
alter table public.audit_log      enable row level security;

create policy "public reads public settings" on public.settings for select to anon, authenticated using (is_public);
create policy "public reads active products" on public.products for select to anon, authenticated using (active);
create policy "public reads active zones"    on public.shipping_zones for select to anon, authenticated using (active);

create policy "admin all settings"   on public.settings       for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin read admins"    on public.admins         for select to authenticated using (public.is_admin() or user_id = auth.uid());
create policy "admin all customers"  on public.customers      for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin all products"   on public.products       for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin all zones"      on public.shipping_zones for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin all orders"     on public.orders         for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin all items"      on public.order_items    for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin all changes"    on public.changes        for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin read audit"     on public.audit_log      for select to authenticated using (public.is_admin());
-- (no insert/update/delete policy on audit_log: it can only be written by triggers and server functions)

-- ---------------------------------------------------------------- storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('order-assets', 'order-assets', false, 10485760, array['image/jpeg','image/png','image/webp']),
       ('product-photos', 'product-photos', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy "admin order assets" on storage.objects for all to authenticated
  using (bucket_id = 'order-assets' and public.is_admin()) with check (bucket_id = 'order-assets' and public.is_admin());
create policy "admin product photos write" on storage.objects for all to authenticated
  using (bucket_id = 'product-photos' and public.is_admin()) with check (bucket_id = 'product-photos' and public.is_admin());
-- product-photos is a public bucket: reading needs no policy. order-assets stays private (signed URLs only).

-- ---------------------------------------------------------------- data retention (UK GDPR)
create or replace function public.purge_expired_data() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r jsonb := coalesce((select value from settings where key = 'retention_days'), '{}'::jsonb);
  abandoned int := coalesce((r ->> 'abandoned')::int, 30);
  cancelled int := coalesce((r ->> 'cancelled')::int, 365);
  addr int := coalesce((r ->> 'address_after_delivery')::int, 60);
  n1 int; n2 int; n3 int;
begin
  delete from orders where status = 'pending_payment' and created_at < now() - make_interval(days => abandoned);
  get diagnostics n1 = row_count;
  delete from orders where status = 'cancelled' and updated_at < now() - make_interval(days => cancelled);
  get diagnostics n2 = row_count;
  update orders set shipping_address = null
   where shipping_address is not null and shipping_status = 'delivered' and delivered_at < now() - make_interval(days => addr);
  get diagnostics n3 = row_count;
  delete from customers c where not exists (select 1 from orders o where o.customer_id = c.id);
  insert into audit_log (action, entity, details) values ('purge', 'system', jsonb_build_object('abandoned', n1, 'cancelled', n2, 'addresses', n3));
  return jsonb_build_object('abandoned', n1, 'cancelled', n2, 'addresses', n3);
end $$;
revoke execute on function public.purge_expired_data() from public, anon, authenticated;
-- Images of deleted orders are removed by the `admin-tools` function (action purge_storage) — run it from the panel.
-- Schedule daily (enable the pg_cron extension in Dashboard > Database > Extensions first):
--   select cron.schedule('klicks-purge', '30 3 * * *', 'select public.purge_expired_data()');

-- ---------------------------------------------------------------- seed: settings (section 8)
insert into public.settings (key, value, is_public, description) values
  ('card_price',         '10000',                         true,  'PRECIO_TARJETA in pence (100.00 GBP)'),
  ('change_fee',         'null',                          true,  'PRECIO_CAMBIO in pence — PENDING, set before go-live'),
  ('currency',           '"GBP"',                         true,  'MONEDA'),
  ('free_change_months', '6',                             true,  'MESES_CAMBIOS_GRATIS'),
  ('max_free_changes',   '2',                             true,  'MAX_CAMBIOS_GRATIS'),
  ('contact_email',      '"hello@klickscreatives.co.uk"', true,  'Klicks contact email'),
  ('whatsapp',           '"+447521934523"',               true,  'WHATSAPP_KLICKS'),
  ('terms_version',      '"2026-12-v1"',                  true,  'VERSION_TERMINOS — bump when terms change'),
  ('terms_url',          '"https://klickscreatives.co.uk/terms"', true, 'Terms & conditions (document in preparation)'),
  ('privacy_url',        '"https://card-digital.klickscreatives.co.uk/app/legal/privacy.html"', true, 'Privacy policy'),
  ('nfc_colors',         '["white","black"]',             true,  'TARJETAS_NFC_COLORES'),
  ('nfc_free_qty',       '2',                             true,  'TARJETAS_NFC_GRATIS'),
  ('ship_country',       '"United Kingdom"',              true,  'PAIS_ENVIO'),
  ('brand_colors',       '{"orange":"#ff4000","black":"#000000","lightGrey":"#b4b3b3","darkGrey":"#252525"}', true, 'Klicks brand tokens'),
  ('min_scale',          '0.85',                          true,  'ESCALA_MINIMA on mobile'),
  ('design_tokens',      'null',                          true,  'Overrides merged over app/shared/design-tokens.json (null = use the file)'),
  ('require_mfa',        'false',                         true,  'Require authenticator-app 2FA for admins (public so the login screen knows to ask for it)'),
  ('retention_days',     '{"abandoned":30,"cancelled":365,"address_after_delivery":60}', false, 'Data deletion periods (days)'),
  ('cards_base_url',     '"https://card-digital.klickscreatives.co.uk"', true, 'Public URL of the cards repository'),
  ('github',             '{"owner":"","cards_repo":"","branch":"main","pages_host":""}', false, 'Where cards are published (owner = GitHub account/org)');

-- ---------------------------------------------------------------- seed: catalogue & shipping
insert into public.products (name_en, name_es, price, sort_order, has_nfc) values
  ('Sticker',        'Sticker',          100, 1, false),
  ('NFC keyring',    'Llavero NFC',      100, 2, true),
  ('Metal keyring',  'Llavero de metal', 100, 3, false),
  ('Wall board',     'Tablero de pared', 100, 4, true),
  ('Wristband',      'Manilla',          100, 5, true),
  ('Table board',    'Tablero de mesa',  100, 6, true);

insert into public.shipping_zones (country, zone, carrier, rate, sort_order) values
  ('United Kingdom', 'UK mainland', 'Royal Mail (pending)', 0, 1);
