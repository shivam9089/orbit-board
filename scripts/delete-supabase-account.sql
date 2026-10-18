-- PERMANENT ACCOUNT CLEANUP for this project's public schema.
-- Review the matching Auth user and workspace memberships before running.
-- This removes the Auth user, profile, invitations, authored comments, and activity.
-- Sole-member workspaces owned by this user are deleted. Shared owned workspaces
-- transfer to another member; authored boards/cards in shared workspaces are
-- reassigned to the workspace owner. Card assignments are cleared by FK behavior.
-- Replace target_email before each use. Run only against the intended Supabase project.

-- Read-only impact preview (run separately before the deletion block):
-- select u.id, u.email, w.id as workspace_id, w.name,
--        count(m.user_id) as member_count
-- from auth.users u
-- left join public.workspaces w on w.owner_id = u.id
-- left join public.workspace_members m on m.workspace_id = w.id
-- where lower(u.email) = lower('srathore4315@gmail.com')
-- group by u.id, u.email, w.id, w.name;

begin;

do $$
declare
  target_email text := lower(trim('srathore4315@gmail.com'));
  target_user_id uuid;
begin
  select id into target_user_id
  from auth.users
  where lower(email) = target_email
  limit 1;

  if target_user_id is null then
    raise exception 'No Auth user found for that email';
  end if;

  -- Transfer owned workspaces that have another member.
  with candidates as (
    select distinct on (m.workspace_id)
      m.workspace_id, m.user_id
    from public.workspace_members m
    join public.workspaces w on w.id = m.workspace_id
    where w.owner_id = target_user_id
      and m.user_id <> target_user_id
    order by m.workspace_id, m.joined_at, m.user_id
  )
  update public.workspaces w
  set owner_id = c.user_id
  from candidates c
  where w.id = c.workspace_id;

  update public.workspace_members m
  set role = 'owner'
  from public.workspaces w
  where m.workspace_id = w.id
    and m.user_id = w.owner_id;

  -- Delete workspaces still owned by this user (those with no other member).
  delete from public.workspaces
  where owner_id = target_user_id;

  -- Remove or reassign remaining references in shared workspaces.
  delete from public.workspace_invites where created_by = target_user_id;

  update public.boards b
  set created_by = w.owner_id
  from public.workspaces w
  where b.workspace_id = w.id
    and b.created_by = target_user_id;

  update public.cards c
  set created_by = w.owner_id
  from public.boards b
  join public.workspaces w on w.id = b.workspace_id
  where c.board_id = b.id
    and c.created_by = target_user_id;

  delete from public.comments where author_id = target_user_id;
  delete from public.activity_events where actor_id = target_user_id;
  delete from public.workspace_members where user_id = target_user_id;

  -- The profile is removed by the auth.users FK cascade. Sessions are invalidated.
  delete from auth.users where id = target_user_id;
end;
$$;

commit;
