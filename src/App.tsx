import { useEffect, useMemo, useState, type DragEvent, type FormEvent } from 'react'
import {
  Activity, Archive, ArrowRight, Bell, CalendarDays, Check, ChevronDown,
  ChevronRight, CircleHelp, Filter, Hash, Inbox, LayoutGrid,
  Menu, MessageCircle, MoreHorizontal, Orbit, Plus, Search, Settings2,
  X,
} from 'lucide-react'
import type { User } from '@supabase/supabase-js'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AuthScreen, PasswordRecoveryScreen } from './auth/AuthScreen'
import { useAuth } from './auth/AuthProvider'
import { createComment, createWorkspace, createColumn as persistColumn, deleteCard as persistDeleteCard, loadWorkspaceBoard, moveCard as persistMoveCard, saveCard as persistCard, type WorkspaceBoard } from './services/boardRepository'

type Priority = 'Urgent' | 'High' | 'Medium' | 'Low'
type Card = {
  id: string; title: string; description: string; columnId: string; priority: Priority
  label: string; labelTone: 'violet' | 'blue' | 'green' | 'amber'; due?: string
  assignee: string; initials: string; comments: number
}
type Column = { id: string; name: string; color: string }
type BoardData = { columns: Column[]; cards: Card[] }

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

function BoardApp({ user, onSignOut, remoteData, onRefresh }: { user?: User | null; onSignOut?: () => Promise<void>; remoteData?: WorkspaceBoard; onRefresh?: () => Promise<unknown> }) {
  const storageKey = user ? `orbit-board-v1:${user.id}` : 'orbit-board-v1'
  const currentName = user ? String(user.user_metadata.display_name ?? user.email?.split('@')[0] ?? 'You') : 'Shivam Rathore'
  const currentInitials = currentName.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || 'YO'
  const activePeople = user ? [{ initials: currentInitials, name: currentName, tone: 'sky' }] : people
  const [board, setBoard] = useState<BoardData>(() => {
    try {
      if (remoteData) return remoteData
      const saved = localStorage.getItem(storageKey)
      return saved ? JSON.parse(saved) as BoardData : starter
    } catch { return starter }
  })
  const [query, setQuery] = useState('')
  const [priorityFilter, setPriorityFilter] = useState('All priorities')
  const [selected, setSelected] = useState<Card | null>(null)
  const [cardDialog, setCardDialog] = useState(false)
  const [columnDialog, setColumnDialog] = useState(false)
  const [targetColumn, setTargetColumn] = useState('progress')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [toast, setToast] = useState('')
  const [commentDraft, setCommentDraft] = useState('')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [draggingId, setDraggingId] = useState<string | null>(null)

  useEffect(() => {
    if (remoteData) setBoard(remoteData)
  }, [remoteData])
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
        setCardDialog(false); setColumnDialog(false); setSelected(null)
      } else if (event.key.toLowerCase() === 'n' && !command && !(event.target instanceof HTMLInputElement) && !(event.target instanceof HTMLTextAreaElement) && !(event.target instanceof HTMLSelectElement)) {
        setEditingId(null); setTargetColumn('backlog'); setCardDialog(true)
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [])

  const visibleCards = useMemo(() => board.cards.filter((card) => {
    const textMatch = `${card.title} ${card.description} ${card.id} ${card.label}`.toLowerCase().includes(query.toLowerCase())
    const priorityMatch = priorityFilter === 'All priorities' || card.priority === priorityFilter
    return textMatch && priorityMatch
  }), [board.cards, query, priorityFilter])
  const selectedActivity = selected ? remoteData?.activity.filter((item) => item.cardId === selected.id) ?? [] : []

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
      labelTone: 'violet',
      due: String(form.get('due') ?? '') || undefined,
      assignee: 'You', initials: 'SR', comments: editingId ? (board.cards.find((card) => card.id === editingId)?.comments ?? 0) : 0,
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

  function addColumn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const previousBoard = board
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name') ?? '').trim()
    if (!name) return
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
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`}>
        <div className="workspace-switcher"><div className="workspace-logo">o</div><div className="workspace-copy"><strong>{remoteData?.workspaceName ?? 'Orbit Studio'}</strong><span>{user ? 'Workspace' : 'Free workspace'}</span></div><ChevronDown size={15} /></div>
        <button className="quick-search" onClick={() => document.getElementById('board-search')?.focus()}><Search size={15} /><span>Quick search</span><kbd>⌘ K</kbd></button>
        <div className="side-group"><span className="side-label">WORKSPACE</span>
          <a className="side-link" href="#inbox"><Inbox size={16} /><span>Inbox</span><span className="side-count">3</span></a>
          <a className="side-link" href="#activity"><Activity size={16} /><span>Activity</span></a>
        </div>
        <div className="side-group board-nav"><div className="side-heading"><span className="side-label">YOUR BOARDS</span><button aria-label="Add board" onClick={() => setToast('Board creation is coming next')}><Plus size={15} /></button></div>
          <a className="side-link active" href="#board"><LayoutGrid size={16} /><span>Product roadmap</span><MoreHorizontal size={15} className="side-more" /></a>
          <a className="side-link" href="#design"><Hash size={16} /><span>Design queue</span></a>
          <a className="side-link" href="#engineering"><Hash size={16} /><span>Engineering</span></a>
          <button className="side-link add-board" onClick={() => setToast('Board creation is coming next')}><Plus size={16} /><span>Add a board</span></button>
        </div>
        <div className="side-bottom"><div className="side-group"><span className="side-label">TEAM</span><div className="member-stack">{activePeople.slice(0, 3).map((person) => <span className={`avatar avatar-${person.tone}`} title={person.name} key={person.initials}>{person.initials}</span>)}<button className="avatar-add" aria-label="Invite a teammate" onClick={() => setToast('Invites will be available after workspace setup')}><Plus size={14} /></button><span className="member-caption">{user ? '1 member' : '4 members'}</span></div></div><a className="side-link" href="#settings"><Settings2 size={16} /><span>Settings</span></a><a className="side-link" href="#help"><CircleHelp size={16} /><span>Help & feedback</span></a><div className="user-card"><span className="avatar avatar-sky">{currentInitials}</span><div><strong>{currentName}</strong><span>{user ? user.email : 'Demo account'}</span></div>{onSignOut && <button className="signout-button" aria-label="Sign out" title="Sign out" onClick={() => onSignOut().catch(() => setToast('Could not sign out. Please try again.'))}><MoreHorizontal size={17} /></button>}</div></div>
      </aside>
      {sidebarOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
      <main className="main-area" id="board">
        <header className="topbar"><div className="crumbs"><button className="mobile-menu" onClick={() => setSidebarOpen(true)} aria-label="Open navigation"><Menu size={19} /></button><span>{remoteData?.workspaceName ?? 'Orbit Studio'}</span><ChevronRight size={14} /><strong>{remoteData?.boardName ?? 'Product roadmap'}</strong><ChevronDown size={14} /></div><div className="top-actions"><button className="icon-button notification" aria-label="Notifications" onClick={() => setToast('You’re all caught up')}><Bell size={17} /><i /></button><span className="top-divider" /><button className="help-button" onClick={() => setToast('Tip: drag a task between columns to update its status')}><CircleHelp size={16} /><span>Help</span></button></div></header>
        <div className="board-content">
          <div className="board-title-row"><div><div className="board-kicker"><span className="kicker-dot" /> {user ? remoteData?.workspaceName.toUpperCase() : 'PRODUCT TEAM'} <span className="kicker-slash">/</span> {user ? 'SHARED BOARD' : 'Q4 2026'}</div><h1>{remoteData?.boardName ?? 'Product roadmap'} <button className="title-menu" aria-label="Board actions" onClick={() => setToast('Board settings will be available soon')}><MoreHorizontal size={20} /></button></h1><p className="board-description">A shared view of what we’re making happen.</p></div><button className="share-button" onClick={() => setToast('Invites will be available in the next collaboration milestone')}><Plus size={16} /> <span>Invite</span></button></div>
          <div className="toolbar"><div className="toolbar-left"><div className="search-box"><Search size={15} /><input id="board-search" placeholder="Search tasks…" value={query} onChange={(event) => setQuery(event.target.value)} /><kbd>⌘ F</kbd></div><label className="filter-select"><Filter size={15} /><select aria-label="Filter by priority" value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value)}><option>All priorities</option><option>Urgent</option><option>High</option><option>Medium</option><option>Low</option></select><ChevronDown size={13} /></label></div><div className="toolbar-right"><div className="collaborators" aria-label={user ? 'You are the only workspace member' : 'Sample workspace members'}>{activePeople.map((person) => <span className={`avatar avatar-${person.tone}`} title={person.name} key={person.initials}>{person.initials}{!user && <i />}</span>)}</div><button className="view-button" onClick={() => setToast('Board view selected')}><LayoutGrid size={15} /><span>Board</span><ChevronDown size={13} /></button></div></div>
          <div className="board-scroll"><div className="board-columns">
            {board.columns.map((column) => {
              const cards = visibleCards.filter((card) => card.columnId === column.id)
              return <section className={`column column-${column.color}`} key={column.id} onDragOver={(event) => event.preventDefault()} onDrop={(event) => onDrop(event, column.id)} aria-label={`${column.name} column`}>
                <div className="column-header"><div className="column-title"><span className={`column-indicator ${column.color}`} /><h2>{column.name}</h2><span className="column-count">{cards.length}</span></div><button className="icon-button column-menu" aria-label={`${column.name} options`} onClick={() => setToast('Column options are coming next')}><MoreHorizontal size={17} /></button></div>
                <div className="card-list">{cards.map((card) => <article className={`task-card ${draggingId === card.id ? 'is-dragging' : ''}`} key={card.id} draggable onDragStart={(event) => { event.dataTransfer.setData('text/plain', card.id); setDraggingId(card.id) }} onDragEnd={() => setDraggingId(null)} onClick={() => setSelected(card)} onKeyDown={(event) => { if (event.key === 'Enter') setSelected(card) }} tabIndex={0} aria-label={`${card.id}: ${card.title}`}>
                  <div className="task-top"><span className="task-id">{cardCode(card.id)}</span><button className="card-more" aria-label={`Edit ${card.title}`} onClick={(event) => { event.stopPropagation(); editCard(card) }}><MoreHorizontal size={16} /></button></div>
                  <h3>{card.title}</h3><p className="task-description">{card.description}</p>
                  <div className="task-meta"><span className={`label-pill ${card.labelTone}`}>{card.label}</span><span className={`priority priority-${card.priority.toLowerCase()}`}><i />{card.priority}</span></div>
                  <div className="task-footer"><div className="task-signals">{card.due && <span className={`due-date ${formatDueDate(card.due) === 'Oct 17' ? 'due-soon' : ''}`}><CalendarDays size={13} />{formatDueDate(card.due)}</span>}<span className="comment-count"><MessageCircle size={13} />{card.comments}</span></div><span className={`avatar avatar-${card.initials === 'MC' ? 'peach' : card.initials === 'AK' ? 'lilac' : 'mint'}`} title={card.assignee}>{card.initials}</span></div>
                </article>)}
                  {cards.length === 0 && <div className="empty-column">{query || priorityFilter !== 'All priorities' ? 'No tasks match these filters.' : 'Nothing here yet. Add a task to get started.'}</div>}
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
            <form className="comment-box" onSubmit={(event) => void sendComment(event)}><span className="avatar avatar-sky">{currentInitials}</span><input aria-label="Leave a comment" value={commentDraft} onChange={(event) => setCommentDraft(event.target.value)} placeholder="Leave a comment…" maxLength={2000} /><button aria-label="Send comment" type="submit" disabled={!commentDraft.trim()}><ArrowRight size={16} /></button></form>
          </div>
          <div className="detail-bottom"><button className="delete-button" onClick={() => deleteCard(selected.id)}><Archive size={15} /> Delete task</button><button className="move-button" onClick={() => { const next = board.columns[(board.columns.findIndex((item) => item.id === selected.columnId) + 1) % board.columns.length]; moveCard(selected.id, next.id); setSelected({ ...selected, columnId: next.id }) }}>Move to next <ArrowRight size={14} /></button></div>
        </aside></div>}

      {cardDialog && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) { setCardDialog(false); setSelected(null) } }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="card-dialog-title"><div className="modal-heading"><div><span className="eyebrow">TASK DETAILS</span><h2 id="card-dialog-title">{editingId ? 'Edit task' : 'Create a task'}</h2></div><button className="icon-button" aria-label="Close dialog" onClick={() => { setCardDialog(false); setSelected(null) }}><X size={18} /></button></div><form onSubmit={saveCard} className="card-form"><label>Title<input autoFocus name="title" required maxLength={160} defaultValue={editingId ? board.cards.find((card) => card.id === editingId)?.title : ''} placeholder="What needs to get done?" /></label><label>Description<textarea name="description" rows={4} maxLength={5000} defaultValue={editingId ? board.cards.find((card) => card.id === editingId)?.description : ''} placeholder="Add a little context…" /></label><div className="form-row"><label>Status<select name="columnId" defaultValue={targetColumn}>{board.columns.map((column) => <option key={column.id} value={column.id}>{column.name}</option>)}</select></label><label>Priority<select name="priority" defaultValue={editingId ? board.cards.find((card) => card.id === editingId)?.priority : 'Medium'}>{(['Urgent', 'High', 'Medium', 'Low'] as Priority[]).map((priority) => <option key={priority}>{priority}</option>)}</select></label></div><div className="form-row"><label>Label<input name="label" defaultValue={editingId ? board.cards.find((card) => card.id === editingId)?.label : 'Product'} /></label><label>Due date<input type="date" name="due" defaultValue={toDateInput(editingId ? board.cards.find((card) => card.id === editingId)?.due : '')} /></label></div><div className="modal-actions"><button type="button" className="cancel-button" onClick={() => { setCardDialog(false); setSelected(null) }}>Cancel</button><button className="primary-button" type="submit">{editingId ? 'Save changes' : 'Create task'} <Check size={15} /></button></div></form></section></div>}

      {columnDialog && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setColumnDialog(false) }}><section className="modal modal-small" role="dialog" aria-modal="true" aria-labelledby="column-dialog-title"><div className="modal-heading"><div><span className="eyebrow">BOARD SETUP</span><h2 id="column-dialog-title">Add a column</h2></div><button className="icon-button" aria-label="Close dialog" onClick={() => setColumnDialog(false)}><X size={18} /></button></div><form onSubmit={addColumn} className="card-form"><label>Column name<input autoFocus name="name" required maxLength={40} placeholder="e.g. Ready to ship" /></label><div className="modal-actions"><button type="button" className="cancel-button" onClick={() => setColumnDialog(false)}>Cancel</button><button className="primary-button" type="submit">Add column <Check size={15} /></button></div></form></section></div>}

      {toast && <div className="toast" role="status"><span className="toast-check"><Check size={14} /></span>{toast}<button aria-label="Dismiss notification" onClick={() => setToast('')}><X size={14} /></button></div>}
      <button className="sr-only" onClick={() => setPriorityFilter('All priorities')}>Clear filters</button>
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
  const query = useQuery({ queryKey: ['workspace-board', user.id], queryFn: loadWorkspaceBoard, retry: 1 })
  if (query.isPending) return <main className="auth-loading"><span className="auth-brand-mark"><Orbit size={19} /></span><p>Loading your workspace…</p></main>
  if (query.isError) return <main className="auth-loading"><p>We couldn’t load your workspace.</p><button className="primary-button" onClick={() => void query.refetch()}>Try again</button><button className="cancel-button" onClick={() => void onSignOut()}>Sign out</button></main>
  if (!query.data) return <WorkspaceOnboarding onCreate={async (name) => { await createWorkspace(name); await queryClient.invalidateQueries({ queryKey: ['workspace-board', user.id] }) }} />
  if (!query.data.boardId) return <main className="auth-loading"><p>This workspace doesn’t have a board yet.</p><button className="primary-button" onClick={() => void query.refetch()}>Refresh</button></main>
  return <BoardApp user={user} onSignOut={onSignOut} remoteData={query.data} onRefresh={async () => { await query.refetch() }} />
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
