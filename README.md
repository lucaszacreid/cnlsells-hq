# CNL Sells HQ

Stock, sales, accounts, team hours, forecasting, UK deadlines and Pick & Pack for **CNL Sells Ltd** (3 Dava Street, Glasgow).

## What's in it
| Page | What it does |
|---|---|
| Dashboard | Revenue, profit, margin, total spend, money owed and tied up in stock, VAT threshold meter, 12-month chart, upcoming deadlines |
| Pick & Pack | Drop in the TikTok label PDF to get sorted, numbered labels and a sort sheet. "Save this stream to Sales" logs the sales |
| Sales & streams | Every stream: gross sales, TikTok fees, shipping, refunds, payout, cost of stock sold, profit |
| Wholesale | Direct stock sales: price, payments, delivery, stock batches used, profit, printable invoice, referral credit |
| Customers | Profiles with total spent, what they owe, who referred them, people they referred, and a referral credit ledger (earn, use on deals, pay out) |
| Stock & invoices | Pre-orders through to sold: amount owed per supplier, payments, due dates, units left, invoice uploads |
| Expenses | Quick add with receipt photo, monthly view by category, missing-receipt warnings |
| Overheads | Regular costs. "Log paid" turns one into an expense; they feed the forecast |
| Team & hours | Freelancers: shifts, hours, pay earned and owed, mark as paid. Staff logins can log their own hours |
| Forecast | Week-by-week cash against every supplier bill, overhead and wage, with what-if inputs |
| Reports & statements | P&L for any period, printable month-end statements for Burgoyne Carey, CSV of every transaction |
| Deadlines | Corporation Tax, CT600, Companies House accounts and confirmation statement, VAT registration watch, month-end close, your own reminders |

## Deploy on Vercel (one time, about 10 minutes)
1. **Import the repo:** in Vercel, go to Add New → Project → import `cnlsells-hq` from GitHub. Don't deploy yet if it asks; continue to step 2 first (a deploy without a database just skips migrations).
2. **Database:** open the project's **Storage** tab, then Create → **Neon** (Postgres). Connect it to all environments. This adds `DATABASE_URL`.
3. **File uploads:** in **Storage**, Create → **Blob** (Private) and connect it. This adds `BLOB_STORE_ID`. Files are private and only served to logged-in users.
4. *(Optional)* **Session secret:** sessions are signed with a key derived from the database URL. To use your own, add `SESSION_SECRET` (a long random string) in Settings → Environment Variables.
5. **Redeploy** (Deployments → ⋯ → Redeploy). The build creates all database tables automatically.
6. Open the site. The first visit asks you to create the **owner** login. Then fill in Settings with your company number, incorporation date, year end and confirmation statement date from Companies House.

Every push to `main` redeploys automatically.

## Run locally
```
npm install
cp .env.example .env.local   # fill in DATABASE_URL (Neon "pooled" URL works) and SESSION_SECRET
npm run migrate
npm run dev
```

## Notes
- Money is stored in pence. Dates are UK calendar dates.
- The Pick & Pack tool (`public/pickpack/index.html`) reads label PDFs entirely in the browser; customer addresses are never sent to the server. Only stream totals are saved when you press "Save this stream to Sales".
- The VAT threshold is set in `src/lib/finance.ts` (`VAT_THRESHOLD`, £90,000 for 2026/27).
- Figures are management information. Statutory accounts and tax returns are prepared by Burgoyne Carey.
