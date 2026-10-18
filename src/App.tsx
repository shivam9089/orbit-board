import { useEffect, useMemo, useState, type DragEvent, type FormEvent } from 'react'
import {
  Activity, Archive, ArrowDown, ArrowRight, ArrowUp, Bell, CalendarDays, Check, ChevronDown,
  ChevronRight, CircleHelp, Filter, Inbox, LayoutGrid,
  LogOut, Menu, MessageCircle, MoreHorizontal, Orbit, Plus, Search, Settings2,
  X,
} from 'lucide-react'
import type { User } from '@supabase/supabase-js'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AuthScreen, PasswordRecoveryScreen } from './auth/AuthScreen'
import { useAuth } from './auth/AuthProvider'
import { acceptWorkspaceInvite, createWorkspaceInvite, createComment, createWorkspace, createBoard as persistBoard, renameBoard as persistRenameBoard, reorderBoards as persistReorderBoards, archiveBoard as persistArchiveBoard, createColumn as persistColumn, updateColumn as persistUpdateColumn, deleteColumn as persistDeleteColumn, deleteCard as persistDeleteCard, loadWorkspaceBoard, loadWorkspaceMembers, moveCard as persistMoveCard, saveCard as persistCard, type WorkspaceBoard } from './services/boardRepository'
import { supabase } from './lib/supabase'

type Priority = 'Urgent' | 'High' | 'Medium' | 'Low'
type Card = {
  id: string; title: string; description: string; columnId: string; priority: Priority
  label: string; labelTone: 'violet' | 'blue' | 'green' | 'amber'; due?: string
  assignee: string; assigneeId?: string; initials: string; comments: number
}
type Column = { id: string; name: string; color: string }
type BoardData = { columns: Column[]; cards: Card[] }
type NavigationPanel = 'inbox' | 'activity' | 'settings' | 'help' | 'workspace' | null

const starter: BoardData = {
  columns: [
    { id: 'backlog', name: 'Backlog', color: 'slate' },
    { id: 'progress', name: 'In progress', color: 'blue' },
    { id: 'review', name: 'In review', color: 'violet' },
    { id: 'done', name: 'Done', color: 'green' },
  ],
  cards: [
    { id: 'ORB-42', title: 'Map the onboarding journey', description: 'Review the first session and identify where new teams need a little more guidance.', columnId: 'backlog', priority: 'Medium', label: 'Product', labelTone: 'violet', due: 'Oct 21', assignee: 'Maya Chen', initials: 'MC', comments: 4 },
    { id: 'ORB-38', title: 'Collect customer feedback', description: 'Gather notes from the last round of customer interviews.', columnId: 'backlog', priority: 'Low', label: 'Research', labelTone: 'blue', assignee: 'Alex Kim', initials: 'AK', comments: 2 },
    { id: 'ORB-46', title: 'Design the shared workspace', description: 'Explore a calm, clear layout for teams managing multiple projects.', columnId: 'backlog', priority: 'High', label: 'Design', labelTone: 'amber', due: 'Oct 24', assignee: 'Maya Chen', initials: 'MC', comments: 6 },
    { id: 'ORB-51', title: 'Build board filters', description: 'Add filters for priority, labels, and assignees with visible active states.', columnId: 'progress', priority: 'High', label: 'Product', labelTone: 'violet', due: 'Oct 18', assignee: 'Jordan Lee', initials: 'JL', comments: 3 },
    { id: 'ORB-49', title: 'Add keyboard shortcuts', description: 'Make common board actions reachable without leaving the keyboard.', columnId: 'progress', priority: 'Medium', label: 'Accessibility', labelTone: 'green', due: 'Oct 22', assignee: 'Alex Kim', initials: 'AK', comments: 1 },
    { id: 'ORB-44', title: 'Create card detail panel', description: 'A focused home for task description, ownership, comments, and activity.', columnId: 'review', priority: 'Urgent', label: 'Design', labelTone: 'amber', due: 'Oct 17', assignee: 'Maya Chen', initials: 'MC', comments: 8 },
    { id: 'ORB-35', title: 'Set up component tokens', description: 'Establish type, color, spacing, and elevation tokens for the interface.', columnId: 'done', priority: 'Medium', label: 'Engineering', labelTone: 'blue', assignee: 'Jordan Lee', initials: 'JL', comments: 2 },
    { id: 'ORB-31', title: 'Kickoff and project brief', description: 'Agree on the audience, the first release, and what success looks like.', columnId: 'done', priority: 'Low', label: 'Product', labelTone: 'violet', assignee: 'Alex Kim', initials: 'AK', comments: 5 },
  ],
}

const people = [
  { initials: 'MC', name: 'Maya Chen', tone: 'peach' },
  { initials: 'AK', name: 'Alex Kim', tone: 'lilac' },
  { initials: 'JL', name: 'Jordan Lee', tone: 'mint' },
  { initials: 'SR', name: 'You', tone: 'sky' },
]

function toDateInput(value?: string) {
  if (!value) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  const parsed = new Date(`${value}, ${new Date().getFullYear()}`)
  return Number.isNaN(parsed.getTime()) ? '' : `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`
}

function formatDueDate(value?: string) {
  if (!value) return ''
  const date = toDateInput(value)
  if (!date) return value
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function cardCode(id: string) {
  return id.startsWith('ORB-') ? id : `ORB-${id.slice(0, 5).toUpperCase()}`
}

function BoardApp({ user, onSignOut, remoteData, onRefresh, onSelectBoard, onCreateBoard, onlineMembers = [] }: { user?: User | null; onSignOut?: () => Promise<void>; remoteData?: WorkspaceBoard; onRefresh?: () => Promise<unknown>; onSelectBoard?: (id: string) => void; onCreateBoard?: (name: string) => Promise<void>; onlineMembers?: {id: string; name: string; initials: string}[] }) {
  const storageKey = user ? `orbit-board-v1:${user.id}` : 'orbit-board-v1'
  const currentName = user ? String(user.user_metadata.display_name ?? user.email?.split('@')[0] ?? 'You') : 'Shivam Rathore'
  const currentInitials = currentName.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || 'YO'
  const activePeople = user ? (onlineMembers.length ? onlineMembers.map((member, index) => ({ ...member, tone: ['sky', 'peach', 'lilac', 'mint'][index % 4] })) : [{ initials: currentInitials, name: currentName, tone: 'sky' }]) : people
  const [board, setBoard] = useState<BoardData>(() => {
    try {
      if (remoteData) return remoteData
      const saved = localStorage.getItem(storageKey)
      return saved ? JSON.parse(saved) as BoardData : starter
    } catch { return starter }
  })
  const [query, setQuery] = useState('')
  const [priorityFilter, setPriorityFilter] = useState('All priorities')
  const [labelFilter, setLabelFilter] = useState('All labels')
  const [assigneeFilter, setAssigneeFilter] = useState('All assignees')
  const [dueFilter, setDueFilter] = useState('Any due date')
  const [columnFilter, setColumnFilter] = useState('All statuses')
  const [selected, setSelected] = useState<Card | null>(null)
  const [cardDialog, setCardDialog] = useState(false)
  const [columnDialog, setColumnDialog] = useState(false)
  const [boardDialog, setBoardDialog] = useState(false)
  const [editingColumnId, setEditingColumnId] = useState<string | null>(null)
  const [targetColumn, setTargetColumn] = useState('progress')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [toast, setToast] = useState('')
  const [commentDraft, setCommentDraft] = useState('')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [navigationPanel, setNavigationPanel] = useState<NavigationPanel>(null)
  const [boardPickerOpen, setBoardPickerOpen] = useState(false)
  const [compactCards, setCompactCards] = useState(() => localStorage.getItem('orbit-card-density') === 'compact')
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviteLink, setInviteLink] = useState('')
  const [members, setMembers] = useState<{id: string; name: string; role: string}[]>([])
  const [membersOpen, setMembersOpen] = useState(false)
  const [boardList, setBoardList] = useState(remoteData?.boards ?? [])

  useEffect(() => {
    if (remoteData) setBoard(remoteData)
  }, [remoteData])
  useEffect(() => {
    if (!selected || !remoteData) return
    const updated = remoteData.cards.find((card) => card.id === selected.id)
    if (updated) setSelected(updated)
    else if (!remoteData.cards.some((card) => card.id === selected.id)) setSelected(null)
  }, [remoteData, selected?.id])
  useEffect(() => { if (remoteData?.boards) setBoardList(remoteData.boards) }, [remoteData?.boards])
  useEffect(() => { if (!user) localStorage.setItem(storageKey, JSON.stringify(board)) }, [board, storageKey, user])
  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 2600)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      const command = event.metaKey || event.ctrlKey
      if (command && ['k', 'f'].includes(event.key.toLowerCase())) {
        event.preventDefault()
        document.getElementById('board-search')?.focus()
      } else if (event.key === 'Escape') {
        setCardDialog(false); setColumnDialog(false); setSelected(null); setNavigationPanel(null); setBoardPickerOpen(false); setSidebarOpen(false)
      } else if (event.key.toLowerCase() === 'n' && !command && !(event.target instanceof HTMLInputElement) && !(event.target instanceof HTMLTextAreaElement) && !(event.target instanceof HTMLSelectElement)) {
        setEditingId(null); setTargetColumn('backlog'); setCardDialog(true)
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [])
  useEffect(() => {
    if (remoteData?.workspaceId) void loadWorkspaceMembers(remoteData.workspaceId).then(setMembers).catch(() => {})
  }, [remoteData?.workspaceId, remoteData?.activity.length])

  useEffect(() => {
    localStorage.setItem('orbit-card-density', compactCards ? 'compact' : 'comfortable')
  }, [compactCards])

  async function inviteTeammate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user || !remoteData?.workspaceId) { setToast('Sign in and connect a workspace to invite teammates.'); return }
    const email = String(new FormData(event.currentTarget).get('email') ?? '').trim()
    try {
      const token = await createWorkspaceInvite(remoteData.workspaceId, email)
      setInviteLink(`${window.location.origin}/?invite=${token}`)
      setToast('Invitation link created')
    } catch (reason) { setToast(reason instanceof Error ? reason.message : 'Could not create invitation') }
  }

  const visibleCards = useMemo(() => board.cards.filter((card) => {
    const textMatch = `${card.title} ${card.description} ${card.id} ${card.label}`.toLowerCase().includes(query.toLowerCase())
    const priorityMatch = priorityFilter === 'All priorities' || card.priority === priorityFilter
    const labelMatch = labelFilter === 'All labels' || card.label === labelFilter
    const assigneeMatch = assigneeFilter === 'All assignees' || card.assignee === assigneeFilter
    const statusMatch = columnFilter === 'All statuses' || board.columns.find((column) => column.id === card.columnId)?.name === columnFilter
    const dueDate = toDateInput(card.due)
    const today = new Date().toISOString().slice(0, 10)
    const dueSoonLimit = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    const dueMatch = dueFilter === 'Any due date' || (dueFilter === 'Overdue' ? Boolean(dueDate && dueDate < today) : dueFilter === 'No due date' ? !dueDate : Boolean(dueDate && dueDate >= today && dueDate <= dueSoonLimit))
    return textMatch && priorityMatch && labelMatch && assigneeMatch && statusMatch && dueMatch
  }), [board.cards, board.columns, query, priorityFilter, labelFilter, assigneeFilter, dueFilter, columnFilter])
  const uniqueLabels = [...new Set(board.cards.map((card) => card.label))].sort()
  const uniqueAssignees = [...new Set(board.cards.map((card) => card.assignee))].sort()
  const anyFilters = query || priorityFilter !== 'All priorities' || labelFilter !== 'All labels' || assigneeFilter !== 'All assignees' || dueFilter !== 'Any due date' || columnFilter !== 'All statuses'
  const selectedActivity = selected ? remoteData?.activity.filter((item) => item.cardId === selected.id) ?? [] : []
  const selectedComments = selected ? remoteData?.comments.filter((item) => item.cardId === selected.id) ?? [] : []
  const activityFeed = (remoteData?.activity ?? []).map((item) => ({ id: `activity-${item.id}`, cardId: item.cardId, actor: item.actor, description: item.description, createdAt: item.createdAt, kind: 'Activity' }))
  const inboxFeed = [
    ...activityFeed,
    ...(remoteData?.comments ?? []).map((item) => ({ id: `comment-${item.id}`, cardId: item.cardId, actor: item.author, description: `commented: “${item.body}”`, createdAt: item.createdAt, kind: 'Comment' })),
  ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

  function openFeedItem(cardId: string | null) {
    if (cardId) {
      const card = board.cards.find((item) => item.id === cardId)
      if (card) setSelected(card)
    }
    setNavigationPanel(null)
  }

  function moveCard(cardId: string, columnId: string) {
    const previousBoard = board
    const target = board.columns.find((column) => column.id === columnId)
    const nextPosition = (board.cards.filter((card) => card.columnId === columnId && card.id !== cardId).length + 1) * 1024
    setBoard((current) => ({ ...current, cards: current.cards.map((card) => card.id === cardId ? { ...card, columnId } : card) }))
    setToast(`Moved to ${target?.name ?? 'column'}`)
    if (user && remoteData?.boardId) {
      void persistMoveCard(cardId, columnId, nextPosition).then(() => onRefresh?.()).catch(async () => {
        setBoard(previousBoard)
        setToast('Could not move task. Restoring the saved board.')
        await onRefresh?.()
      })
    }
  }

  function openNewCard(columnId: string) {
    setEditingId(null); setTargetColumn(columnId); setCardDialog(true)
  }

  async function saveCard(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const previousBoard = board
    const previousSelected = selected
    const form = new FormData(event.currentTarget)
    const title = String(form.get('title') ?? '').trim()
    if (!title) return
    const card: Card = {
      id: editingId ?? `ORB-${Math.floor(52 + Math.random() * 900)}`,
      title,
      description: String(form.get('description') ?? '').trim(),
      columnId: String(form.get('columnId') ?? targetColumn),
      priority: String(form.get('priority') ?? 'Medium') as Priority,
      label: String(form.get('label') ?? 'Product'),
      labelTone: String(form.get('labelTone') ?? 'violet') as Card['labelTone'],
      due: String(form.get('due') ?? '') || undefined,
      assigneeId: String(form.get('assigneeId') ?? '') || undefined,
      assignee: members.find((member) => member.id === String(form.get('assigneeId') ?? ''))?.name ?? (String(form.get('assigneeId') ?? '') === user?.id ? currentName : user ? 'Unassigned' : 'You'),
      initials: members.find((member) => member.id === String(form.get('assigneeId') ?? ''))?.name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') ?? (String(form.get('assigneeId') ?? '') === user?.id ? currentInitials : user ? '—' : currentInitials),
      comments: editingId ? (board.cards.find((card) => card.id === editingId)?.comments ?? 0) : 0,
    }
    setBoard((current) => ({ ...current, cards: editingId ? current.cards.map((item) => item.id === editingId ? card : item) : [card, ...current.cards] }))
    if (editingId) setSelected(card)
    setCardDialog(false); setEditingId(null); setToast(editingId ? 'Task updated' : 'Task created')
    if (user && remoteData?.boardId) {
      try {
        await persistCard(remoteData, card, user.id, editingId ?? undefined)
        await onRefresh?.()
      } catch {
        setBoard(previousBoard)
        setSelected(previousSelected)
        setToast('Could not save task. Restoring the saved board.')
        await onRefresh?.()
      }
    }
  }

  function editCard(card: Card) {
    setSelected(card); setEditingId(card.id); setTargetColumn(card.columnId); setCardDialog(true)
  }

  function deleteCard(cardId: string) {
    if (!window.confirm('Delete this task? This action cannot be undone.')) return
    const previousBoard = board
    const previousSelected = selected
    setBoard((current) => ({ ...current, cards: current.cards.filter((card) => card.id !== cardId) }))
    setSelected(null); setCardDialog(false); setToast('Task deleted')
    if (user && remoteData?.boardId) {
      void persistDeleteCard(cardId).then(() => onRefresh?.()).catch(async () => {
        setBoard(previousBoard)
        setSelected(previousSelected)
        setToast('Could not delete task. Restoring the saved board.')
        await onRefresh?.()
      })
    }
  }

  function onDrop(event: DragEvent<HTMLElement>, columnId: string) {
    event.preventDefault()
    const id = event.dataTransfer.getData('text/plain') || draggingId
    if (id) moveCard(id, columnId)
    setDraggingId(null)
  }

  async function addBoard(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = String(new FormData(event.currentTarget).get('name') ?? '').trim()
    if (!name) return
    if (!user || !remoteData?.workspaceId || !onCreateBoard) { setToast('Create a board after connecting a workspace.'); return }
    try { await onCreateBoard(name); setBoardDialog(false); setToast('Board created') }
    catch (reason) { setToast(reason instanceof Error ? reason.message : 'Could not create board') }
  }

  async function shiftBoard(boardId: string, delta: number) {
    if (!remoteData?.workspaceId || !user) return
    const index = boardList.findIndex((item) => item.id === boardId)
    const next = index + delta
    if (index < 0 || next < 0 || next >= boardList.length) return
    const previous = boardList
    const ordered = [...boardList]
    ;[ordered[index], ordered[next]] = [ordered[next], ordered[index]]
    setBoardList(ordered)
    try { await persistReorderBoards(remoteData.workspaceId, ordered.map((item) => item.id)); await onRefresh?.() }
    catch { setBoardList(previous); setToast('Could not reorder boards. Restoring the saved order.') }
  }

  async function archiveWorkspaceBoard(boardId: string) {
    if (!user || boardList.length < 2) { setToast('A workspace must keep at least one active board.'); return }
    if (!window.confirm('Archive this board? Its tasks stay saved, and it will disappear from active boards.')) return
    const previous = boardList
    setBoardList((current) => current.filter((item) => item.id !== boardId))
    try {
      await persistArchiveBoard(boardId)
      if (boardId === remoteData?.boardId) onSelectBoard?.('')
      await onRefresh?.()
      setToast('Board archived')
    } catch (reason) { setBoardList(previous); setToast(reason instanceof Error ? reason.message : 'Could not archive board') }
  }

  async function shiftColumn(columnId: string, delta: number) {
    const index = board.columns.findIndex((column) => column.id === columnId)
    const targetIndex = index + delta
    if (index < 0 || targetIndex < 0 || targetIndex >= board.columns.length) return
    const previous = board
    const columns = [...board.columns]
    ;[columns[index], columns[targetIndex]] = [columns[targetIndex], columns[index]]
    setBoard({ ...board, columns })
    if (user) {
      try { await Promise.all(columns.map((column, order) => persistUpdateColumn(column.id, { position: (order + 1) * 1024 }))); await onRefresh?.() }
      catch { setBoard(previous); setToast('Could not reorder columns. Restoring the saved board.') }
    }
  }

  async function removeColumn(columnId: string) {
    const column = board.columns.find((item) => item.id === columnId)
    if (!column) return
    if (board.cards.some((card) => card.columnId === columnId)) { setToast('Move or delete this column’s tasks before removing the column.'); return }
    const previous = board
    setBoard((current) => ({ ...current, columns: current.columns.filter((item) => item.id !== columnId) }))
    setColumnDialog(false); setEditingColumnId(null)
    if (user) {
      try { await persistDeleteColumn(columnId); await onRefresh?.(); setToast('Column removed') }
      catch (reason) { setBoard(previous); setToast(reason instanceof Error ? reason.message : 'Could not remove column') }
    } else setToast('Column removed')
  }

  function addColumn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const previousBoard = board
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name') ?? '').trim()
    if (!name) return
    if (editingColumnId) {
      setBoard((current) => ({ ...current, columns: current.columns.map((item) => item.id === editingColumnId ? { ...item, name } : item) }))
      setColumnDialog(false); setEditingColumnId(null); setToast('Column renamed')
      if (user) void persistUpdateColumn(editingColumnId, { name }).then(() => onRefresh?.()).catch(async () => { setBoard(previousBoard); setToast('Could not rename column. Restoring the saved board.'); await onRefresh?.() })
      return
    }
    const column = { id: `column-${Date.now()}`, name, color: 'slate' }
    setBoard((current) => ({ ...current, columns: [...current.columns, column] }))
    setColumnDialog(false); setToast('Column added')
    if (user && remoteData?.boardId) {
      void persistColumn(remoteData.boardId, name, (board.columns.length + 1) * 1024).then(() => onRefresh?.()).catch(async () => {
        setBoard(previousBoard)
        setToast('Could not add column. Restoring the saved board.')
        await onRefresh?.()
      })
    }
  }

  async function sendComment(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault()
    const body = commentDraft.trim()
    if (!body || !selected) return
    if (!user) { setToast('Connect a workspace to save comments.'); return }
    try {
      await createComment(selected.id, user.id, body)
      setCommentDraft('')
      await onRefresh?.()
      setToast('Comment added')
    } catch {
      setToast('Could not add comment. Please try again.')
    }
  }

  return (
    <div className={`app-shell ${compactCards ? 'compact-cards' : ''}`}>
      <aside className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`}>
        <button className="workspace-switcher" aria-label="Open workspace menu" aria-haspopup="dialog" onClick={() => { setNavigationPanel('workspace'); setSidebarOpen(false) }}><span className="workspace-logo">o</span><span className="workspace-copy"><strong>{remoteData?.workspaceName ?? 'Orbit Studio'}</strong><span>{user ? 'Workspace' : 'Free workspace'}</span></span><ChevronDown size={15} /></button>
        <button className="quick-search" onClick={() => document.getElementById('board-search')?.focus()}><Search size={15} /><span>Quick search</span><kbd>⌘ K</kbd></button>
        <div className="side-group"><span className="side-label">WORKSPACE</span>
          <button className={`side-link ${navigationPanel === 'inbox' ? 'active' : ''}`} onClick={() => { setNavigationPanel('inbox'); setSidebarOpen(false) }}><Inbox size={16} /><span>Inbox</span>{inboxFeed.length > 0 && <span className="side-count">{inboxFeed.length}</span>}</button>
          <button className={`side-link ${navigationPanel === 'activity' ? 'active' : ''}`} onClick={() => { setNavigationPanel('activity'); setSidebarOpen(false) }}><Activity size={16} /><span>Activity</span></button>
        </div>
        <div className="side-group board-nav"><div className="side-heading"><span className="side-label">YOUR BOARDS</span><button aria-label="Add board" onClick={() => setBoardDialog(true)}><Plus size={15} /></button></div>
          {(user ? boardList : [{ id: 'demo', name: 'Product roadmap' }, { id: 'design', name: 'Design queue' }, { id: 'engineering', name: 'Engineering' }]).map((item, index, list) => <div className="board-row" key={item.id}><button className={`side-link board-link ${item.id === remoteData?.boardId || (!user && item.id === 'demo') ? 'active' : ''}`} onClick={() => { if (user) onSelectBoard?.(item.id); else setToast(item.id === 'demo' ? 'You are viewing the demo board.' : 'Sign in to open saved team boards.') }}><LayoutGrid size={16} /><span>{item.name}</span></button>{user && <div className="board-row-actions"><button aria-label={`Move ${item.name} up`} disabled={index === 0} onClick={() => void shiftBoard(item.id, -1)}><ArrowUp size={12} /></button><button aria-label={`Move ${item.name} down`} disabled={index === list.length - 1} onClick={() => void shiftBoard(item.id, 1)}><ArrowDown size={12} /></button>{members.some((member) => member.id === user.id && member.role === 'owner') && list.length > 1 && <button aria-label={`Archive ${item.name}`} onClick={() => void archiveWorkspaceBoard(item.id)}><Archive size={12} /></button>}</div>}</div>)}
          <button className="side-link add-board" onClick={() => setBoardDialog(true)}><Plus size={16} /><span>Add a board</span></button>
        </div>
        <div className="side-bottom"><div className="side-group"><span className="side-label">TEAM</span><div className="member-stack">{activePeople.slice(0, 3).map((person) => <span className={`avatar avatar-${person.tone}`} title={person.name} key={person.initials}>{person.initials}</span>)}<button className="avatar-add" aria-label="Invite a teammate" onClick={() => setInviteOpen(true)}><Plus size={14} /></button><button className="member-caption member-button" onClick={() => setMembersOpen(true)}>{user ? `${members.length || 1} members` : '4 members'}</button></div></div><button className={`side-link ${navigationPanel === 'settings' ? 'active' : ''}`} onClick={() => { setNavigationPanel('settings'); setSidebarOpen(false) }}><Settings2 size={16} /><span>Settings</span></button><button className={`side-link ${navigationPanel === 'help' ? 'active' : ''}`} onClick={() => { setNavigationPanel('help'); setSidebarOpen(false) }}><CircleHelp size={16} /><span>Help & feedback</span></button><div className="user-card"><span className="avatar avatar-sky">{currentInitials}</span><div><strong>{currentName}</strong><span>{user ? user.email : 'Demo account'}</span></div>{onSignOut && <button className="signout-button" onClick={() => onSignOut().catch(() => setToast('Could not sign out. Please try again.'))}><LogOut size={15} /><span>Sign out</span></button>}</div></div>
      </aside>
      {sidebarOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
      <main className="main-area" id="board">
        <header className="topbar"><div className="crumbs"><button className="mobile-menu" onClick={() => setSidebarOpen((open) => !open)} aria-label={sidebarOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={sidebarOpen}><Menu size={19} /></button><button className="crumb-workspace" onClick={() => setNavigationPanel('workspace')}>{remoteData?.workspaceName ?? 'Orbit Studio'}</button><ChevronRight size={14} /><div className="board-picker-wrap"><button className="crumb-board-toggle" aria-expanded={boardPickerOpen} onClick={() => setBoardPickerOpen((open) => !open)}><strong>{remoteData?.boardName ?? 'Product roadmap'}</strong><ChevronDown size={14} /></button>{boardPickerOpen && <div className="board-picker-menu" role="menu">{(user ? boardList : [{ id: 'demo', name: 'Product roadmap' }, { id: 'design', name: 'Design queue' }, { id: 'engineering', name: 'Engineering' }]).map((item) => <button role="menuitem" key={item.id} onClick={() => { if (user) onSelectBoard?.(item.id); else setToast(item.id === 'demo' ? 'You are viewing the demo board.' : 'Sign in to open saved team boards.'); setBoardPickerOpen(false) }}>{item.name}{item.id === remoteData?.boardId || (!user && item.id === 'demo') ? <Check size={14} /> : null}</button>)}</div>}</div></div><div className="top-actions"><button className="icon-button notification" aria-label="Open inbox" title="Inbox" onClick={() => setNavigationPanel('inbox')}><Bell size={17} />{inboxFeed.length > 0 && <i />}</button><span className="top-divider" /><button className="help-button" onClick={() => setNavigationPanel('help')}><CircleHelp size={16} /><span>Help</span></button></div></header>
        <div className="board-content">
          <div className="board-title-row"><div><div className="board-kicker"><span className="kicker-dot" /> {user ? remoteData?.workspaceName.toUpperCase() : 'PRODUCT TEAM'} <span className="kicker-slash">/</span> {user ? 'SHARED BOARD' : 'Q4 2026'}</div><h1>{remoteData?.boardName ?? 'Product roadmap'} <button className="title-menu" aria-label="Board actions" title="Board actions" onClick={() => { const nextName = window.prompt('Rename board', remoteData?.boardName ?? 'Product roadmap')?.trim(); if (!nextName) return; if (remoteData?.boardId && user) void persistRenameBoard(remoteData.boardId, nextName).then(() => { setToast('Board renamed'); return onRefresh?.() }).catch(() => setToast('Could not rename board.')); else setToast('Sign in and create a saved board before renaming it.') }}><MoreHorizontal size={20} /></button></h1><p className="board-description">A shared view of what we’re making happen.</p></div><button className="share-button" onClick={() => setInviteOpen(true)}><Plus size={16} /> <span>Invite</span></button></div>
          <div className="toolbar"><div className="toolbar-left"><div className="search-box"><Search size={15} /><input id="board-search" placeholder="Search tasks…" value={query} onChange={(event) => setQuery(event.target.value)} /><kbd>⌘ F</kbd></div><label className="filter-select"><Filter size={15} /><select aria-label="Filter by priority" value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value)}><option>All priorities</option><option>Urgent</option><option>High</option><option>Medium</option><option>Low</option></select><ChevronDown size={13} /></label><label className="filter-select"><select aria-label="Filter by status" value={columnFilter} onChange={(event) => setColumnFilter(event.target.value)}><option>All statuses</option>{board.columns.map((column) => <option key={column.id}>{column.name}</option>)}</select><ChevronDown size={13} /></label><label className="filter-select"><select aria-label="Filter by label" value={labelFilter} onChange={(event) => setLabelFilter(event.target.value)}><option>All labels</option>{uniqueLabels.map((label) => <option key={label}>{label}</option>)}</select><ChevronDown size={13} /></label><label className="filter-select"><select aria-label="Filter by assignee" value={assigneeFilter} onChange={(event) => setAssigneeFilter(event.target.value)}><option>All assignees</option>{uniqueAssignees.map((assignee) => <option key={assignee}>{assignee}</option>)}</select><ChevronDown size={13} /></label><label className="filter-select"><select aria-label="Filter by due date" value={dueFilter} onChange={(event) => setDueFilter(event.target.value)}><option>Any due date</option><option>Overdue</option><option>Due soon</option><option>No due date</option></select><ChevronDown size={13} /></label>{anyFilters && <button className="reset-filters" onClick={() => { setQuery(''); setPriorityFilter('All priorities'); setColumnFilter('All statuses'); setLabelFilter('All labels'); setAssigneeFilter('All assignees'); setDueFilter('Any due date') }}>Clear</button>}</div><div className="toolbar-right"><div className="collaborators" aria-label={user ? `${activePeople.length} members viewing this board` : 'Sample workspace members'}>{activePeople.map((person) => <span className={`avatar avatar-${person.tone}`} title={person.name} key={person.initials}>{person.initials}{!user && <i />}</span>)}</div><span className="view-button view-static" aria-label="Current view: Board"><LayoutGrid size={15} /><span>Board</span></span></div></div>
          <div className="board-scroll"><div className="board-columns">
            {board.columns.map((column) => {
              const cards = visibleCards.filter((card) => card.columnId === column.id)
              return <section className={`column column-${column.color}`} key={column.id} onDragOver={(event) => event.preventDefault()} onDrop={(event) => onDrop(event, column.id)} aria-label={`${column.name} column`}>
                <div className="column-header"><div className="column-title"><span className={`column-indicator ${column.color}`} /><h2>{column.name}</h2><span className="column-count">{cards.length}</span></div><button className="icon-button column-menu" aria-label={`${column.name} options`} onClick={() => { setEditingColumnId(column.id); setColumnDialog(true) }}><MoreHorizontal size={17} /></button></div>
                <div className="card-list">{cards.map((card) => <article className={`task-card ${draggingId === card.id ? 'is-dragging' : ''}`} key={card.id} draggable onDragStart={(event) => { event.dataTransfer.setData('text/plain', card.id); setDraggingId(card.id) }} onDragEnd={() => setDraggingId(null)} onClick={() => setSelected(card)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelected(card) } }} tabIndex={0} aria-label={`${card.id}: ${card.title}`}>
                  <div className="task-top"><span className="task-id">{cardCode(card.id)}</span><button className="card-more" aria-label={`Edit ${card.title}`} onClick={(event) => { event.stopPropagation(); editCard(card) }}><MoreHorizontal size={16} /></button></div>
                  <h3>{card.title}</h3><p className="task-description">{card.description}</p>
                  <div className="task-meta"><span className={`label-pill ${card.labelTone}`}>{card.label}</span><span className={`priority priority-${card.priority.toLowerCase()}`}><i />{card.priority}</span></div>
                  <div className="task-footer"><div className="task-signals">{card.due && <span className={`due-date ${formatDueDate(card.due) === 'Oct 17' ? 'due-soon' : ''}`}><CalendarDays size={13} />{formatDueDate(card.due)}</span>}<span className="comment-count"><MessageCircle size={13} />{card.comments}</span></div><span className={`avatar avatar-${card.initials === 'MC' ? 'peach' : card.initials === 'AK' ? 'lilac' : 'mint'}`} title={card.assignee}>{card.initials}</span></div>
                </article>)}
                  {cards.length === 0 && <div className="empty-column">{anyFilters ? 'No tasks match these filters.' : 'Nothing here yet. Add a task to get started.'}</div>}
                </div>
                <button className="add-task" onClick={() => openNewCard(column.id)}><Plus size={15} /> Add task</button>
              </section>
            })}
            <button className="add-column" onClick={() => setColumnDialog(true)}><Plus size={16} /> Add column</button>
          </div></div>
          <footer className="board-footer"><span><span className="sync-dot" /> {user ? 'Workspace connected' : 'Changes saved locally'}</span><span>Showing {visibleCards.length} tasks <span className="footer-separator">·</span> Board view</span></footer>
        </div>
      </main>

      {selected && !cardDialog && <div className="detail-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) { setSelected(null); setCommentDraft('') } }}>
        <aside className="detail-panel" role="dialog" aria-modal="true" aria-labelledby="detail-title">
          <div className="detail-header"><span className="task-id">{cardCode(selected.id)}</span><div><button className="icon-button" aria-label="Edit task" onClick={() => editCard(selected)}><Settings2 size={17} /></button><button className="icon-button" aria-label="Close details" onClick={() => { setSelected(null); setCommentDraft('') }}><X size={19} /></button></div></div>
          <div className="detail-content">
            <div className="detail-breadcrumb">{remoteData?.boardName ?? 'Product roadmap'} <ChevronRight size={14} /> {board.columns.find((col) => col.id === selected.columnId)?.name}</div>
            <h2 id="detail-title">{selected.title}</h2>
            <p className="detail-description">{selected.description || 'No description yet. Add context so everyone knows what success looks like.'}</p>
            <div className="detail-properties"><div><span>Status</span><select value={selected.columnId} onChange={(event) => { moveCard(selected.id, event.target.value); setSelected({ ...selected, columnId: event.target.value }) }}>{board.columns.map((column) => <option value={column.id} key={column.id}>{column.name}</option>)}</select></div><div><span>Assignee</span><strong><span className="avatar avatar-sky">{selected.initials}</span>{selected.assignee}</strong></div><div><span>Priority</span><strong className={`priority priority-${selected.priority.toLowerCase()}`}><i />{selected.priority}</strong></div><div><span>Due date</span><strong>{formatDueDate(selected.due) || 'No due date'}</strong></div><div><span>Labels</span><span className={`label-pill ${selected.labelTone}`}>{selected.label}</span></div></div>
            <div className="activity-title"><span>Activity</span></div>
            {selectedActivity.length ? <div className="activity-list">{selectedActivity.map((item) => <div className="activity-item" key={item.id}><span className="avatar avatar-sky">{item.actor.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('')}</span><p><strong>{item.actor}</strong> {item.description}<br /><small>{new Date(item.createdAt).toLocaleString()}</small></p></div>)}</div> : <p className="no-activity">Activity will appear here as your team works.</p>}
            {selectedComments.length > 0 && <div className="comment-thread" aria-label="Comments">{selectedComments.map((comment) => <article className="comment-item" key={comment.id}><span className="avatar avatar-sky">{comment.author.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('')}</span><div><div className="comment-heading"><strong>{comment.author}</strong><small>{new Date(comment.createdAt).toLocaleString()}</small></div><p>{comment.body}</p></div></article>)}</div>}
            <form className="comment-box" onSubmit={(event) => void sendComment(event)}><span className="avatar avatar-sky">{currentInitials}</span><input aria-label="Leave a comment" value={commentDraft} onChange={(event) => setCommentDraft(event.target.value)} placeholder="Leave a comment…" maxLength={2000} /><button aria-label="Send comment" type="submit" disabled={!commentDraft.trim()}><ArrowRight size={16} /></button></form>
          </div>
          <div className="detail-bottom"><button className="delete-button" onClick={() => deleteCard(selected.id)}><Archive size={15} /> Delete task</button><button className="move-button" onClick={() => { const next = board.columns[(board.columns.findIndex((item) => item.id === selected.columnId) + 1) % board.columns.length]; moveCard(selected.id, next.id); setSelected({ ...selected, columnId: next.id }) }}>Move to next <ArrowRight size={14} /></button></div>
        </aside></div>}

      {cardDialog && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) { setCardDialog(false); setSelected(null) } }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="card-dialog-title"><div className="modal-heading"><div><span className="eyebrow">TASK DETAILS</span><h2 id="card-dialog-title">{editingId ? 'Edit task' : 'Create a task'}</h2></div><button className="icon-button" aria-label="Close dialog" onClick={() => { setCardDialog(false); setSelected(null) }}><X size={18} /></button></div><form onSubmit={saveCard} className="card-form"><label>Title<input autoFocus name="title" required maxLength={160} defaultValue={editingId ? board.cards.find((card) => card.id === editingId)?.title : ''} placeholder="What needs to get done?" /></label><label>Description<textarea name="description" rows={4} maxLength={5000} defaultValue={editingId ? board.cards.find((card) => card.id === editingId)?.description : ''} placeholder="Add a little context…" /></label><div className="form-row"><label>Status<select name="columnId" defaultValue={targetColumn}>{board.columns.map((column) => <option key={column.id} value={column.id}>{column.name}</option>)}</select></label><label>Priority<select name="priority" defaultValue={editingId ? board.cards.find((card) => card.id === editingId)?.priority : 'Medium'}>{(['Urgent', 'High', 'Medium', 'Low'] as Priority[]).map((priority) => <option key={priority}>{priority}</option>)}</select></label></div><div className="form-row"><label>Assignee<select key={`${editingId}:${members.length}`} name="assigneeId" defaultValue={editingId ? board.cards.find((card) => card.id === editingId)?.assigneeId ?? '' : user?.id ?? ''}><option value="">Unassigned</option>{user && !members.some((member) => member.id === user.id) && <option value={user.id}>{currentName}</option>}{members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label><label>Due date<input type="date" name="due" defaultValue={toDateInput(editingId ? board.cards.find((card) => card.id === editingId)?.due : '')} /></label></div><div className="form-row"><label>Label<input name="label" required maxLength={40} defaultValue={editingId ? board.cards.find((card) => card.id === editingId)?.label : 'Product'} /></label><label>Label color<select name="labelTone" defaultValue={editingId ? board.cards.find((card) => card.id === editingId)?.labelTone : 'violet'}><option value="violet">Violet</option><option value="blue">Blue</option><option value="green">Green</option><option value="amber">Amber</option></select></label></div><div className="modal-actions"><button type="button" className="cancel-button" onClick={() => { setCardDialog(false); setSelected(null) }}>Cancel</button><button className="primary-button" type="submit">{editingId ? 'Save changes' : 'Create task'} <Check size={15} /></button></div></form></section></div>}

      {columnDialog && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) { setColumnDialog(false); setEditingColumnId(null) } }}><section className="modal modal-small" role="dialog" aria-modal="true" aria-labelledby="column-dialog-title"><div className="modal-heading"><div><span className="eyebrow">BOARD SETUP</span><h2 id="column-dialog-title">{editingColumnId ? 'Column options' : 'Add a column'}</h2></div><button className="icon-button" aria-label="Close dialog" onClick={() => { setColumnDialog(false); setEditingColumnId(null) }}><X size={18} /></button></div><form onSubmit={addColumn} className="card-form"><label>Column name<input autoFocus name="name" required maxLength={40} defaultValue={board.columns.find((item) => item.id === editingColumnId)?.name ?? ''} placeholder="e.g. Ready to ship" /></label>{editingColumnId && <div className="column-actions"><button type="button" className="cancel-button" onClick={() => void shiftColumn(editingColumnId, -1)}>Move left</button><button type="button" className="cancel-button" onClick={() => void shiftColumn(editingColumnId, 1)}>Move right</button><button type="button" className="delete-button" onClick={() => void removeColumn(editingColumnId)}>Remove empty column</button></div>}<div className="modal-actions"><button type="button" className="cancel-button" onClick={() => { setColumnDialog(false); setEditingColumnId(null) }}>Cancel</button><button className="primary-button" type="submit">{editingColumnId ? 'Save column' : 'Add column'} <Check size={15} /></button></div></form></section></div>}
      {boardDialog && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setBoardDialog(false) }}><section className="modal modal-small" role="dialog" aria-modal="true" aria-labelledby="board-dialog-title"><div className="modal-heading"><div><span className="eyebrow">WORKSPACE</span><h2 id="board-dialog-title">Create a board</h2></div><button className="icon-button" aria-label="Close dialog" onClick={() => setBoardDialog(false)}><X size={18} /></button></div><form onSubmit={(event) => void addBoard(event)} className="card-form"><label>Board name<input autoFocus name="name" required maxLength={80} placeholder="e.g. Launch planning" /></label><p className="invite-note">A new board starts with To do, In progress, and Done columns.</p><div className="modal-actions"><button type="button" className="cancel-button" onClick={() => setBoardDialog(false)}>Cancel</button><button className="primary-button" type="submit">Create board <Check size={15} /></button></div></form></section></div>}

      {inviteOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) { setInviteOpen(false); setInviteLink('') } }}><section className="modal modal-small" role="dialog" aria-modal="true" aria-labelledby="invite-title"><div className="modal-heading"><div><span className="eyebrow">WORKSPACE ACCESS</span><h2 id="invite-title">Invite a teammate</h2></div><button className="icon-button" aria-label="Close dialog" onClick={() => { setInviteOpen(false); setInviteLink('') }}><X size={18} /></button></div>{inviteLink ? <div className="card-form"><p className="invite-note">This link expires in 7 days and can be used once by the invited email address.</p><label>Invitation link<input readOnly value={inviteLink} onFocus={(event) => event.currentTarget.select()} /></label><div className="modal-actions"><button className="primary-button" onClick={() => void navigator.clipboard.writeText(inviteLink).then(() => setToast('Invitation link copied'))}>Copy link</button></div></div> : <form onSubmit={(event) => void inviteTeammate(event)} className="card-form"><label>Email address<input name="email" type="email" required placeholder="teammate@company.com" /></label><p className="invite-note">Orbit creates a private, single-use link. Share it with your teammate directly.</p><div className="modal-actions"><button type="button" className="cancel-button" onClick={() => setInviteOpen(false)}>Cancel</button><button className="primary-button" type="submit">Create invite <ArrowRight size={15} /></button></div></form>}</section></div>}
      {membersOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setMembersOpen(false) }}><section className="modal modal-small" role="dialog" aria-modal="true" aria-labelledby="members-title"><div className="modal-heading"><div><span className="eyebrow">WORKSPACE</span><h2 id="members-title">Members</h2></div><button className="icon-button" aria-label="Close dialog" onClick={() => setMembersOpen(false)}><X size={18} /></button></div><div className="member-list">{members.map((member) => <div key={member.id}><span className="avatar avatar-sky">{member.name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('')}</span><strong>{member.name}</strong><small>{member.role}</small></div>)}</div><div className="modal-actions"><button className="primary-button" onClick={() => { setMembersOpen(false); setInviteOpen(true) }}>Invite teammate <Plus size={15} /></button></div></section></div>}

      {navigationPanel && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setNavigationPanel(null) }}><section className="modal modal-small navigation-modal" role="dialog" aria-modal="true" aria-labelledby="navigation-title">
        <div className="modal-heading"><div><span className="eyebrow">{navigationPanel === 'workspace' ? 'WORKSPACE' : 'ORBIT'}</span><h2 id="navigation-title">{{ inbox: 'Inbox', activity: 'Activity', settings: 'Settings', help: 'Help & feedback', workspace: remoteData?.workspaceName ?? 'Orbit Studio' }[navigationPanel]}</h2></div><button className="icon-button" aria-label="Close" onClick={() => setNavigationPanel(null)}><X size={18} /></button></div>
        {(navigationPanel === 'inbox' || navigationPanel === 'activity') && <div className="navigation-feed">{(navigationPanel === 'inbox' ? inboxFeed : activityFeed).length ? (navigationPanel === 'inbox' ? inboxFeed : activityFeed).map((item) => <button className="navigation-feed-item" key={item.id} onClick={() => openFeedItem(item.cardId)}><span className="feed-avatar">{item.actor.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('')}</span><span className="feed-copy"><strong>{item.actor}</strong><span>{item.description}</span><small>{item.kind} · {new Date(item.createdAt).toLocaleString()}</small></span><ChevronRight size={14} /></button>) : <p className="navigation-empty">{navigationPanel === 'inbox' ? 'You’re all caught up. Comments and board updates will appear here.' : 'Board activity will appear here as your team works.'}</p>}</div>}
        {navigationPanel === 'settings' && <div className="navigation-settings"><div className="settings-detail"><span>Signed in as</span><strong>{user?.email ?? 'Demo account'}</strong></div><div className="settings-detail"><span>Workspace</span><strong>{remoteData?.workspaceName ?? 'Orbit Studio'}</strong></div><button className="settings-toggle" aria-pressed={compactCards} onClick={() => setCompactCards((value) => !value)}><span><strong>Compact task cards</strong><small>Show more tasks on the board</small></span><span className={`toggle-track ${compactCards ? 'is-on' : ''}`}><i /></span></button><div className="settings-actions"><button className="cancel-button" onClick={() => { setNavigationPanel(null); setMembersOpen(true) }}>Manage members</button><button className="cancel-button" onClick={() => { setNavigationPanel(null); setInviteOpen(true) }}>Invite teammate</button>{onSignOut && <button className="delete-button" onClick={() => onSignOut().catch(() => setToast('Could not sign out. Please try again.'))}><LogOut size={14} /> Sign out</button>}</div></div>}
        {navigationPanel === 'workspace' && <div className="navigation-settings"><p className="invite-note">{user ? 'Choose a board in this workspace or manage the people working with you.' : 'This demo workspace is stored in this browser. Sign in to create and share saved workspaces.'}</p><div className="workspace-board-list">{(user ? boardList : [{ id: 'demo', name: 'Product roadmap' }, { id: 'design', name: 'Design queue' }, { id: 'engineering', name: 'Engineering' }]).map((item) => <button key={item.id} onClick={() => { if (user) onSelectBoard?.(item.id); else setToast(item.id === 'demo' ? 'You are viewing the demo board.' : 'Sign in to open saved team boards.'); setNavigationPanel(null) }}><LayoutGrid size={15} /><span>{item.name}</span>{item.id === remoteData?.boardId || (!user && item.id === 'demo') ? <Check size={14} /> : null}</button>)}</div><div className="settings-actions"><button className="cancel-button" onClick={() => { setNavigationPanel(null); setMembersOpen(true) }}>Members</button><button className="primary-button" onClick={() => { setNavigationPanel(null); setBoardDialog(true) }}>Create a board <Plus size={14} /></button></div></div>}
        {navigationPanel === 'help' && <div className="help-content"><p>Quick ways to work in Orbit:</p><ul><li>Press <kbd>N</kbd> to create a task.</li><li>Press <kbd>⌘ K</kbd> or <kbd>⌘ F</kbd> to search tasks.</li><li>Drag a task between columns to change its status.</li><li>Open a task to read its comments and activity.</li></ul><p className="invite-note">Need to share feedback? Add a comment to a task or invite a teammate to discuss it with you.</p></div>}
        <div className="modal-actions"><button className="cancel-button" onClick={() => setNavigationPanel(null)}>Close</button></div>
      </section></div>}

      {toast && <div className="toast" role="status"><span className="toast-check"><Check size={14} /></span>{toast}<button aria-label="Dismiss notification" onClick={() => setToast('')}><X size={14} /></button></div>}
    </div>
  )
}

function WorkspaceOnboarding({ onCreate }: { onCreate: (name: string) => Promise<void> }) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('')
    try { await onCreate(name) } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not create the workspace.') }
    finally { setBusy(false) }
  }
  return <main className="auth-screen"><section className="backend-setup"><span className="auth-brand-mark"><Orbit size={19} /></span><p className="eyebrow">FIRST, YOUR TEAM SPACE</p><h1>Create a workspace.</h1><p>Give your team a home for boards and shared progress.</p><form onSubmit={submit} className="workspace-create-form"><label htmlFor="workspace-name">Workspace name</label><input id="workspace-name" required minLength={1} maxLength={60} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Orbit Studio" />{error && <p role="alert" className="auth-message auth-error">{error}</p>}<button className="auth-submit" disabled={busy}>{busy ? 'Creating…' : 'Create workspace'} <ArrowRight size={16} /></button></form></section></main>
}

function AuthenticatedApp({ user, onSignOut }: { user: User; onSignOut: () => Promise<void> }) {
  const queryClient = useQueryClient()
  const [selectedBoardId, setSelectedBoardId] = useState<string>()
  const [onlineMembers, setOnlineMembers] = useState<{id: string; name: string; initials: string}[]>([])
  const query = useQuery({ queryKey: ['workspace-board', user.id, selectedBoardId], queryFn: () => loadWorkspaceBoard(selectedBoardId), retry: 1 })
  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get('invite')
    if (!token) return
    void acceptWorkspaceInvite(token).then(() => {
      window.history.replaceState({}, '', window.location.pathname)
      return queryClient.invalidateQueries({ queryKey: ['workspace-board', user.id] })
    }).catch((reason) => window.alert(reason instanceof Error ? reason.message : 'Could not accept invitation'))
  }, [queryClient, user.id])
  useEffect(() => {
    const boardId = query.data?.boardId
    if (!supabase || !boardId) return
    const name = String(user.user_metadata.display_name ?? user.email?.split('@')[0] ?? 'Orbit member')
    const initials = name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || 'OR'
    const channel = supabase.channel(`board:${boardId}`, { config: { private: true, presence: { key: user.id } } })
      .on('presence', { event: 'sync' }, () => {
        const presence = channel.presenceState<{ name: string; initials: string }>()
        setOnlineMembers(Object.entries(presence).flatMap(([id, entries]) => entries.slice(0, 1).map((entry) => ({ id, name: entry.name, initials: entry.initials }))))
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'boards', filter: `workspace_id=eq.${query.data?.workspaceId}` }, () => { void queryClient.invalidateQueries({ queryKey: ['workspace-board', user.id] }) })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cards', filter: `board_id=eq.${boardId}` }, () => { void queryClient.invalidateQueries({ queryKey: ['workspace-board', user.id] }) })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'columns', filter: `board_id=eq.${boardId}` }, () => { void queryClient.invalidateQueries({ queryKey: ['workspace-board', user.id] }) })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'activity_events', filter: `workspace_id=eq.${query.data?.workspaceId}` }, () => { void queryClient.invalidateQueries({ queryKey: ['workspace-board', user.id] }) })
      .subscribe((status) => { if (status === 'SUBSCRIBED') void channel.track({ name, initials }) })
    return () => { void supabase?.removeChannel(channel) }
  }, [query.data?.boardId, query.data?.workspaceId, queryClient, user.id, user.email, user.user_metadata.display_name])
  if (query.isPending) return <main className="auth-loading"><span className="auth-brand-mark"><Orbit size={19} /></span><p>Loading your workspace…</p></main>
  if (query.isError) {
    const reason = query.error as { message?: string; code?: string }
    const schemaError = reason.code === '42703' || reason.code === 'PGRST204' || reason.code === '42P01' || reason.code === 'PGRST205'
    return <main className="auth-loading"><p>We couldn’t load your workspace.</p><p role="alert" className="auth-message auth-error">{schemaError ? 'The connected database is missing part of the app schema. Apply the migrations in supabase/migrations, then try again.' : reason.message || 'The workspace request failed. Check your connection and try again.'}</p><button className="primary-button" onClick={() => void query.refetch()}>Try again</button><button className="cancel-button" onClick={() => void onSignOut()}>Sign out</button></main>
  }
  if (!query.data) return <WorkspaceOnboarding onCreate={async (name) => { await createWorkspace(name); await queryClient.invalidateQueries({ queryKey: ['workspace-board', user.id] }) }} />
  if (!query.data.boardId) return <main className="auth-loading"><p>This workspace doesn’t have a board yet.</p><button className="primary-button" onClick={() => { void persistBoard(query.data!.workspaceId, 'Product roadmap').then(setSelectedBoardId).catch(() => window.alert('Could not create a board.')) }}>Create a board</button></main>
  return <BoardApp user={user} onSignOut={onSignOut} remoteData={query.data} onlineMembers={onlineMembers} onSelectBoard={setSelectedBoardId} onCreateBoard={async (name) => { const id = await persistBoard(query.data!.workspaceId, name); setSelectedBoardId(id); await queryClient.invalidateQueries({ queryKey: ['workspace-board', user.id] }) }} onRefresh={async () => { await query.refetch() }} />
}

function BackendSetup() {
  return <main className="auth-screen"><section className="backend-setup"><span className="auth-brand-mark"><Settings2 size={19} /></span><p className="eyebrow">ONE-TIME SETUP</p><h1>Connect your workspace.</h1><p>Add your Supabase project URL and publishable key to a local <code>.env</code> file, then restart the app.</p><pre>VITE_SUPABASE_URL=https://your-project.supabase.co<br />VITE_SUPABASE_ANON_KEY=your-publishable-key</pre><p>Apply the migration in <code>supabase/migrations</code> before creating accounts. For local development, configure the project and restart Vite to enable authentication.</p></section></main>
}

function App() {
  const { configured, loading, session, recoveryMode, signOut } = useAuth()
  if (!configured) return import.meta.env.DEV ? <BoardApp /> : <BackendSetup />
  if (loading) return <main className="auth-loading"><span className="auth-brand-mark"><Orbit size={19} /></span><p>Restoring your session…</p></main>
  if (recoveryMode) return <PasswordRecoveryScreen />
  if (!session) return <AuthScreen />
  return <AuthenticatedApp user={session.user} onSignOut={signOut} />
}

export default App
