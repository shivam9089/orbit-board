-- Orbit Board initial schema, helper functions, and row-level security.
-- Apply with the Supabase CLI or paste into the SQL editor for a new project.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_display_name_length check (char_length(display_name) between 1 and 80)
);

create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint workspaces_name_length check (char_length(name) between 1 and 60)
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create table if not exists public.workspace_invites (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email text not null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint workspace_invites_email_format check (position('@' in email) > 1)
);

create table if not exists public.boards (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  description text,
  position numeric not null default 1024,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint boards_name_length check (char_length(name) between 1 and 80),
  unique (id, workspace_id)
);

create table if not exists public.columns (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  name text not null,
  position numeric not null default 1024,
  color text not null default 'slate' check (color in ('slate', 'blue', 'violet', 'green', 'amber')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint columns_name_length check (char_length(name) between 1 and 40),
  unique (id, board_id)
);

create table if not exists public.cards (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  column_id uuid not null,
  title text not null,
  description text not null default '',
  position numeric not null default 1024,
  priority text not null default 'medium' check (priority in ('none', 'low', 'medium', 'high', 'urgent')),
  assignee_id uuid references public.profiles(id) on delete set null,
  due_date date,
  archived_at timestamptz,
  created_by uuid not null references public.profiles(id) on delete restrict,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cards_title_length check (char_length(title) between 1 and 160),
  constraint cards_description_length check (char_length(description) <= 5000),
  foreign key (column_id, board_id) references public.columns(id, board_id) on delete cascade,
  unique (id, board_id)
);

create table if not exists public.labels (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  color text not null default 'violet' check (color in ('violet', 'blue', 'green', 'amber', 'slate')),
  created_at timestamptz not null default now(),
  constraint labels_name_length check (char_length(name) between 1 and 40),
  unique (id, workspace_id),
  unique (workspace_id, name)
);

create table if not exists public.card_labels (
  card_id uuid not null references public.cards(id) on delete cascade,
  label_id uuid not null references public.labels(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (card_id, label_id)
);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.cards(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete restrict,
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint comments_body_length check (char_length(body) between 1 and 2000)
);

create table if not exists public.activity_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  board_id uuid references public.boards(id) on delete set null,
  card_id uuid references public.cards(id) on delete set null,
  actor_id uuid not null references public.profiles(id) on delete restrict,
  event_type text not null check (event_type in ('card.created', 'card.updated', 'card.moved', 'card.archived', 'card.deleted', 'comment.created', 'board.created')),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists workspace_members_user_idx on public.workspace_members(user_id, workspace_id);
create index if not exists workspace_invites_workspace_idx on public.workspace_invites(workspace_id, expires_at);
create index if not exists boards_workspace_order_idx on public.boards(workspace_id, position);
create index if not exists columns_board_order_idx on public.columns(board_id, position);
create index if not exists cards_board_column_order_idx on public.cards(board_id, column_id, position) where archived_at is null;
create index if not exists cards_assignee_idx on public.cards(assignee_id) where assignee_id is not null;
create index if not exists comments_card_created_idx on public.comments(card_id, created_at);
create index if not exists activity_workspace_created_idx on public.activity_events(workspace_id, created_at desc);

create or replace function public.guard_card_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_workspace_id uuid;
begin
  if tg_op = 'UPDATE' and (new.board_id is distinct from old.board_id or new.created_by is distinct from old.created_by) then
    raise exception 'A card cannot be moved to another board or have its creator changed' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' then
    new.version := old.version + 1;
  end if;
  if new.assignee_id is not null then
    select b.workspace_id into target_workspace_id from public.boards b where b.id = new.board_id;
    if not exists (
      select 1 from public.workspace_members wm
      where wm.workspace_id = target_workspace_id and wm.user_id = new.assignee_id
    ) then
      raise exception 'Card assignee must belong to the same workspace' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists cards_guard_integrity on public.cards;
create trigger cards_guard_integrity before insert or update on public.cards for each row execute function public.guard_card_integrity();

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles for each row execute function public.set_updated_at();
drop trigger if exists workspaces_set_updated_at on public.workspaces;
create trigger workspaces_set_updated_at before update on public.workspaces for each row execute function public.set_updated_at();
drop trigger if exists boards_set_updated_at on public.boards;
create trigger boards_set_updated_at before update on public.boards for each row execute function public.set_updated_at();
drop trigger if exists columns_set_updated_at on public.columns;
create trigger columns_set_updated_at before update on public.columns for each row execute function public.set_updated_at();
drop trigger if exists cards_set_updated_at on public.cards;
create trigger cards_set_updated_at before update on public.cards for each row execute function public.set_updated_at();
drop trigger if exists comments_set_updated_at on public.comments;
create trigger comments_set_updated_at before update on public.comments for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), nullif(split_part(new.email, '@', 1), ''), 'Orbit member')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Membership helper functions run with the table owner's privileges so RLS checks
-- can query memberships without recursive policy evaluation.
create or replace function public.is_workspace_member(target_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspace_members wm
    where wm.workspace_id = target_workspace_id and wm.user_id = auth.uid()
  );
$$;

create or replace function public.is_workspace_owner(target_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspaces w
    where w.id = target_workspace_id and w.owner_id = auth.uid()
  );
$$;

create or replace function public.can_access_board(target_board_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.boards b
    where b.id = target_board_id and public.is_workspace_member(b.workspace_id)
  );
$$;

create or replace function public.can_access_card(target_card_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.cards c
    join public.boards b on b.id = c.board_id
    where c.id = target_card_id and public.is_workspace_member(b.workspace_id)
  );
$$;

create or replace function public.can_view_profile(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select target_user_id = auth.uid() or exists (
    select 1
    from public.workspace_members mine
    join public.workspace_members theirs on theirs.workspace_id = mine.workspace_id
    where mine.user_id = auth.uid() and theirs.user_id = target_user_id
  );
$$;

create or replace function public.can_link_card_label(target_card_id uuid, target_label_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.cards c
    join public.boards b on b.id = c.board_id
    join public.labels l on l.workspace_id = b.workspace_id
    where c.id = target_card_id and l.id = target_label_id
      and public.is_workspace_member(b.workspace_id)
  );
$$;

revoke all on function public.is_workspace_member(uuid) from public;
revoke all on function public.is_workspace_owner(uuid) from public;
revoke all on function public.can_access_board(uuid) from public;
revoke all on function public.can_access_card(uuid) from public;
revoke all on function public.can_view_profile(uuid) from public;
revoke all on function public.can_link_card_label(uuid, uuid) from public;
grant execute on function public.is_workspace_member(uuid) to authenticated;
grant execute on function public.is_workspace_owner(uuid) to authenticated;
grant execute on function public.can_access_board(uuid) to authenticated;
grant execute on function public.can_access_card(uuid) to authenticated;
grant execute on function public.can_view_profile(uuid) to authenticated;
grant execute on function public.can_link_card_label(uuid, uuid) to authenticated;

-- Workspace creation is atomic: a workspace is never left without its owner membership.
create or replace function public.create_workspace(workspace_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_workspace_id uuid;
  new_board_id uuid;
  clean_name text := trim(workspace_name);
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if char_length(clean_name) < 1 or char_length(clean_name) > 60 then
    raise exception 'Workspace name must be between 1 and 60 characters' using errcode = '22023';
  end if;
  insert into public.workspaces (name, owner_id) values (clean_name, current_user_id) returning id into new_workspace_id;
  insert into public.workspace_members (workspace_id, user_id, role) values (new_workspace_id, current_user_id, 'owner');
  insert into public.boards (workspace_id, name, position, created_by)
  values (new_workspace_id, 'Product roadmap', 1024, current_user_id)
  returning id into new_board_id;
  insert into public.columns (board_id, name, position, color) values
    (new_board_id, 'To do', 1024, 'slate'),
    (new_board_id, 'In progress', 2048, 'blue'),
    (new_board_id, 'Done', 3072, 'green');
  return new_workspace_id;
end;
$$;
revoke all on function public.create_workspace(text) from public;
grant execute on function public.create_workspace(text) to authenticated;

create or replace function public.record_board_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.activity_events (workspace_id, board_id, actor_id, event_type, payload)
  values (new.workspace_id, new.id, coalesce(auth.uid(), new.created_by), 'board.created', jsonb_build_object('name', new.name));
  return new;
end;
$$;

drop trigger if exists boards_record_activity on public.boards;
create trigger boards_record_activity after insert on public.boards for each row execute function public.record_board_activity();

create or replace function public.record_card_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_board_id uuid;
  target_card_id uuid;
  target_actor_id uuid;
  target_event_type text;
  target_payload jsonb;
  target_workspace_id uuid;
begin
  if tg_op = 'DELETE' then
    target_board_id := old.board_id;
    target_card_id := old.id;
    target_actor_id := coalesce(auth.uid(), old.created_by);
    target_event_type := 'card.deleted';
    target_payload := jsonb_build_object('title', old.title);
  elsif tg_op = 'INSERT' then
    target_board_id := new.board_id;
    target_card_id := new.id;
    target_actor_id := coalesce(auth.uid(), new.created_by);
    target_event_type := case when new.archived_at is null then 'card.created' else 'card.archived' end;
    target_payload := jsonb_build_object('title', new.title);
  else
    target_board_id := new.board_id;
    target_card_id := new.id;
    target_actor_id := coalesce(auth.uid(), new.created_by);
    if old.archived_at is null and new.archived_at is not null then
      target_event_type := 'card.archived';
    elsif old.column_id is distinct from new.column_id then
      target_event_type := 'card.moved';
    else
      target_event_type := 'card.updated';
    end if;
    target_payload := jsonb_build_object('title', new.title);
  end if;

  select b.workspace_id into target_workspace_id from public.boards b where b.id = target_board_id;
  if target_workspace_id is not null and target_actor_id is not null then
    insert into public.activity_events (workspace_id, board_id, card_id, actor_id, event_type, payload)
    values (target_workspace_id, target_board_id, target_card_id, target_actor_id, target_event_type, target_payload);
  end if;
  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

drop trigger if exists cards_record_activity on public.cards;
create trigger cards_record_activity after insert or update or delete on public.cards for each row execute function public.record_card_activity();

create or replace function public.record_comment_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_workspace_id uuid;
  target_board_id uuid;
begin
  select b.workspace_id, b.id into target_workspace_id, target_board_id
  from public.cards c join public.boards b on b.id = c.board_id
  where c.id = new.card_id;
  if target_workspace_id is not null then
    insert into public.activity_events (workspace_id, board_id, card_id, actor_id, event_type, payload)
    values (target_workspace_id, target_board_id, new.card_id, new.author_id, 'comment.created', jsonb_build_object('comment_id', new.id));
  end if;
  return new;
end;
$$;

drop trigger if exists comments_record_activity on public.comments;
create trigger comments_record_activity after insert on public.comments for each row execute function public.record_comment_activity();

alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_invites enable row level security;
alter table public.boards enable row level security;
alter table public.columns enable row level security;
alter table public.cards enable row level security;
alter table public.labels enable row level security;
alter table public.card_labels enable row level security;
alter table public.comments enable row level security;
alter table public.activity_events enable row level security;

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated using (public.can_view_profile(id));
drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists workspaces_select_member on public.workspaces;
create policy workspaces_select_member on public.workspaces for select to authenticated using (public.is_workspace_member(id));
drop policy if exists workspaces_update_owner on public.workspaces;
create policy workspaces_update_owner on public.workspaces for update to authenticated using (public.is_workspace_owner(id)) with check (public.is_workspace_owner(id));
drop policy if exists workspaces_delete_owner on public.workspaces;
create policy workspaces_delete_owner on public.workspaces for delete to authenticated using (public.is_workspace_owner(id));

drop policy if exists workspace_members_select_member on public.workspace_members;
create policy workspace_members_select_member on public.workspace_members for select to authenticated using (public.is_workspace_member(workspace_id));
-- Membership inserts/removals are intentionally withheld from direct client SQL.
-- Workspace creation uses create_workspace(); invite acceptance/removal will use audited RPCs.

drop policy if exists workspace_invites_select_owner on public.workspace_invites;
create policy workspace_invites_select_owner on public.workspace_invites for select to authenticated using (public.is_workspace_owner(workspace_id));
drop policy if exists workspace_invites_insert_owner on public.workspace_invites;
create policy workspace_invites_insert_owner on public.workspace_invites for insert to authenticated with check (public.is_workspace_owner(workspace_id) and created_by = auth.uid());
drop policy if exists workspace_invites_delete_owner on public.workspace_invites;
create policy workspace_invites_delete_owner on public.workspace_invites for delete to authenticated using (public.is_workspace_owner(workspace_id));

drop policy if exists boards_select_member on public.boards;
create policy boards_select_member on public.boards for select to authenticated using (public.is_workspace_member(workspace_id));
drop policy if exists boards_insert_member on public.boards;
create policy boards_insert_member on public.boards for insert to authenticated with check (public.is_workspace_member(workspace_id) and created_by = auth.uid());
drop policy if exists boards_update_member on public.boards;
create policy boards_update_member on public.boards for update to authenticated using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
drop policy if exists boards_delete_owner on public.boards;
create policy boards_delete_owner on public.boards for delete to authenticated using (public.is_workspace_owner(workspace_id));

drop policy if exists columns_select_member on public.columns;
create policy columns_select_member on public.columns for select to authenticated using (public.can_access_board(board_id));
drop policy if exists columns_insert_member on public.columns;
create policy columns_insert_member on public.columns for insert to authenticated with check (public.can_access_board(board_id));
drop policy if exists columns_update_member on public.columns;
create policy columns_update_member on public.columns for update to authenticated using (public.can_access_board(board_id)) with check (public.can_access_board(board_id));
drop policy if exists columns_delete_member on public.columns;
create policy columns_delete_member on public.columns for delete to authenticated using (public.can_access_board(board_id));

drop policy if exists cards_select_member on public.cards;
create policy cards_select_member on public.cards for select to authenticated using (public.can_access_board(board_id));
drop policy if exists cards_insert_member on public.cards;
create policy cards_insert_member on public.cards for insert to authenticated with check (public.can_access_board(board_id) and created_by = auth.uid());
drop policy if exists cards_update_member on public.cards;
create policy cards_update_member on public.cards for update to authenticated using (public.can_access_board(board_id)) with check (public.can_access_board(board_id));
drop policy if exists cards_delete_member on public.cards;
create policy cards_delete_member on public.cards for delete to authenticated using (public.can_access_board(board_id));

drop policy if exists labels_select_member on public.labels;
create policy labels_select_member on public.labels for select to authenticated using (public.is_workspace_member(workspace_id));
drop policy if exists labels_insert_member on public.labels;
create policy labels_insert_member on public.labels for insert to authenticated with check (public.is_workspace_member(workspace_id));
drop policy if exists labels_update_member on public.labels;
create policy labels_update_member on public.labels for update to authenticated using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
drop policy if exists labels_delete_member on public.labels;
create policy labels_delete_member on public.labels for delete to authenticated using (public.is_workspace_member(workspace_id));

drop policy if exists card_labels_select_member on public.card_labels;
create policy card_labels_select_member on public.card_labels for select to authenticated using (public.can_access_card(card_id));
drop policy if exists card_labels_insert_member on public.card_labels;
create policy card_labels_insert_member on public.card_labels for insert to authenticated with check (public.can_link_card_label(card_id, label_id));
drop policy if exists card_labels_delete_member on public.card_labels;
create policy card_labels_delete_member on public.card_labels for delete to authenticated using (public.can_access_card(card_id));

drop policy if exists comments_select_member on public.comments;
create policy comments_select_member on public.comments for select to authenticated using (public.can_access_card(card_id));
drop policy if exists comments_insert_member on public.comments;
create policy comments_insert_member on public.comments for insert to authenticated with check (public.can_access_card(card_id) and author_id = auth.uid());
drop policy if exists comments_update_author on public.comments;
create policy comments_update_author on public.comments for update to authenticated using (public.can_access_card(card_id) and author_id = auth.uid()) with check (public.can_access_card(card_id) and author_id = auth.uid());
drop policy if exists comments_delete_author on public.comments;
create policy comments_delete_author on public.comments for delete to authenticated using (public.can_access_card(card_id) and author_id = auth.uid());

drop policy if exists activity_select_member on public.activity_events;
create policy activity_select_member on public.activity_events for select to authenticated using (public.is_workspace_member(workspace_id));
-- Activity is append-only. Only trusted database triggers write these events.

revoke all on public.profiles, public.workspaces, public.workspace_members, public.workspace_invites,
  public.boards, public.columns, public.cards, public.labels, public.card_labels,
  public.comments, public.activity_events from anon, authenticated;
grant select, update on public.profiles to authenticated;
grant select, update, delete on public.workspaces to authenticated;
grant select on public.workspace_members to authenticated;
grant select, insert, delete on public.workspace_invites to authenticated;
grant select, insert, update, delete on public.boards, public.columns, public.cards, public.labels to authenticated;
grant select, insert, delete on public.card_labels to authenticated;
grant select, insert, update, delete on public.comments to authenticated;
grant select on public.activity_events to authenticated;
