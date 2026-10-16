import { supabase } from '../lib/supabase'

export type BoardColumn = { id: string; name: string; color: string }
export type BoardCard = {
  id: string; title: string; description: string; columnId: string; priority: 'Urgent' | 'High' | 'Medium' | 'Low'
  label: string; labelTone: 'violet' | 'blue' | 'green' | 'amber'; due?: string
  assignee: string; initials: string; comments: number
}
export type BoardActivity = { id: string; cardId: string | null; actor: string; description: string; createdAt: string }
export type BoardData = { columns: BoardColumn[]; cards: BoardCard[] }
export type WorkspaceBoard = BoardData & { workspaceId: string; workspaceName: string; boardId: string; boardName: string; activity: BoardActivity[] }

function requireSupabase() {
  if (!supabase) throw new Error('Supabase is not configured.')
  return supabase
}

function initials(name: string) {
  return name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || 'OR'
}

function priorityLabel(priority: string): BoardCard['priority'] {
  const normalized = priority.toLowerCase()
  return normalized === 'urgent' ? 'Urgent' : normalized === 'high' ? 'High' : normalized === 'low' ? 'Low' : 'Medium'
}

function labelTone(color: string | undefined): BoardCard['labelTone'] {
  return color === 'blue' || color === 'green' || color === 'amber' ? color : 'violet'
}

export async function loadWorkspaceBoard(): Promise<WorkspaceBoard | null> {
  const client = requireSupabase()
  const { data: workspaces, error: workspaceError } = await client.from('workspaces').select('id,name').order('created_at')
  if (workspaceError) throw workspaceError
  const workspace = workspaces?.[0]
  if (!workspace) return null

  const { data: boards, error: boardError } = await client.from('boards').select('id,name').eq('workspace_id', workspace.id).order('position').limit(1)
  if (boardError) throw boardError
  const selectedBoard = boards?.[0]
  if (!selectedBoard) return { workspaceId: workspace.id, workspaceName: workspace.name, boardId: '', boardName: '', columns: [], cards: [], activity: [] }

  const { data: columns, error: columnError } = await client.from('columns').select('id,name,color,position').eq('board_id', selectedBoard.id).order('position')
  if (columnError) throw columnError
  const { data: cardRows, error: cardError } = await client.from('cards').select('id,title,description,column_id,priority,assignee_id,due_date,position').eq('board_id', selectedBoard.id).is('archived_at', null).order('position')
  if (cardError) throw cardError
  const { data: activityRows, error: activityError } = await client.from('activity_events').select('id,card_id,actor_id,event_type,payload,created_at').eq('workspace_id', workspace.id).order('created_at', { ascending: false }).limit(40)
  if (activityError) throw activityError

  const cardIds = (cardRows ?? []).map((card) => card.id)
  const assigneeIds = [...new Set([
    ...(cardRows ?? []).map((card) => card.assignee_id).filter((id): id is string => Boolean(id)),
    ...(activityRows ?? []).map((event) => event.actor_id),
  ])]
  const [labelResult, commentResult, profileResult] = await Promise.all([
    cardIds.length ? client.from('card_labels').select('card_id,labels(name,color)').in('card_id', cardIds) : Promise.resolve({ data: [], error: null }),
    cardIds.length ? client.from('comments').select('card_id').is('deleted_at', null).in('card_id', cardIds) : Promise.resolve({ data: [], error: null }),
    assigneeIds.length ? client.from('profiles').select('id,display_name').in('id', assigneeIds) : Promise.resolve({ data: [], error: null }),
  ])
  if (labelResult.error) throw labelResult.error
  if (commentResult.error) throw commentResult.error
  if (profileResult.error) throw profileResult.error

  const labels = new Map<string, { name: string; color: string }>()
  for (const record of labelResult.data ?? []) {
    const joined = record.labels as unknown as { name: string; color: string } | null
    if (joined) labels.set(record.card_id, joined)
  }
  const comments = new Map<string, number>()
  for (const record of commentResult.data ?? []) comments.set(record.card_id, (comments.get(record.card_id) ?? 0) + 1)
  const profiles = new Map((profileResult.data ?? []).map((profile) => [profile.id, profile.display_name || 'Orbit member']))
  const activityDescriptions: Record<string, string> = {
    'board.created': 'created the board', 'card.created': 'created a task', 'card.updated': 'updated a task',
    'card.moved': 'moved a task', 'card.archived': 'archived a task', 'card.deleted': 'deleted a task', 'comment.created': 'left a comment',
  }

  return {
    workspaceId: workspace.id, workspaceName: workspace.name, boardId: selectedBoard.id, boardName: selectedBoard.name,
    columns: (columns ?? []).map((column) => ({ id: column.id, name: column.name, color: column.color })),
    activity: (activityRows ?? []).map((event) => ({ id: event.id, cardId: event.card_id, actor: profiles.get(event.actor_id) ?? 'Workspace member', description: activityDescriptions[event.event_type] ?? 'updated the workspace', createdAt: event.created_at })),
    cards: (cardRows ?? []).map((card) => {
      const label = labels.get(card.id)
      const assignee = card.assignee_id ? profiles.get(card.assignee_id) ?? 'Workspace member' : 'Unassigned'
      return {
        id: card.id, title: card.title, description: card.description, columnId: card.column_id,
        priority: priorityLabel(card.priority), label: label?.name ?? 'Product', labelTone: labelTone(label?.color),
        due: card.due_date ?? undefined, assignee, initials: card.assignee_id ? initials(assignee) : '—',
        comments: comments.get(card.id) ?? 0,
      }
    }),
  }
}

export async function createWorkspace(name: string) {
  const client = requireSupabase()
  const { data, error } = await client.rpc('create_workspace', { workspace_name: name.trim() })
  if (error) throw error
  return data
}

async function ensureLabel(workspaceId: string, name: string, color: BoardCard['labelTone']) {
  const client = requireSupabase()
  const { data: found, error: findError } = await client.from('labels').select('id').eq('workspace_id', workspaceId).eq('name', name).maybeSingle()
  if (findError) throw findError
  if (found) return found.id
  const { data, error } = await client.from('labels').insert({ workspace_id: workspaceId, name, color }).select('id').single()
  if (error) throw error
  return data.id
}

export async function saveCard(workspace: WorkspaceBoard, card: Omit<BoardCard, 'comments'>, userId: string, existingId?: string) {
  const client = requireSupabase()
  const labelId = await ensureLabel(workspace.workspaceId, card.label, card.labelTone)
  const values = {
    board_id: workspace.boardId,
    column_id: card.columnId,
    position: (workspace.cards.filter((item) => item.columnId === card.columnId && item.id !== existingId).length + 1) * 1024,
    title: card.title,
    description: card.description,
    priority: card.priority.toLowerCase(),
    due_date: card.due || null,
    assignee_id: userId,
  }
  const result = existingId
    ? await client.from('cards').update(values).eq('id', existingId).select('id').single()
    : await client.from('cards').insert({ ...values, created_by: userId }).select('id').single()
  if (result.error) throw result.error
  const cardId = result.data.id
  if (existingId) {
    const { error } = await client.from('card_labels').delete().eq('card_id', cardId)
    if (error) throw error
  }
  const { error: linkError } = await client.from('card_labels').insert({ card_id: cardId, label_id: labelId })
  if (linkError) throw linkError
  return cardId
}

export async function moveCard(cardId: string, columnId: string, position: number) {
  const { error } = await requireSupabase().from('cards').update({ column_id: columnId, position }).eq('id', cardId)
  if (error) throw error
}

export async function deleteCard(cardId: string) {
  const { error } = await requireSupabase().from('cards').delete().eq('id', cardId)
  if (error) throw error
}

export async function createColumn(boardId: string, name: string, position: number) {
  const { error } = await requireSupabase().from('columns').insert({ board_id: boardId, name, position })
  if (error) throw error
}

export async function createComment(cardId: string, authorId: string, body: string) {
  const { error } = await requireSupabase().from('comments').insert({ card_id: cardId, author_id: authorId, body: body.trim() })
  if (error) throw error
}
