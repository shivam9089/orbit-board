# Collaborative Planning Board — Implementation Plan

## Project brief

Build a polished, responsive team planning board with React and TypeScript. Signed-in users can create a workspace, organize work into boards and columns, manage task cards, invite collaborators, and see updates from other people without refreshing.

**Working name:** Orbit Board  
**Pitch:** A calm, real-time workspace for turning a team's priorities into visible progress.

The project should demonstrate frontend engineering at roughly the three-year level: sound component boundaries, typed data flows, accessible interaction patterns, optimistic updates, asynchronous states, real-time synchronization, and a credible shipped product. Keep the first release narrow and reliable rather than reproducing all of Trello or Linear.

## Product goals and scope

### MVP user stories

1. Create an account, sign in, and create a private workspace.
2. Create, rename, reorder, and archive boards and columns.
3. Create, edit, move, archive, and delete task cards.
4. Set priority, labels, due date, and assignee on a card.
5. Search and filter the board by text, status, priority, label, assignee, and due date.
6. Comment on cards and view a chronological activity history.
7. Invite a teammate, manage workspace members, and see presence.
8. See other members' changes in near real time.
9. Perform core card operations by keyboard as well as pointer.

### Out of scope for the first release

- Billing, multiple organizations, public boards, granular permission matrices.
- Gantt charts, calendar planning, automation rules, file storage, native mobile apps.
- Rich-text editor and offline multi-device conflict resolution.
- Notifications beyond in-app activity and basic presence.

### Product principles

- A first-time user understands the workspace, board, columns, and next action immediately.
- Desktop uses a multi-column board; mobile has usable horizontal column navigation and focused card editing.
- Show pending, saved, failed, offline, and reconnecting states honestly.
- Drag-and-drop has a keyboard-accessible alternative.
- A polished, reliable core is more valuable than a long list of half-finished features.

## Recommended stack

| Layer | Choice | Purpose |
|---|---|---|
| UI | React + TypeScript + Vite | Client app and fast development loop |
| Routing | React Router | Workspace, board, invitation, and auth routes |
| Server state | TanStack Query | Cache, request lifecycle, optimistic mutations, refetch |
| Forms | React Hook Form + Zod | Form state and shared runtime validation |
| Styling | CSS Modules or plain CSS with tokens | Maintainable styles without over-investing in tooling |
| Sortable board | dnd-kit or another maintained accessible sortable library | Pointer and keyboard sorting; confirm current package docs before selecting versions |
| Backend | Supabase Auth, Postgres, Realtime | Auth, relational data, RLS, realtime channels |
| Icons | Lucide React | Consistent interface icons |
| Tests | Vitest, React Testing Library, Playwright | Unit/component and end-to-end coverage |
| Hosting | Vercel or Netlify plus Supabase | Static frontend and managed backend |

Check current package versions and setup commands against official docs before bootstrapping. React's TypeScript guide covers TSX and React type definitions: [React and TypeScript](https://react.dev/learn/typescript). Supabase currently recommends Broadcast for most database-change broadcasts, with authorization for private channels; use Presence for ephemeral collaborator state: [Realtime subscriptions](https://supabase.com/docs/guides/realtime/subscribing-to-database-changes), [Broadcast](https://supabase.com/docs/guides/realtime/broadcast), [Presence](https://supabase.com/docs/guides/realtime/presence).

Keep persistence behind typed service/repository functions. Components should call feature hooks rather than making database calls directly. Use generated database types as the persistence source of truth and separate UI-friendly domain types where formatting or aggregation is needed.

## User flows

### Sign-in and onboarding

1. Landing page explains the product and offers sign-in/sign-up.
2. After authentication, restore session and route to the user's workspace.
3. If no workspace exists, offer a short create-workspace form.
4. Create a starter board with To do, In progress, and Done columns. Sample tasks are opt-in and clearly labeled.
5. Route to `/workspaces/:workspaceId/boards/:boardId`.

### Board workflow

1. Load app shell, board, columns, cards, and members with explicit skeleton/loading states.
2. Create a card from a column action or keyboard shortcut.
3. Open card detail in a side panel on desktop and full-screen view on mobile.
4. Edit fields and comments with validation and visible save status.
5. Move/reorder by drag, keyboard controls, or a “Move to” menu.
6. Search/filter with visible active chips and clear-all control.
7. Receive collaborator changes over a scoped realtime channel.

### Invite workflow

1. Owner enters an email on the Members screen.
2. Create expiring, single-use invite and show a copyable link. Email delivery can be deferred for MVP.
3. Invitee signs in, accepts, and becomes a workspace member.
4. Member appears in assignment controls and presence.

## Routes and screen layout

```text
/
├── /login
├── /signup
├── /invite/:token
└── /workspaces/:workspaceId
    ├── /boards/:boardId
    ├── /members
    └── /settings
```

Desktop shell: left sidebar for workspace/boards/members; top bar for breadcrumb, board title, search, filters, invite, presence, and profile; main board with columns and cards; card detail side panel.

Mobile shell: sidebar becomes a drawer; columns remain horizontally scrollable with visible cues (or use a column selector if testing finds scrolling unclear); card detail occupies the viewport; never hide actions behind hover.

## Data model

Use UUIDs, `created_at` and `updated_at` timestamps, UTC storage, and a sortable numeric rank/key. Suggested tables:

| Table | Important fields |
|---|---|
| `profiles` | `id` (auth user), `display_name`, optional `avatar_url`, `created_at` |
| `workspaces` | `id`, `name` (1–60 chars), `owner_id`, timestamps |
| `workspace_members` | `workspace_id`, `user_id`, `role` (`owner`/`member`), `joined_at`; unique workspace/user pair |
| `workspace_invites` | `id`, `workspace_id`, normalized `email`, `token_hash`, `expires_at`, `accepted_at`, `created_by` |
| `boards` | `id`, `workspace_id`, `name`, optional `description`, `position`, `created_by`, timestamps |
| `columns` | `id`, `board_id`, `name` (1–40 chars), `position`, optional color token, timestamps |
| `cards` | `id`, `board_id`, `column_id`, `title` (1–160 chars), optional description (max 5,000), `position`, `priority`, nullable `assignee_id`/`due_date`/`archived_at`, `created_by`, timestamps, optional `version` |
| `labels` | `id`, `workspace_id`, `name`, `color` |
| `card_labels` | `card_id`, `label_id`, composite primary key |
| `comments` | `id`, `card_id`, `author_id`, `body` (1–2,000 chars), timestamps, nullable `deleted_at` |
| `activity_events` | `id`, `workspace_id`, optional board/card IDs, `actor_id`, constrained `event_type`, validated JSONB `payload`, `created_at` |

Keep activity append-only from the client perspective. Trusted database functions/triggers or server actions should set event actor and workspace, rather than trusting client-supplied values. Enforce that the card's column belongs to its board, and that an assignee is a member of the same workspace.

## Authorization and security

- Enable Row Level Security on every user-owned table.
- Members may read workspace boards, columns, cards, labels, comments, and activity.
- Members may edit cards and comment. Owners manage membership, invites, workspace settings, and (decision) board creation. Pick and document whether members can create boards.
- Policies must validate membership through `workspace_members`; hidden UI controls are not authorization.
- Store only a hash of invite token; tokens are random, expire, and are single-use.
- Never bundle a Supabase service-role key in frontend assets.
- Add indexes for membership lookup, board/column/card order, assignee lookup, comment chronology, and activity chronology.
- Validate input in the UI for feedback and again at a trusted boundary.
- Test owner, member, invited user, and unrelated user permissions before release.

## Frontend architecture

```text
src/
├── app/                 # router, providers, shell, route guards
├── components/ui/       # Button, Dialog, Input, Menu, Avatar, Toast
├── components/layout/   # Sidebar, Topbar, MobileDrawer
├── features/            # auth, workspaces, boards, cards, comments, members
├── services/            # typed repository/data access functions
├── hooks/               # shared hooks
├── lib/                 # clients, query client, validation utilities
├── types/               # shared domain types and generated DB types
└── styles/              # reset, tokens, global styles
```

State ownership:

- Server records (boards, cards, members, comments) live in TanStack Query.
- Ephemeral UI state (selected card, dialog, filters, drawer) stays local unless shared across distant components.
- Form state stays with the form; reusable Zod schemas define constraints.
- Presence is ephemeral and is never persisted as profile state.
- Avoid copying the entire board into a separate global store.

Typed service interface example:

```ts
type BoardId = string;
type CardId = string;

interface BoardRepository {
  getBoard(boardId: BoardId): Promise<BoardWithColumnsAndCards>;
  createCard(input: CreateCardInput): Promise<Card>;
  updateCard(cardId: CardId, patch: UpdateCardInput): Promise<Card>;
  moveCard(input: MoveCardInput): Promise<Card>;
  archiveCard(cardId: CardId): Promise<void>;
}
```

## Interaction behavior and edge cases

### Sorting and moving cards

- Use card IDs as draggable IDs and column IDs as droppable IDs.
- Support within-column reorder and cross-column movement.
- Show an overlay/placeholder and clear drop target.
- On drop, compute destination column and rank, optimistically update cache, then persist.
- On failure, restore the previous cache snapshot, announce the error, and offer retry.
- Provide keyboard “Move to column” and reorder controls; drag is never the only path.
- Cover empty-column drops, top/bottom drops, long columns, filtered views, and stale updates from collaborators.
- If filters are active, simplest MVP behavior is to disable drag and explain why; visible ordering under filtered drag needs a well-defined model.

### Search and filters

- Search title/description within the active board; debounce modestly.
- Filters: column, priority, label, assignee, overdue/upcoming/no due date.
- Show active filter chips, result count, and reset action.
- Label counts consistently as total or visible counts.

### Optimistic updates and conflicts

- Optimistically update low-risk card fields and moves; snapshot cache before mutation and roll back on error.
- Replace optimistic values with canonical server response after success.
- MVP conflict rule: last-write-wins, but do not silently overwrite a user's open unsaved form. Compare `updated_at`/version and show “Changed elsewhere” with reload or continue-editing options.
- Make realtime event handling idempotent; ignore duplicate or already-applied changes using event ID/version/timestamp.

### Connectivity

- Display saved/saving/offline/reconnecting state.
- Reconnect with backoff and refetch active board after reconnect.
- Scope subscription to active board/workspace and clean it up on route change/unmount.
- For MVP, rollback a failed offline write with a clear retry action rather than implying a persistent offline queue.

### Accessibility

- Semantic controls, labels, visible focus rings, accessible dialog title/description.
- Dialogs manage focus, return focus to trigger, and close on Escape where appropriate.
- Polite live-region announcements for create, move, delete, save, and failures.
- Respect reduced motion; don't encode priority/status by color alone.
- Verify keyboard-only operation, contrast, touch target size, and screen-reader names.

## Visual direction

- Calm, neutral canvas; subtly tinted columns; one distinctive accent; strong readable type.
- Dense enough for real work without compressing cards or dialogs.
- Card hierarchy: title, priority/labels, due date, assignee.
- Avoid generic gradients, excessive rounding, and animations that slow scanning.
- Establish tokens for color, spacing, type, radius, elevation, and focus before feature styling.
- Seed varied demo states: empty, populated, overdue, assigned, urgent, long title, and unassigned.

## Phased implementation roadmap

### Phase 0 — Product definition and UX

**Work:** confirm name, target user, MVP stories, role permissions, sample content; sketch desktop shell, board, card, invite, and mobile states; define loading/empty/error/offline states; write acceptance criteria for sign-up, workspace creation, board/card creation, edit, move, and invite.

**Deliverable:** one-page spec and wireframes.  
**Exit:** every story maps to a screen and data operation; permissions are decided.

### Phase 1 — Foundation and design system

**Work:** scaffold React/TypeScript; configure lint, format, typecheck, env, and path aliases; add router, query client, error boundary, tokens, responsive shell; build Button, IconButton, TextField, Select, Dialog, Menu, Avatar, Badge, Skeleton, Toast, EmptyState; add loading/not-found/error pages.

**Deliverable:** navigable shell using mock data.  
**Exit:** shell works on desktop/mobile and primitives have keyboard/focus behavior.

### Phase 2 — Authentication and workspace access

**Work:** configure Supabase auth, callbacks, profile creation, local env; implement signup, login, logout, session restore, password reset, protected routes; create workspace and owner membership; create migrations, constraints, indexes, and RLS for profiles/workspaces; show auth and permission errors.

**Deliverable:** user can authenticate, create, and reopen a workspace.  
**Exit:** unauthenticated users cannot read private data; route refresh restores valid session.

### Phase 3 — Boards, columns, cards, comments

**Work:** board list/create/rename/archive; column create/rename/reorder/archive; card create/edit/archive/delete and detail view; priority, labels, assignee, due date, comments; typed services, query keys, mutations, error handling; loading/empty/error states.

**Deliverable:** one user can manage a persistent board.  
**Exit:** refresh retains data; empty and long-content cases work.

### Phase 4 — Sorting, optimistic UX, search, filters

**Work:** accessible sorting across/within columns; keyboard move menu and reorder; rank persistence; optimistic update and rollback; saved status; search and filters with chips and clear-all.

**Deliverable:** responsive single-user board that feels immediate and stays consistent after failures.  
**Exit:** edge cases above work; no core action depends on hover or drag alone.

### Phase 5 — Membership and realtime

**Work:** member list, invite acceptance, owner removal; private Realtime and Presence; broadcast card/comment/board updates and update/invalidate targeted query cache; activity events; reconnect and duplicate-event handling; stale-edit notice.

**Deliverable:** two sessions in a workspace see changes and presence.  
**Exit:** unauthorized users cannot subscribe; reconnect refetches canonical state.

### Phase 6 — Quality, polish, release

**Work:** seed/demo onboarding; refine responsive behavior, focus, announcements, reduced motion; unit/component and E2E coverage; review RLS and secret exposure; add metadata, favicon, social preview, screenshots, portfolio case study; deploy staging, run release checklist, publish production.

**Deliverable:** public demo, repository, and case study.  
**Exit:** acceptance criteria pass, no known data exposure, setup and demo instructions are clear.

## Testing plan

### Unit tests

- Rank calculation for insert-before/after, cross-column move, and exhausted rank gap.
- Filter composition and search matching.
- Validation boundaries for title, description, invite email, comment, due date.
- Realtime event parsing and duplicate event handling.

### Component tests

- Card form validation and successful save.
- Dialog focus management and Escape behavior.
- Accessible board control labels and focus visibility.
- Failed optimistic move rolls back and announces failure.
- Filter chip removal and clear-all behavior.

### End-to-end journeys

- Sign in and create workspace.
- Create board, column, card; edit fields; reload and verify persistence.
- Move by keyboard and pointer; verify saved column/order.
- Search/filter and clear.
- Invite second account and verify membership and live update in two sessions.
- Mobile navigation, card detail, board scrolling, and no page-level horizontal overflow.

Use deterministic fixtures and a separate test backend. Wait for visible state/network conditions rather than arbitrary timing sleeps.

## Definition of done

- MVP flows work at representative desktop and mobile sizes.
- Domain and service code avoid unnecessary `any` types.
- Async screens cover loading, empty, error, and success states.
- Keyboard users can complete all core actions without drag-and-drop.
- Realtime is private, scoped, cleaned up, and reconnects with canonical refetch.
- RLS protects every workspace-owned table and is exercised under different roles.
- No service-role key or secret appears in client assets.
- Demo content makes the product understandable immediately.
- README explains setup, env vars, architecture, decisions, and deployment.
- Portfolio case study explains problem, architecture, tradeoffs, screenshots, and personal contribution.

## Risks and early decisions

| Risk/decision | Why it matters | Response |
|---|---|---|
| Scope grows into a full PM suite | Can prevent a complete release | Enforce MVP exclusions; ship phases 1–4 first |
| Realtime comes before stable CRUD | Hard to isolate defects | Finish persistent single-user board first |
| RLS mistake exposes data | Workspace privacy is critical | Write policies with schema; test owner/member/unrelated accounts |
| Drag excludes keyboard users | Accessibility and product quality | Ship keyboard move controls with sorting |
| Concurrent edits conflict | User changes can be lost | Document last-write rule, version checks, rollback, stale edit UI |
| Weak demo undermines the work | Reviewers need to understand product quickly | Seed excellent sample board, guided first run, concise case study |
| Libraries/APIs evolve | Old setup examples may fail | Check official docs and compatibility before selecting versions |

## Stretch goals (only after MVP)

1. Saved views (filters and sort per user).
2. Undo for archive, delete, and move.
3. Command palette and documented keyboard shortcuts.
4. Activity digest/notification center.
5. Simple automation rules.
6. Virtualized lists if real usage shows rendering needs it.
7. Optional AI task breakdown with transparent suggestions and no automatic writes.

## Portfolio presentation

- Lead with a short capture of card movement and a second session updating live.
- Show desktop board, mobile board, card details, and presence.
- Explain accessible sorting, optimistic rollback, private Realtime, and workspace RLS.
- Include a compact architecture diagram and schema/policy rationale.
- Say clearly what is seeded or mocked; don't claim email delivery or offline sync unless implemented.
- Link live demo, source, and a concise setup README.

## First build session

1. Create a separate repository; don't mix product source into the static portfolio.
2. Write the MVP spec and decide role permissions.
3. Sketch desktop shell, board/card, and mobile states.
4. Scaffold React + TypeScript and add lint/typecheck scripts.
5. Implement responsive static shell with mock data.
6. Review at desktop and mobile sizes before backend integration.
7. Set up Supabase after the UI structure and data model are agreed.
