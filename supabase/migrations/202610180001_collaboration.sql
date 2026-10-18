-- Secure, single-use workspace invitations. The raw token is returned once and
-- only its SHA-256 digest is stored in the database.
alter table public.boards add column if not exists archived_at timestamptz;
create index if not exists boards_workspace_active_order_idx on public.boards(workspace_id, position) where archived_at is null;

create or replace function public.can_access_realtime_topic(target_topic text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case when target_topic ~ '^board:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    then public.can_access_board(substring(target_topic from 7)::uuid) else false end;
$$;
revoke all on function public.can_access_realtime_topic(text) from public;
grant execute on function public.can_access_realtime_topic(text) to authenticated;

drop policy if exists orbit_board_realtime_read on realtime.messages;
create policy orbit_board_realtime_read on realtime.messages for select to authenticated
  using (public.can_access_realtime_topic(realtime.topic()));
drop policy if exists orbit_board_realtime_send on realtime.messages;
create policy orbit_board_realtime_send on realtime.messages for insert to authenticated
  with check (public.can_access_realtime_topic(realtime.topic()));

create or replace function public.create_workspace_invite(target_workspace_id uuid, invite_email text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  raw_token text := encode(extensions.gen_random_bytes(32), 'hex');
  clean_email text := lower(trim(invite_email));
begin
  if auth.uid() is null or not public.is_workspace_owner(target_workspace_id) then
    raise exception 'Only the workspace owner can invite members' using errcode = '42501';
  end if;
  if clean_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Enter a valid email address' using errcode = '22023';
  end if;
  insert into public.workspace_invites(workspace_id, email, token_hash, expires_at, created_by)
  values (target_workspace_id, clean_email,
    encode(extensions.digest(convert_to(raw_token, 'UTF8'), 'sha256'), 'hex'),
    now() + interval '7 days', auth.uid());
  return raw_token;
end;
$$;

create or replace function public.accept_workspace_invite(invite_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  matched public.workspace_invites%rowtype;
  account_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if auth.uid() is null then raise exception 'Sign in to accept this invitation' using errcode = '42501'; end if;
  select * into matched from public.workspace_invites
  where token_hash = encode(extensions.digest(convert_to(invite_token, 'UTF8'), 'sha256'), 'hex')
    and accepted_at is null and expires_at > now()
  for update;
  if not found then raise exception 'This invitation is invalid or has expired' using errcode = '22023'; end if;
  if account_email <> matched.email then raise exception 'Sign in with the email address this invitation was sent to' using errcode = '42501'; end if;
  insert into public.workspace_members(workspace_id, user_id, role)
  values (matched.workspace_id, auth.uid(), 'member')
  on conflict (workspace_id, user_id) do nothing;
  update public.workspace_invites set accepted_at = now() where id = matched.id;
  return matched.workspace_id;
end;
$$;

alter table public.activity_events drop constraint if exists activity_events_event_type_check;
alter table public.activity_events add constraint activity_events_event_type_check
  check (event_type in ('card.created', 'card.updated', 'card.moved', 'card.archived', 'card.deleted', 'comment.created', 'board.created', 'member.joined'));

create or replace function public.record_member_joined()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role = 'member' then
    insert into public.activity_events(workspace_id, actor_id, event_type, payload)
    values (new.workspace_id, new.user_id, 'member.joined', '{}'::jsonb);
  end if;
  return new;
end;
$$;
drop trigger if exists workspace_member_joined_activity on public.workspace_members;
create trigger workspace_member_joined_activity after insert on public.workspace_members for each row execute function public.record_member_joined();

create or replace function public.prevent_nonempty_column_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.cards where column_id = old.id) then
    raise exception 'Move or delete cards before removing this column' using errcode = '23503';
  end if;
  return old;
end;
$$;
drop trigger if exists columns_prevent_nonempty_delete on public.columns;
create trigger columns_prevent_nonempty_delete before delete on public.columns for each row execute function public.prevent_nonempty_column_delete();

revoke all on function public.create_workspace_invite(uuid, text) from public;
revoke all on function public.accept_workspace_invite(text) from public;
grant execute on function public.create_workspace_invite(uuid, text) to authenticated;
grant execute on function public.accept_workspace_invite(text) to authenticated;

create or replace function public.create_board(target_workspace_id uuid, board_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare new_board_id uuid; clean_name text := trim(board_name); current_user_id uuid := auth.uid();
begin
  if current_user_id is null or not public.is_workspace_member(target_workspace_id) then
    raise exception 'Workspace membership required' using errcode = '42501';
  end if;
  if char_length(clean_name) < 1 or char_length(clean_name) > 80 then
    raise exception 'Board name must be between 1 and 80 characters' using errcode = '22023';
  end if;
  insert into public.boards(workspace_id, name, position, created_by)
  select target_workspace_id, clean_name, coalesce(max(position), 0) + 1024, current_user_id
  from public.boards where workspace_id = target_workspace_id
  returning id into new_board_id;
  insert into public.columns(board_id, name, position, color) values
    (new_board_id, 'To do', 1024, 'slate'),
    (new_board_id, 'In progress', 2048, 'blue'),
    (new_board_id, 'Done', 3072, 'green');
  return new_board_id;
end;
$$;
revoke all on function public.create_board(uuid, text) from public;
grant execute on function public.create_board(uuid, text) to authenticated;

create or replace function public.reorder_boards(target_workspace_id uuid, ordered_board_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare iter_board_id uuid; board_position integer := 0;
begin
  if auth.uid() is null or not public.is_workspace_member(target_workspace_id) then
    raise exception 'Workspace membership required' using errcode = '42501';
  end if;
  if cardinality(ordered_board_ids) <> (select count(*) from public.boards where workspace_id = target_workspace_id and archived_at is null)
    or cardinality(ordered_board_ids) <> (select count(distinct board_id) from unnest(ordered_board_ids) as item(board_id)) then
    raise exception 'Board order must include every active board' using errcode = '22023';
  end if;
  foreach iter_board_id in array ordered_board_ids loop
    board_position := board_position + 1024;
    update public.boards as b set position = board_position
    where b.id = iter_board_id and b.workspace_id = target_workspace_id and b.archived_at is null;
    if not found then raise exception 'Board does not belong to this workspace' using errcode = '22023'; end if;
  end loop;
end;
$$;

create or replace function public.archive_board(target_board_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare target_workspace_id uuid;
begin
  select workspace_id into target_workspace_id from public.boards where id = target_board_id and archived_at is null;
  if target_workspace_id is null or auth.uid() is null or not public.is_workspace_owner(target_workspace_id) then
    raise exception 'Only a workspace owner can archive an active board' using errcode = '42501';
  end if;
  if (select count(*) from public.boards where workspace_id = target_workspace_id and archived_at is null) <= 1 then
    raise exception 'A workspace must keep at least one active board' using errcode = '22023';
  end if;
  update public.boards set archived_at = now() where id = target_board_id;
end;
$$;
revoke all on function public.reorder_boards(uuid, uuid[]) from public;
revoke all on function public.archive_board(uuid) from public;
grant execute on function public.reorder_boards(uuid, uuid[]) to authenticated;
grant execute on function public.archive_board(uuid) to authenticated;

-- Supabase Realtime reads these rows through their RLS policies. Add tables to
-- the standard publication when it exists (local Postgres may omit it).
do $$
declare table_name text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach table_name in array array['boards', 'cards', 'columns', 'activity_events'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = table_name) then
        execute format('alter publication supabase_realtime add table public.%I', table_name);
      end if;
    end loop;
  end if;
end;
$$;
