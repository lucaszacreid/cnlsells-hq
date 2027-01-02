// Creates and updates FulfylLive's tables. Safe to run on every build.
import postgres from 'postgres';

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!url) { console.log('[migrate] No DATABASE_URL yet, skipping'); process.exit(0); }
const sql = postgres(url, { ssl: /localhost|127\.0\.0\.1/.test(url) ? false : 'require', max: 1, prepare: false });

await sql.unsafe(`
create table if not exists users (
  id serial primary key, email text unique not null, name text not null,
  password_hash text not null, role text not null default 'owner', created_at timestamptz default now());

create table if not exists settings (
  id int primary key default 1, shop_name text default '', fee_pct numeric default 9,
  default_cpu_pence int default 0, numbering text default 'auto', constraint one_row check (id = 1));
insert into settings (id) values (1) on conflict do nothing;

create table if not exists tiktok_auth (
  id int primary key default 1, access_token text, refresh_token text, access_expires timestamptz,
  refresh_expires timestamptz, seller_name text default '', shop_id text default '', updated_at timestamptz,
  shop_cipher text default '', shop_name text default '', last_sync timestamptz, last_error text default '',
  constraint one_tt check (id = 1));

create table if not exists streams (
  id serial primary key, title text not null default 'Live', started_at timestamptz not null default now(), ended_at timestamptz,
  cpu_pence int not null default 0, cpu_set boolean not null default false, fee_pct numeric not null default 9,
  practice boolean not null default false, auto boolean not null default false, lot_now int default 0);

create table if not exists stream_lots (
  id serial primary key, stream_id int not null references streams(id) on delete cascade,
  lot_from int not null, lot_to int not null, cost_pence int not null, label text default '');

create table if not exists lot_marks (id serial primary key, stream_id int references streams(id) on delete cascade, at timestamptz not null default now(), lot_no int);

create table if not exists orders (
  order_id text primary key, stream_id int references streams(id) on delete set null, created_at timestamptz not null,
  status text default '', buyer text default '', buyer_id text, items int default 1, title text default '', lines jsonb,
  subtotal_pence int default 0, total_pence int default 0, is_live boolean default false, practice boolean default false,
  lot_no int, lot_set boolean default false, updated_at timestamptz default now());
create index if not exists orders_created on orders (created_at);
create index if not exists orders_stream on orders (stream_id);

create table if not exists bins (
  day date not null, buyer_key text not null, buyer text default '', bin_no int not null, packed_at timestamptz,
  primary key (day, buyer_key), unique (day, bin_no));

create table if not exists leads (
  id serial primary key, name text default '', email text not null, handle text default '', orders_per_live text default '',
  source text default '', created_at timestamptz default now());

create table if not exists invites (token text primary key default md5(random()::text || clock_timestamp()::text) || md5(random()::text),
  name text not null, role text not null default 'staff', created_at timestamptz default now(), used_at timestamptz, expires_at timestamptz default now() + interval '14 days');
`);

console.log('[migrate] FulfylLive database is up to date');
await sql.end();
