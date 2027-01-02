# FulfylLive

Live-selling fulfilment for TikTok Shop sellers: buyer bins during the live, pack-out, labels in bin order, a floating pop-up and profit per stream.

- `/` public landing page with an interactive demo and early-access list (`leads` table)
- `/live` the seller's live screen: Profit, Bins, Pack out, Labels
- `/mini` the pop-up
- `/streams` history, each with its own cost per item

Stack: Next.js 15, Tailwind 4, Postgres (Neon). `npm run build` runs `scripts/migrate.mjs` first.

Environment: `DATABASE_URL`, `SESSION_SECRET` (optional), and for TikTok: `TIKTOK_APP_KEY`, `TIKTOK_APP_SECRET`, `TIKTOK_SERVICE_ID` or `TIKTOK_AUTH_URL`.

Live at https://fulfyllive.vercel.app (Vercel project `fulfyllive`, root directory `fulfyllive` in the cnlsells-hq repo).
