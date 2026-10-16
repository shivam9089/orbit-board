# Orbit Board

A responsive React + TypeScript planning board prototype. This is the application workspace described by `COLLABORATIVE_BOARD_PLAN.md`.

## Run locally

```sh
npm install
npm run dev
```

Create a production bundle with `npm run build` and serve it locally with `npm run preview`.

## Current prototype

- Responsive board layout with four sample columns and a mobile navigation drawer.
- Create and edit tasks with title, description, status, priority, label, and a sample due-date field.
- Open task details, update status, delete tasks, and move tasks between columns by dragging.
- Search task text and filter by priority.
- Add columns.
- Keyboard shortcuts: `⌘/Ctrl + K` or `⌘/Ctrl + F` focuses board search; `N` opens a new-task form; `Escape` closes open panels/dialogs.
- In demo mode, save board changes in browser `localStorage` (`orbit-board-v1`). Use a fresh browser profile or clear that key to restore the starter board.
- With Supabase configured, sign up/sign in, restore the session, create a workspace, and read/write cards and columns through Postgres under RLS.

The starter members and activity shown in demo mode are sample data. Sign-in, password reset, workspace creation, card/column persistence, comments, and RLS-backed workspace reads are implemented. Invitations, additional board management, filters beyond priority, and cross-user live updates remain to be built.

## Supabase authentication and database setup

1. Create a Supabase project and copy `.env.example` to `.env.local`.
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from the project's API settings. These browser values are public; rely on RLS for data access and never use a service-role key here.
3. Apply `supabase/migrations/202610170001_initial_schema.sql` to the project (Supabase CLI `db push` or the SQL editor).
4. In Supabase Auth settings, configure the site URL and local redirect URL for `http://localhost:5173`.
5. Restart Vite. Sign up creates a profile; the browser shows a confirmation message when email confirmation is enabled. Sign-in restores an existing session and sign-out clears it.

When backend settings are present, the auth screen is required. Authenticated users create or load a workspace; task and column changes persist to Postgres. Without settings, development mode keeps the local demo available; production mode shows setup instructions.

## Remaining work before a public launch

1. Configure local and production URLs in Supabase Authentication → URL Configuration. Set the site URL to the deployed origin and allow only the exact app callback origins you use.
2. Create a test account and verify email confirmation, sign in, workspace creation, card/column CRUD, comments, password reset, and sign out against Supabase.
3. Add workspace invitations and cross-user live updates with Supabase Realtime; these are not implemented yet.
4. Add component and end-to-end coverage, then deploy the built `dist/` directory to Vercel or Netlify with the two `VITE_SUPABASE_*` variables configured.

Do not put a Supabase service-role key in frontend environment variables. The browser should use only the public project URL and anon/publishable key with Row Level Security enabled.
