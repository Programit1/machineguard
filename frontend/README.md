# MachineGuard Frontend (React 19 + Vite + Tailwind CSS v4)

Single-page industrial SCADA monitoring dashboard for MachineGuard.

## Local Development

```powershell
npm install
npm run dev
```

## Production Build & Linting

```powershell
npx oxlint src
npm run build
```

## Environment Variables

Configure in `frontend/.env` (locally) and in Vercel Project Settings:

- `VITE_SUPABASE_URL`: Supabase project URL
- `VITE_SUPABASE_ANON_KEY`: Supabase publishable anon key
- `VITE_API_URL`: Local FastAPI API URL for hybrid development (e.g. `http://localhost:8000/api`)
