// Fills an EMPTY database with made-up example data for the public demo HQ.
// Runs from migrate.mjs only when DEMO_SEED=1 and there are no users yet. Nothing here is real.
import bcrypt from 'bcryptjs';

let s = 20261218;
const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
const between = (a, b) => a + rnd() * (b - a);
const int = (a, b) => Math.round(between(a, b));
const pick = (xs) => xs[Math.floor(rnd() * xs.length)];
const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (d, n) => { const x = new Date(d); x.setUTCDate(x.getUTCDate() + n); return x; };
const p = (pounds) => Math.round(pounds * 100);

async function seedAreas(sql) {
  const [{ c }] = await sql`select count(*)::int c from customer_areas`;
  if (c > 0) return;
  const fs = await import('fs');
  const geo = JSON.parse(fs.readFileSync(new URL('../src/lib/geo/uk-outcodes.json', import.meta.url)));
  const today = new Date();
  for (const [pc, g] of Object.entries(geo)) {
    const pop = g[3] || 0; if (!pop) continue;
    const chance = /^(LN|ME|CH|CB|OX|EX|IV|LL|SR|YO|BA|TR|DH)\d/.test(pc) ? 0.04 : Math.min(0.85, 0.06 + pop / 70000); if (rnd() > chance) continue;
    const orders = Math.max(1, Math.round((pop / 1800) * (0.4 + rnd() * 1.6) * (/^(M|G|B|L|LS|BT|CF|NE|PA)\d/.test(pc) ? 2.2 : 1)));
    const first = new Date(today.getTime() - Math.round(20 + rnd() * 320) * 864e5).toISOString().slice(0, 10);
    await sql`insert into customer_areas (outcode, orders, items, sales_pence, first_date) values (${pc}, ${orders}, ${Math.round(orders * 1.3)}, ${orders * (900 + Math.round(rnd() * 800))}, ${first})`;
  }
  await sql`update settings set areas_until = now(), areas_note = 'Made-up demo data' where id = 1`;
}

export async function seedDemo(sql) {
  await seedAreas(sql);
  const [{ n }] = await sql`select count(*)::int n from users`;
  if (n > 0) {
    // keep demo LIVE stats believable (older seeds had too few views for their likes and comments)
    await sql`update streams set views = greatest(views, items_sold * 80) where views is not null and platform = 'tiktok'`;
    await sql`update streams set likes = least(likes, views * 2), comments = least(comments, round(views * 0.12)), shares = least(shares, round(views * 0.015)) where views is not null`;
    return;
  }
  console.log('[demo] Seeding example data…');
  const today = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
  const start = addDays(today, -350);
  const growth = (d) => 0.45 + 0.75 * ((d - start) / (today - start)); // business grows over the year

  await sql`insert into users (email, name, password_hash, role) values ('demo@butterflybrands.demo', 'Demo Owner', ${await bcrypt.hash('demo1234', 10)}, 'owner')`;
  await sql`update settings set business_name = 'Butterflybrands', legal_name = 'BUTTERFLYBRANDS LTD (DEMO)', address = '1 Example Street, Glasgow, G1 1AA',
    accountant = 'Example Accountants', company_number = 'SC000000', utr = '0000000000', incorporation_date = ${iso(addDays(start, -300))},
    year_end_month = 3, year_end_day = 31, vat_registered = true, fee_pct = 5.1, target_margin = 50, tiktok_account = 'Demo Shop',
    pay_account_name = 'BUTTERFLYBRANDS LTD', pay_sort_code = '00-00-00', pay_account_no = '00000000', invoice_terms_days = 14,
    stock_count = 14820, stock_count_date = ${iso(today)} where id = 1`;

  // suppliers + stock invoices (about two a month)
  const sups = [['Mill Lane Clearance Ltd', 'Sarah', 14, 520], ['Pennine Surplus Co', 'Dev', 7, 610], ['Harbour Stock Ltd', 'Marie', 0, 880], ['Northgate Brands Outlet', 'Tom', 30, 450]];
  for (const [name, contact, terms, cpu] of sups) await sql`insert into suppliers (name, contact, email, phone, terms_days, target_cpu_pence, notes) values (${name}, ${contact}, ${contact.toLowerCase() + '@example.com'}, '0161 000 0000', ${terms}, ${cpu}, 'Example supplier') on conflict (name) do nothing`;
  const products = [['Mens hoodies, mixed sizes', 5.4], ['Crew neck knitted jumpers', 4.5], ['Branded knitwear', 9.0], ['Short sleeve polo shirts', 7.5], ['Ladies joggers', 4.0], ['Puffer jackets', 11.0], ['Graphic t-shirts', 2.8], ['Beanies & accessories', 1.6]];
  const invoices = [];
  let invNo = 410000;
  for (let d = addDays(start, -10); d < today; d = addDays(d, int(11, 18))) {
    const sup = pick(sups)[0];
    const lines = Array.from({ length: int(2, 4) }, () => { const [desc, cost] = pick(products); return { desc, qty: Math.round(int(250, 1100) * (0.75 + growth(d))), unit: p(cost) }; });
    const net = lines.reduce((a, l) => a + l.qty * l.unit, 0), vat = Math.round(net * 0.2), units = lines.reduce((a, l) => a + l.qty, 0);
    const recent = (today - d) / 864e5 < 6;
    const [inv] = await sql`insert into stock_invoices (supplier, invoice_no, description, order_date, expected_date, received_date, status, units, total_pence, net_pence, vat_pence, billed_to)
      values (${sup}, ${'SIN' + invNo++}, ${lines.map(l => l.desc).join(', ')}, ${iso(d)}, ${iso(addDays(d, 4))}, ${recent ? null : iso(addDays(d, 4))}, ${recent ? 'in_transit' : 'received'}, ${units}, ${net + vat}, ${net}, ${vat}, 'BUTTERFLYBRANDS LTD') returning id`;
    let pos = 0;
    for (const l of lines) await sql`insert into stock_invoice_lines (invoice_id, description, qty, unit_pence, net_pence, vat_pence, position) values (${inv.id}, ${l.desc}, ${l.qty}, ${l.unit}, ${l.qty * l.unit}, ${Math.round(l.qty * l.unit * 0.2)}, ${pos++})`;
    await sql`insert into invoice_payments (invoice_id, date, amount_pence, method) values (${inv.id}, ${iso(d)}, ${net + vat}, 'Bank')`;
    invoices.push({ id: inv.id, d, total: net + vat, sup });
  }

  // TikTok streams (4–5 a week) and a weekly Whatnot show
  const titles = ['Hoodie madness', '£1 start auction', 'Knitwear drop', 'Polo Buy Now', 'Mystery bundles', 'Jumper Sunday', 'Late night steals', 'Black Friday mega', 'Puffer drop', 'Mixed clearance'];
  for (let d = new Date(start); d <= today; d = addDays(d, 1)) {
    const dow = d.getUTCDay(), g = growth(d);
    const live = dow === 0 || dow === 5 || dow === 6 || rnd() < 0.35;
    if (live) {
      const buyNow = rnd() < 0.2, hours = between(2.5, 6);
      const items = Math.round((buyNow ? 32 : 68) * hours * g * between(0.8, 1.2));
      const aov = buyNow ? between(19, 26) : between(10.5, 15.5);
      const gross = p(items * aov), fees = Math.round(gross * 0.051), refunds = Math.round(gross * between(0.01, 0.03));
      const startH = dow === 0 ? 19 : pick([13, 17, 19, 20, 21]);
      await sql`insert into streams (date, title, platform, items_sold, parcels, orders, customers, gross_pence, fees_pence, shipping_pence, refunds_pence, payout_pence, payout_date, source,
        start_at, duration_mins, views, impressions, new_followers, likes, comments, shares)
        values (${iso(d)}, ${pick(titles)}, 'tiktok', ${items}, ${Math.round(items * 0.82)}, ${Math.round(items * 0.82)}, ${Math.round(items * 0.6)}, ${gross}, ${fees}, ${Math.round(gross * 0.004)}, ${refunds}, ${gross - fees - refunds}, ${iso(addDays(d, 8))}, 'manual',
        ${iso(d) + ' ' + String(startH).padStart(2, '0') + ':00'}, ${Math.round(hours * 60)}, ${Math.round(items * between(60, 120))}, ${Math.round(items * between(400, 900))}, ${int(40, 600)}, ${Math.round(items * between(60, 180))}, ${Math.round(items * between(4, 12))}, ${Math.round(items * between(0.3, 1.5))})`;
    }
    if (dow === 3) {
      const items = Math.round(60 * g * between(0.8, 1.2)), gross = p(items * between(11, 16)), fees = Math.round(gross * 0.11);
      await sql`insert into streams (date, title, platform, items_sold, gross_pence, fees_pence, payout_pence, payout_date, source, duration_mins) values (${iso(d)}, 'Whatnot Wednesday', 'whatnot', ${items}, ${gross}, ${fees}, ${gross - fees}, ${iso(addDays(d, 3))}, 'manual', ${int(120, 200)})`;
    }
  }

  // wholesale customers and deals
  const buyers = [['Ryan Hughes', 'Northside Retail'], ['Aisha Malik', 'Clyde Clothing Co'], ['Ben Carter', 'Market Lane Sellers'], ['Chloe Grant', 'Eastgate Outlet'], ['Liam Doyle', 'Doyle Vintage'], ['Priya Shah', 'Second Rail Resale'], ['Owen Price', 'Price Point Stores'], ['Kate Moss', 'Lane & Loom']];
  const cust = [];
  for (const [name, business] of buyers) { const [c] = await sql`insert into customers (name, business, email, phone, address) values (${name}, ${business}, ${name.split(' ')[0].toLowerCase() + '@example.com'}, '07700 900000', 'Example address') returning id`; cust.push(c.id); }
  let dealNo = 1;
  for (let d = addDays(start, 10); d < today; d = addDays(d, int(9, 16))) {
    const [desc, cost] = pick(products), units = int(150, 800), sell = cost * between(1.25, 1.45), total = p(units * sell), costP = p(units * cost * 1.2);
    const age = (today - d) / 864e5, stage = age > 20 ? 'delivered' : age > 12 ? 'stock_in' : age > 6 ? 'buyer_paid' : 'agreed';
    const broker = rnd() < 0.5;
    const [deal] = await sql`insert into wholesale_deals ${sql({ customer_id: pick(cust), date: iso(d), invoice_no: 'BB-' + iso(d).slice(0, 4) + '-' + String(dealNo++).padStart(4, '0'), description: desc, units, total_pence: total,
      cost_pence: costP, status: stage === 'delivered' ? 'delivered' : 'agreed', stage, deal_type: broker ? 'broker' : 'stock', supplier: pick(sups)[0], supplier_cpu_pence: p(cost * 1.2),
      delivered_date: stage === 'delivered' ? iso(addDays(d, 10)) : null, due_date: iso(addDays(d, 14)), track_token: 'demo' + dealNo + Math.floor(rnd() * 1e9).toString(36),
      stage_dates: sql.json({ agreed: iso(d), ...(stage !== 'agreed' ? { buyer_paid: iso(addDays(d, 3)) } : {}), ...(stage === 'delivered' || stage === 'stock_in' ? { stock_in: iso(addDays(d, 7)) } : {}), ...(stage === 'delivered' ? { delivered: iso(addDays(d, 10)) } : {}) }) })} returning id`;
    await sql`insert into deal_lines (deal_id, description, qty, unit_pence) values (${deal.id}, ${desc}, ${units}, ${Math.round(total / units)})`;
    if (stage !== 'agreed') await sql`insert into deal_payments (deal_id, date, amount_pence, method) values (${deal.id}, ${iso(addDays(d, 3))}, ${total}, 'Bank')`;
    if (broker) await sql`insert into deal_costs (deal_id, kind, description, amount_pence, paid_date) values (${deal.id}, 'supplier', 'Supplier invoice', ${costP}, ${stage === 'agreed' ? null : iso(addDays(d, 4))}), (${deal.id}, 'carriage', 'Pallet delivery', ${p(85)}, ${stage === 'delivered' ? iso(addDays(d, 9)) : null})`;
    await sql`insert into deal_events (deal_id, at, stage, note) values (${deal.id}, ${iso(d)}, 'agreed', 'Deal agreed')`;
  }

  // running costs
  const ohs = [['Unit rent', 'Rent & premises', 1450, 'monthly'], ['Shopify & apps', 'Software & subscriptions', 89, 'monthly'], ['Phone & broadband', 'Phone & internet', 65, 'monthly'], ['Business insurance', 'Insurance', 1180, 'yearly'], ['Accountant', 'Accountancy & legal', 250, 'monthly'], ['Ring lights & kit lease', 'Equipment (stream kit, printers)', 120, 'monthly']];
  for (const [name, cat, amt, freq] of ohs) {
    const [o] = await sql`insert into overheads (name, category, amount_pence, frequency, next_due) values (${name}, ${cat}, ${p(amt)}, ${freq}, ${iso(addDays(today, int(2, 25)))}) returning id`;
    for (let d = new Date(start); d < today; d = addDays(d, freq === 'monthly' ? 30 : 365)) await sql`insert into expenses (date, category, supplier, description, amount_pence, method, overhead_id) values (${iso(d)}, ${cat}, ${name}, ${name}, ${p(amt)}, 'Card', ${o.id})`;
  }
  for (let d = new Date(start); d < today; d = addDays(d, 7)) {
    const g = growth(d);
    const cat = pick(['Travel & vehicle', 'Marketing & promotion', 'Office & sundries']);
    await sql`insert into expenses (date, category, supplier, description, amount_pence, method) values
      (${iso(d)}, 'Packaging & postage supplies', 'Example Packaging', 'Mailer bags, labels, tape', ${p(between(260, 420) * g)}, 'Card'),
      (${iso(addDays(d, 2))}, ${cat}, 'Various', 'Sundries', ${p(between(25, 120))}, 'Card')`;
  }

  // team and shifts
  const team = [['Jamie', 'Packer', 1250], ['Morgan', 'Packer', 1250], ['Casey', 'Host', 1800], ['Riley', 'Packer', 1200], ['Sam', 'Stream assistant', 1400]];
  for (const [name, role, rate] of team) {
    const [pp] = await sql`insert into people (name, role, rate_type, rate_pence, active) values (${name}, ${role}, 'hourly', ${rate}, true) returning id`;
    for (let d = addDays(start, int(0, 6)); d < today; d = addDays(d, int(2, 5))) {
      const h = between(4, 8), paid = (today - d) / 864e5 > 7;
      await sql`insert into shifts (person_id, date, hours, pay_pence, paid, paid_date) values (${pp.id}, ${iso(d)}, ${h.toFixed(2)}, ${Math.round(h * rate)}, ${paid}, ${paid ? iso(addDays(d, 5)) : null})`;
    }
    for (let i = 1; i <= 7; i += int(2, 3)) await sql`insert into rota (person_id, date, start_time, end_time) values (${pp.id}, ${iso(addDays(today, i))}, '12:00', '18:00')`;
  }

  // last two months of bank lines (already sorted), payouts and money expected
  let bal = p(84000);
  const bank = [];
  for (let d = addDays(today, -60); d <= today; d = addDays(d, 1)) {
    if (d.getUTCDay() === 2) { const a = p(between(16000, 26000)); bank.push([d, 'TikTok Shop payout', a, 'tiktok']); await sql`insert into platform_payouts (platform, amount_pence, date, status, ext_key) values ('tiktok', ${a}, ${iso(d)}, 'paid', ${'demo-' + iso(d)})`; }
    if (d.getUTCDay() === 5) bank.push([d, 'Whatnot payout', p(between(1500, 3000)), 'whatnot']);
    if (rnd() < 0.12) bank.push([d, 'Wholesale payment', p(between(6000, 22000)), 'cust']);
    if (rnd() < 0.08) bank.push([d, 'Supplier payment', -p(between(12000, 30000)), 'stockpay']);
    if (d.getUTCDay() === 1) bank.push([d, 'Team pay', -p(between(1800, 2600)), 'team']);
    if (rnd() < 0.3) bank.push([d, 'Card payment', -p(between(20, 400)), 'exp:Packaging & postage supplies']);
  }
  for (const [d, desc, amt, cat] of bank) { bal += amt; await sql`insert into bank_txns (date, description, amount_pence, balance_pence, ext_key, category, status, note) values (${iso(d)}, ${desc}, ${amt}, ${bal}, ${'demo' + Math.floor(rnd() * 1e12)}, ${cat}, 'recorded', '')`; }
  await sql`update settings set cash_balance_pence = ${bal}, cash_balance_date = ${iso(today)} where id = 1`;
  await sql`insert into expected_receipts (date, amount_pence, source, note) values (${iso(addDays(today, 2))}, ${p(21430)}, 'TikTok', 'Weekly payout'), (${iso(addDays(today, 5))}, ${p(18600)}, 'Northside Retail', 'Wholesale balance')`;
  await sql`insert into custom_deadlines (title, date, notes) values ('Stock take before year end', ${iso(addDays(today, 40))}, 'Count every rail')`;
  console.log('[demo] Done.');
}
