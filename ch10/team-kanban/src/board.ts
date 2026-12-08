import { createClient } from '@supabase/supabase-js'
import type { Session } from '@supabase/supabase-js'

export interface MemberBoard {
  board: { id: string; title: string }
  role: 'owner' | 'member'
}

export interface Card {
  id: string
  title: string
  column_id: string
  position: number
}

export interface Lane {
  id: string
  title: string
  position: number
  cards: Card[]
}

export interface Board {
  title: string
  columns: Lane[]
}

export interface DropTarget {
  columnId: string
  beforeId: string | null
}

export type RealtimeStatus = 'connecting' | 'connected' | 'disconnected'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

// Keep each tab's Auth session and Supabase BroadcastChannel separate.
function getTabStorageKey() {
  const key = 'team-kanban-tab-id'
  const tabId = sessionStorage.getItem(key) ?? crypto.randomUUID()
  sessionStorage.setItem(key, tabId)
  return 'team-kanban-auth-' + tabId
}

const supabase = url && key
  ? createClient(url, key, {
      auth: { storage: sessionStorage, storageKey: getTabStorageKey() },
    })
  : null

function client() {
  if (!supabase) throw new Error('Supabase 주소와 공개 키를 .env.local에 설정해 주세요.')
  return supabase
}

export function watchSession(onSession: (session: Session | null) => void) {
  if (!supabase) {
    onSession(null)
    return
  }
  const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
    onSession(session)
  })
  return () => subscription.unsubscribe()
}

export async function authenticate(mode: 'signin' | 'signup', email: string, password: string) {
  const auth = client().auth
  const { data, error } = mode === 'signup'
    ? await auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } })
    : await auth.signInWithPassword({ email, password })
  if (error) throw error
  return data.session
}

export async function signOut() {
  const { error } = await client().auth.signOut({ scope: 'local' })
  if (error) throw error
}

export async function listMemberBoards(userId: string, signal: AbortSignal) {
  const { data, error } = await client()
    .from('board_members')
    .select('role, board:boards!inner(id, title)')
    .eq('user_id', userId)
    .order('created_at')
    .abortSignal(signal)
    .overrideTypes<MemberBoard[], { merge: false }>()
  if (error) throw error
  return data
}

export async function createBoard(title: string): Promise<string> {
  const { data, error } = await client().rpc('kanban_create_board', { p_title: title })
  if (error) throw error
  return data
}

export async function inviteMember(boardId: string, email: string) {
  const { error } = await client().rpc('kanban_invite_member', { p_board_id: boardId, p_email: email })
  if (error) throw error
}

export async function removeMember(boardId: string, email: string) {
  const { error } = await client().rpc('kanban_remove_member', { p_board_id: boardId, p_email: email })
  if (error) throw error
}

export async function loadBoard(boardId: string, signal?: AbortSignal): Promise<Board> {
  const request = client()
    .from('boards')
    .select('title, columns(id, title, position, cards(id, title, column_id, position))')
    .eq('id', boardId)
    .order('position', { referencedTable: 'columns' })
    .order('position', { referencedTable: 'columns.cards' })

  const { data, error } = await (signal ? request.abortSignal(signal) : request).single()
  if (error) throw error
  return data
}

export function subscribeToBoard(
  onChange: () => void,
  onStatus: (status: RealtimeStatus) => void,
) {
  if (!supabase) {
    onStatus('disconnected')
    return
  }

  const channel = supabase
    .channel('kanban-board-' + crypto.randomUUID())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'cards' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'columns' }, onChange)
    .subscribe((status) => onStatus(status === 'SUBSCRIBED' ? 'connected' : 'disconnected'))

  return () => { void supabase.removeChannel(channel) }
}

export async function addCard(id: string, columnId: string, title: string) {
  const { error } = await client().rpc('kanban_add_card', {
    p_card_id: id,
    p_column_id: columnId,
    p_title: title,
  })
  if (error) throw error
}

export async function moveCard(id: string, target: DropTarget) {
  const { error } = await client().rpc('kanban_move_card', {
    p_card_id: id,
    p_column_id: target.columnId,
    p_before_card_id: target.beforeId,
  })
  if (error) throw error
}
