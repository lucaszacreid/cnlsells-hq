// Creates/updates the database tables. Safe to run on every deploy (idempotent).
import postgres from 'postgres';

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!url) {
  console.log('[migrate] No DATABASE_URL set - skipping migrations.');
  process.exit(0);
}
const local = /localhost|127\.0\.0\.1/.test(url);
const sql = postgres(url, { ssl: local ? false : 'require', max: 1, prepare: false, onnotice: () => {} });

// company defaults for a fresh database (set per Vercel project)
const BN = process.env.NEXT_PUBLIC_BRAND_NAME || 'Butterflybrands';
const LN = process.env.BRAND_LEGAL_NAME || (process.env.NEXT_PUBLIC_BRAND_NAME ? process.env.NEXT_PUBLIC_BRAND_NAME.toUpperCase() + ' LTD' : 'BUTTERFLYBRANDS LTD');
const TA = process.env.BRAND_TIKTOK_ACCOUNT ?? (process.env.NEXT_PUBLIC_BRAND_NAME ? '' : 'CNL Sells');
const lit = v => `'${String(v).replace(/'/g, "''")}'`;
// Other companies start blank: never carry the original company's address or accountant into a new copy.
const ORIG = !process.env.NEXT_PUBLIC_BRAND_NAME;
const ADDR = ORIG ? '3 Dava Street, Glasgow' : '', ACC = ORIG ? 'Burgoyne Carey Accountants' : '';

const statements = `
create table if not exists users (
  id serial primary key, email text unique not null, name text not null,
  password_hash text not null, role text not null default 'staff', created_at timestamptz default now());

create table if not exists settings (
  id int primary key default 1, business_name text default ${lit(BN)}, legal_name text default ${lit(LN)},
  address text default ${lit(ADDR)}, accountant text default ${lit(ACC)},
  accountant_email text default '', company_number text default '', utr text default '',
  incorporation_date date, year_end_month int default 3, year_end_day int default 31,
  confirmation_date date, cash_balance_pence bigint default 0, cash_balance_date date,
  vat_registered boolean default false, constraint one_row check (id = 1));
insert into settings (id) values (1) on conflict do nothing;

create table if not exists stock_invoices (
  id serial primary key, supplier text not null, invoice_no text default '', description text default '',
  order_date date not null default current_date, expected_date date, received_date date, due_date date,
  status text not null default 'preorder', units int not null default 0, total_pence bigint not null default 0,
  notes text default '', created_at timestamptz default now());

create table if not exists invoice_payments (
  id serial primary key, invoice_id int not null references stock_invoices(id) on delete cascade,
  date date not null default current_date, amount_pence bigint not null, method text default '', note text default '');

create table if not exists streams (
  id serial primary key, date date not null default current_date, title text default '',
  items_sold int default 0, parcels int default 0, gross_pence bigint default 0, fees_pence bigint default 0,
  shipping_pence bigint default 0, refunds_pence bigint default 0, payout_pence bigint default 0,
  payout_date date, cogs_pence bigint, source text default 'manual', notes text default '', created_at timestamptz default now());

create table if not exists stream_stock (
  id serial primary key, stream_id int not null references streams(id) on delete cascade,
  invoice_id int not null references stock_invoices(id) on delete cascade, units int not null);

create table if not exists overheads (
  id serial primary key, name text not null, category text not null default 'Overheads',
  amount_pence bigint not null, frequency text not null default 'monthly', next_due date, active boolean default true);

create table if not exists expenses (
  id serial primary key, date date not null default current_date, category text not null,
  supplier text default '', description text default '', amount_pence bigint not null, vat_pence bigint default 0,
  method text default '', overhead_id int references overheads(id) on delete set null, created_at timestamptz default now());

create table if not exists people (
  id serial primary key, name text not null, role text default '', rate_type text default 'hourly',
  rate_pence bigint default 0, active boolean default true, notes text default '');

create table if not exists shifts (
  id serial primary key, person_id int not null references people(id) on delete cascade,
  date date not null default current_date, hours numeric(6,2) default 0, pay_pence bigint not null default 0,
  paid boolean default false, paid_date date, notes text default '');

create table if not exists attachments (
  id serial primary key, entity text not null, entity_id int not null, url text not null,
  filename text not null, size int default 0, uploaded_at timestamptz default now());
create index if not exists attachments_entity on attachments(entity, entity_id);

alter table people add column if not exists user_id int references users(id) on delete set null;

create table if not exists rota (
  id serial primary key, person_id int not null references people(id) on delete cascade, date date not null,
  start_time text not null default '', end_time text not null default '', notes text default '',
  shift_id int references shifts(id) on delete set null, created_at timestamptz default now());

create table if not exists customers (
  id serial primary key, name text not null, business text default '', email text default '', phone text default '',
  address text default '', notes text default '', referred_by int references customers(id) on delete set null, created_at timestamptz default now());

create table if not exists wholesale_deals (
  id serial primary key, customer_id int not null references customers(id), date date not null default current_date,
  invoice_no text default '', description text default '', units int default 0, total_pence bigint not null default 0,
  credit_used_pence bigint not null default 0, cost_pence bigint, due_date date, delivered_date date,
  status text not null default 'agreed', notes text default '', created_at timestamptz default now());

create table if not exists deal_payments (
  id serial primary key, deal_id int not null references wholesale_deals(id) on delete cascade,
  date date not null default current_date, amount_pence bigint not null, method text default '', note text default '');

create table if not exists deal_stock (
  id serial primary key, deal_id int not null references wholesale_deals(id) on delete cascade,
  invoice_id int not null references stock_invoices(id) on delete cascade, units int not null);

create table if not exists referral_credits (
  id serial primary key, customer_id int not null references customers(id) on delete cascade, kind text not null,
  amount_pence bigint not null, date date not null default current_date, referred_customer_id int references customers(id) on delete set null,
  deal_id int references wholesale_deals(id) on delete set null, expense_id int references expenses(id) on delete set null,
  note text default '', created_at timestamptz default now());

alter table settings add column if not exists referral_mode text default 'fixed';
alter table settings add column if not exists referral_value numeric(10,2) default 10;
alter table settings add column if not exists referral_first_only boolean default true;

alter table streams add column if not exists room_id text;
alter table streams add column if not exists start_at text;
alter table streams add column if not exists end_at text;
alter table streams add column if not exists duration_mins int;
alter table streams add column if not exists orders int;
alter table streams add column if not exists customers int;
alter table streams add column if not exists views int;
alter table streams add column if not exists impressions int;
alter table streams add column if not exists new_followers int;
alter table streams add column if not exists likes int;
alter table streams add column if not exists comments int;
alter table streams add column if not exists shares int;
create unique index if not exists streams_room_id on streams(room_id) where room_id is not null;

alter table settings add column if not exists fee_pct numeric(5,2);

alter table stock_invoices add column if not exists net_pence bigint;
alter table stock_invoices add column if not exists vat_pence bigint default 0;
alter table stock_invoices add column if not exists billed_to text default '';
create table if not exists stock_invoice_lines (
  id serial primary key, invoice_id int not null references stock_invoices(id) on delete cascade, sku text default '',
  description text not null default '', qty numeric(12,2) default 0, unit_pence bigint default 0, net_pence bigint default 0,
  vat_pence bigint default 0, is_charge boolean default false, position int default 0);

create table if not exists platform_payouts (
  id serial primary key, platform text not null, amount_pence bigint not null, date date not null,
  initiated_at text default '', completed_at text default '', status text default '', ext_key text unique,
  notes text default '', created_at timestamptz default now());
alter table wholesale_deals add column if not exists deal_type text not null default 'stock';

alter table streams add column if not exists platform text not null default 'tiktok';

alter table settings add column if not exists tiktok_account text default ${lit(TA)};
alter table settings add column if not exists pay_account_name text default '';
alter table settings add column if not exists pay_sort_code text default '';
alter table settings add column if not exists pay_account_no text default '';
alter table settings add column if not exists invoice_email text default '';
alter table settings add column if not exists invoice_terms_days int default 14;
alter table settings alter column business_name set default ${lit(BN)};
alter table settings alter column legal_name set default ${lit(LN)};
update settings set legal_name = ${lit(LN)} where legal_name is null or legal_name ilike 'cnl sells%';
update settings set business_name = ${lit(BN)} where business_name is null or business_name ilike 'cnl sells%';

alter table stock_invoice_lines add column if not exists sold_as int not null default 1;
alter table settings add column if not exists target_margin numeric(5,2) default 50;
alter table settings add column if not exists margin_basis text default 'stock';
alter table settings add column if not exists stock_count int;
alter table settings add column if not exists stock_count_date date;
alter table settings add column if not exists shelf_cost_pence bigint;
alter table settings add column if not exists opening_stock_pence bigint default 0;

create table if not exists expected_receipts (
  id serial primary key, date date not null, amount_pence bigint not null, source text default '', note text default '',
  status text not null default 'expected', bank_txn_id int, created_at timestamptz default now());

create table if not exists suppliers (
  id serial primary key, name text not null unique, contact text default '', email text default '', phone text default '',
  terms_days int, target_cpu_pence bigint, notes text default '', created_at timestamptz default now());
insert into suppliers (name) select distinct supplier from stock_invoices where supplier <> '' on conflict (name) do nothing;

alter table wholesale_deals add column if not exists stage text not null default 'agreed';
alter table wholesale_deals add column if not exists supplier text default '';
alter table wholesale_deals add column if not exists supplier_cpu_pence bigint;
alter table wholesale_deals add column if not exists expected_date date;
alter table wholesale_deals add column if not exists track_token text unique;
alter table wholesale_deals add column if not exists deposit_pence bigint not null default 0;
alter table wholesale_deals add column if not exists deposit_due date;
alter table wholesale_deals add column if not exists stage_dates jsonb not null default '{}'::jsonb;
update wholesale_deals set stage = case when status = 'cancelled' then 'cancelled' when status = 'delivered' then 'delivered' else stage end where stage = 'agreed';
create table if not exists deal_costs (
  id serial primary key, deal_id int not null references wholesale_deals(id) on delete cascade, kind text not null default 'supplier',
  description text default '', amount_pence bigint not null, paid_date date, created_at timestamptz default now());
create table if not exists deal_events (
  id serial primary key, deal_id int not null references wholesale_deals(id) on delete cascade, at timestamptz default now(),
  stage text default '', note text default '', public boolean not null default true);

create table if not exists bank_txns (
  id serial primary key, date date not null, description text not null default '', amount_pence bigint not null,
  balance_pence bigint, ext_key text unique, category text default '', status text not null default 'new',
  link_type text default '', link_id int, note text default '', created_at timestamptz default now());
create index if not exists bank_txns_date on bank_txns(date);

create table if not exists deal_lines (
  id serial primary key, deal_id int not null references wholesale_deals(id) on delete cascade,
  description text not null default '', qty int not null default 0, unit_pence bigint not null default 0, created_at timestamptz default now());
alter table settings add column if not exists sale_terms text default '';

create table if not exists academy_groups (
  id serial primary key, name text not null, age_band text default '', coach text default '', weekday int, start_time text default '',
  venue text default '', monthly_fee_pence bigint default 0, active boolean default true, notes text default '');
create table if not exists players (
  id serial primary key, first_name text not null, last_name text default '', dob date, group_id int references academy_groups(id) on delete set null,
  parent_name text default '', parent_phone text default '', parent_email text default '', emergency_contact text default '',
  medical text default '', photo_consent boolean default false, joined date default current_date, status text default 'active',
  fee_pence bigint, position text default '', notes text default '', created_at timestamptz default now());
create table if not exists academy_sessions (
  id serial primary key, date date not null, group_id int references academy_groups(id) on delete set null, kind text default 'training',
  start_time text default '', venue text default '', coach text default '', notes text default '');
create table if not exists attendance (
  session_id int not null references academy_sessions(id) on delete cascade, player_id int not null references players(id) on delete cascade,
  present boolean default true, primary key (session_id, player_id));
create table if not exists player_fees (
  id serial primary key, player_id int not null references players(id) on delete cascade, date date not null default current_date,
  period text, description text default '', amount_pence bigint not null default 0, due_date date,
  paid_pence bigint default 0, paid_date date, method text default '', created_at timestamptz default now());
create unique index if not exists player_fees_period on player_fees (player_id, period) where period is not null;

create table if not exists tiktok_auth (
  id int primary key default 1, shop_id text default '', shop_name text default '', shop_cipher text default '', seller_name text default '',
  access_token text default '', access_expires timestamptz, refresh_token text default '', refresh_expires timestamptz,
  last_sync timestamptz, last_error text default '', updated_at timestamptz default now());
create table if not exists live_sessions (
  id serial primary key, started_at timestamptz not null default now(), ended_at timestamptz, title text default '',
  cpu_pence int default 0, fee_pct numeric default 5.1, break_even_pence int default 0, stream_id int, practice boolean default false);
create table if not exists live_orders (
  order_id text primary key, session_id int references live_sessions(id) on delete set null, created_at timestamptz not null,
  status text default '', buyer text default '', items int default 1, title text default '',
  subtotal_pence int default 0, shipping_pence int default 0, seller_discount_pence int default 0, total_pence int default 0,
  practice boolean default false, updated_at timestamptz default now());
create index if not exists live_orders_session on live_orders (session_id, created_at);

create table if not exists live_events (
  id serial primary key, session_id int not null references live_sessions(id) on delete cascade, at timestamptz not null default now(),
  kind text not null, note text default '');
alter table streams add column if not exists giveaways int default 0;
alter table live_orders add column if not exists is_live boolean default false;
alter table live_orders add column if not exists lines jsonb default '[]'::jsonb;
alter table live_orders add column if not exists platform text default 'tiktok';
create table if not exists product_costs (id serial primary key, sku text default '', name text default '', cost_pence int not null default 0, updated_at timestamptz default now());
create unique index if not exists product_costs_sku on product_costs (lower(sku)) where sku <> '';
create table if not exists cost_rules (id serial primary key, keyword text not null, cost_pence int not null default 0, note text default '', created_at timestamptz default now());
create table if not exists session_lots (id serial primary key, session_id int not null references live_sessions(id) on delete cascade, lot_from int not null, lot_to int not null, cost_pence int not null, label text default '');
alter table settings add column if not exists default_cost_pct numeric default 0;
create table if not exists overlay_state (
  id int primary key default 1, token text not null default md5(random()::text || clock_timestamp()::text), sizes text default '', auction_mode text default 'regular',
  countdown_until timestamptz, countdown_label text default 'Next giveaway', tips_on boolean default true, popups_on boolean default true,
  tip_custom text default 'New here? Tap Custom Bid and set the most you''d pay. It bids for you, one step at a time, so you never miss out.',
  tip_sudden text default 'SUDDEN DEATH: no extra time. Whoever is highest when the timer hits 0 wins. Set your Custom Bid now!',
  tip_regular text default 'Bids in the last seconds add time, so there''s always a chance to come back in.',
  mode_changed_at timestamptz default now(), updated_at timestamptz default now());
insert into overlay_state (id) values (1) on conflict (id) do nothing;
create table if not exists customer_areas (outcode text primary key, orders int not null default 0, items int not null default 0, sales_pence bigint not null default 0, first_date date);
create table if not exists area_orders (order_id text primary key, outcode text not null, at timestamptz not null);
alter table settings add column if not exists areas_until timestamptz;
alter table settings add column if not exists areas_note text default '';
alter table live_orders add column if not exists outcode text;
-- Setup kit: equipment and supplies list with links (seeded per company from scripts/kits/<brand>.json)
create table if not exists invites (token text primary key default md5(random()::text || clock_timestamp()::text) || md5(random()::text), name text not null, role text not null default 'staff', created_at timestamptz default now(), used_at timestamptz, expires_at timestamptz default now() + interval '14 days');
create table if not exists kit_items (id serial primary key, section text default '', name text not null, note text default '', url text default '', sort int default 0, created_at timestamptz default now());
-- Buyer bins: each buyer gets a bin for the day; every lot they win goes in it
create table if not exists lot_log (id serial primary key, at timestamptz not null default now(), lot_no int, label text default '');
create index if not exists lot_log_at on lot_log (at);
create table if not exists live_bins (day date not null, buyer_key text not null, buyer text default '', bin_no int not null, packed_at timestamptz, created_at timestamptz default now(), primary key (day, buyer_key));
create unique index if not exists live_bins_no on live_bins (day, bin_no);
alter table live_orders add column if not exists buyer_id text;
alter table live_orders add column if not exists lot_no int;
alter table live_orders add column if not exists lot_label text;
alter table live_orders add column if not exists lot_set boolean default false;
alter table overlay_state add column if not exists brand_id int;
alter table overlay_state add column if not exists size_run text default '';
alter table overlay_state add column if not exists item_label text default '';
alter table overlay_state add column if not exists next_up text default '';
alter table overlay_state add column if not exists rrp text default '';
alter table overlay_state add column if not exists shop_logo text default '';
alter table overlay_state add column if not exists shop_logo_type text default 'image/png';
alter table overlay_state add column if not exists shop_logo_v int default 0;
alter table overlay_state add column if not exists logo_mono boolean default true;
alter table overlay_state add column if not exists lineup jsonb default '[]'::jsonb;
alter table overlay_state add column if not exists lineup_idx int default -1;
alter table overlay_state add column if not exists sheet_id int;
create table if not exists run_sheets (id serial primary key, name text not null, items jsonb not null default '[]'::jsonb, created_at timestamptz default now(), updated_at timestamptz default now());
update overlay_state set tip_custom = 'Want it? Tap Custom, type the most you''d pay and lock it in before the timer runs out.' where tip_custom like 'New here? Tap Custom Bid and set the most you%';
alter table overlay_state add column if not exists goal_target int default 0;
alter table overlay_state add column if not exists goal_label text default '';
alter table overlay_state add column if not exists goal_start timestamptz;
alter table overlay_state add column if not exists flash_until timestamptz;
alter table overlay_state add column if not exists flash_label text default '';
create table if not exists overlay_brands (id serial primary key, name text not null, logo text not null default '', logo_type text default 'image/png', created_at timestamptz default now());
alter table settings add column if not exists platform_fees jsonb default '{}'::jsonb;
alter table live_sessions add column if not exists auto boolean default false;
alter table streams add column if not exists bundles int default 0;
alter table streams add column if not exists giveaway_lift numeric;

create table if not exists deadlines_done (key text primary key, done_at timestamptz default now());
create table if not exists custom_deadlines (
  id serial primary key, title text not null, date date not null, notes text default '', done boolean default false);
`;

try {
  await sql.unsafe(statements);
  console.log('[migrate] Database is up to date.');
  // Seed this company's setup kit once, if it ships one and the list is empty
  try {
    const { readFileSync, existsSync } = await import('node:fs');
    const f = new URL(`./kits/${(process.env.NEXT_PUBLIC_BRAND_NAME || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`, import.meta.url);
    if (process.env.NEXT_PUBLIC_BRAND_NAME && existsSync(f)) {
      const [{ n }] = await sql`select count(*)::int n from kit_items`;
      if (!n) { const items = JSON.parse(readFileSync(f, 'utf8')); let i = 0; for (const it of items) await sql`insert into kit_items (section, name, note, url, sort) values (${it.section || ''}, ${it.name}, ${it.note || ''}, ${it.url || ''}, ${i++})`; console.log(`[migrate] Seeded setup kit (${items.length})`); }
    }
  } catch (e) { console.log('[migrate] Setup kit seed skipped:', e.message); }
  if (process.env.DEMO_SEED === '1') { const { seedDemo } = await import('./seed-demo.mjs'); await seedDemo(sql); }
} catch (e) {
  console.error('[migrate] Failed:', e.message);
  process.exit(1);
} finally {
  await sql.end();
}
