# Orbit Board

A responsive React + TypeScript team planning board backed by Supabase.

- Live app: https://orbit-board-seven.vercel.app
- GitHub: https://github.com/shivam9089/orbit-board (private)
- Production deployments: Vercel deploys commits pushed to `main`.

## Run locally

```sh
npm install
cp .env.example .env.local
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local`, then run:

```sh
npm run dev
```

Create a production bundle with `npm run build` and serve it locally with `npm run preview`.

## Features

- Responsive board layout with four sample columns and a mobile navigation drawer.
- Create and edit tasks with title, description, status, priority, label, and due date.
- Open task details, update status, delete tasks, and move tasks between columns by dragging.
- Search task text, filter by priority, and add columns.
- Keyboard shortcuts: `⌘/Ctrl + K` or `⌘/Ctrl + F` focuses board search; `N` opens a new-task form; `Escape` closes open panels/dialogs.
- Demo mode saves board changes in browser `localStorage` (`orbit-board-v1`). Use a fresh browser profile or clear that key to restore the starter board.
- Supabase mode supports sign-up/sign-in, session restore, workspace creation, and RLS-protected board reads and writes.

The starter members and activity shown in demo mode are sample data. The production Supabase URL and public browser key are configured in Vercel. The local `.env.local` file is intentionally ignored by Git.

## Supabase database setup

1. Create a Supabase project and copy `.env.example` to `.env.local`.
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from the project's API settings. These browser values are public; rely on RLS for data access and never use a service-role key here.
3. Apply `supabase/migrations/202610170001_initial_schema.sql` to the project (Supabase CLI `db push` or the SQL editor).
4. In Supabase Auth settings, set the Site URL to `https://orbit-board-seven.vercel.app` and allow that exact URL as a redirect. For local auth, also allow `http://localhost:5173`.
5. Restart Vite. Sign-up creates a profile; the browser shows a confirmation message when email confirmation is enabled. Sign-in restores an existing session and sign-out clears it.

## Next improvements

- Verify email confirmation, sign-in, workspace creation, card/column CRUD, comments, password reset, and sign-out with a real account.
- Add workspace invitations and cross-user live updates with Supabase Realtime.
- Add component and end-to-end test coverage.
- Split the JavaScript bundle to reduce the current Vite large-chunk warning.

Do not put a Supabase service-role key in frontend environment variables. The browser should use only the public project URL and anon/publishable key with Row Level Security enabled.
