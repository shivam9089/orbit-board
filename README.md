# Orbit Board

A responsive React + TypeScript team planning board backed by Supabase.

## Guides

- [User guide](docs/USER_GUIDE.md): app features and how to use them.
- [Technical and interview guide](docs/TECHNICAL_OVERVIEW.md): architecture, stack, database/security model, setup, limitations, and project explanation.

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
- Workspace owners can create expiring, single-use invitation links; invited users accept after signing in with the invited email address.
- Workspace member names are shown from profiles; board-scoped Supabase Realtime refreshes card, column, board, and activity changes and shows presence for people viewing the same board.
- Signed-in members can create, rename, reorder, and select boards; new boards include starter columns. Owners can archive boards while keeping at least one active board.
- Columns can be added, renamed, and reordered. Removing a column requires it to contain no cards.
- Board filters cover status, priority, label, assignee, and due date; task forms support assignment and label color.
- Card details show persisted comments with author and timestamp.

The starter members and activity shown in demo mode are sample data. The production Supabase URL and public browser key are configured in Vercel. The local `.env.local` file is intentionally ignored by Git.

## Supabase database setup

1. Create a Supabase project and copy `.env.example` to `.env.local`.
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from the project's API settings. These browser values are public; rely on RLS for data access and never use a service-role key here.
3. Apply both SQL migrations in order: `202610170001_initial_schema.sql`, then `202610180001_collaboration.sql` (Supabase CLI `db push` or the SQL editor). The second migration adds secure invitation and board-management RPCs, protects private board presence channels, and enables Realtime for board changes when the standard publication is available.
4. In Supabase Auth settings, set the Site URL to `https://orbit-board-seven.vercel.app` and allow that exact URL as a redirect. For local auth, allow the exact origin Vite prints. This workspace currently runs at `http://127.0.0.1:5173`, so add `http://127.0.0.1:5173/**`; also add `http://localhost:5173/**` if you use that hostname.
5. In **Authentication → Providers → Email**, make sure sign-ups are enabled. Email confirmation can stay enabled; unconfirmed accounts must follow the email link before signing in.
6. Configure SMTP under **Authentication → SMTP Settings** to send confirmation emails to arbitrary addresses. Supabase's built-in sender is limited to project team addresses and has a low hourly cap, so a successful local sign-up does not guarantee delivery to a personal email. The sign-up screen now offers a resend action and explains common email, rate-limit, and redirect errors.
7. Restart Vite. Sign-up creates a profile; sign-in restores an existing session and sign-out clears it. Owners can create an invitation link from **Invite**; the link is valid for seven days and can be accepted once by the matching signed-in email.

## Current limitations

- Invitations create a shareable link; email delivery is not configured. Archived boards are retained in the database but there is not yet an unarchive screen.
- Column archive is not implemented; a column can be removed only after its cards are moved or deleted.
- Automated component and end-to-end coverage is not included yet. The production build currently emits a bundle-size advisory above 500 kB.

### Local email sign-up troubleshooting

The Vite app uses the Supabase project configured in `.env.local`; running the frontend on localhost does not run a local Auth server. In the current production project, email sign-up and confirmation are enabled, custom SMTP is disabled, and the Auth email limit is 2 per hour. The built-in sender is restricted to project team addresses and has no delivery guarantee. Use **Authentication → SMTP Settings** to configure an SMTP provider, then add the local app origin under **Authentication → URL Configuration → Redirect URLs**. These are separate settings: SMTP controls delivery; the redirect allowlist controls where a delivered confirmation link returns. If the address has already been registered, sign in or use password recovery; Supabase may return an obfuscated sign-up response without sending a second confirmation email for an existing confirmed user.
- Realtime requires the Supabase `supabase_realtime` publication and authenticated RLS access.
- The production bundle currently exceeds Vite's 500 kB advisory threshold.

Do not put a Supabase service-role key in frontend environment variables. The browser should use only the public project URL and anon/publishable key with Row Level Security enabled.
