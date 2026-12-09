# Bucket

Phone-first PWA to log and find every loose LEGO part you own.

Stack: React + TypeScript + Vite, vite-plugin-pwa. Later: Dexie (IndexedDB), Supabase (auth, Postgres, storage, edge functions), Rebrickable catalog, Brickognize photo ID.

```sh
npm install
npm run dev      # local dev
npm run build    # production build in dist/
```

Deployed on Cloudflare Pages from `main` (build `npm run build`, output `dist`).
