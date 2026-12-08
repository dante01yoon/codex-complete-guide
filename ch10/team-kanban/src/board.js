import { createClient } from '@supabase/supabase-js';

const tabKeyName = 'team-kanban-tab-id';
const tabId = window.sessionStorage.getItem(tabKeyName) ?? crypto.randomUUID();
window.sessionStorage.setItem(tabKeyName, tabId);

const { VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY } = import.meta.env;
const supabase = VITE_SUPABASE_URL && VITE_SUPABASE_PUBLISHABLE_KEY
  ? createClient(VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, {
      auth: { storage: window.sessionStorage, storageKey: `team-kanban-auth-${tabId}` },
    })
  : null;

function client() {
  if (!supabase) throw new Error('.env.local에 Supabase URL과 공개 키를 설정해 주세요.');
  return supabase;
}

function unwrap({ data, error }) {
  if (error) throw error;
  return data;
}

export function watchSession(onSession) {
  const { data: { subscription } } = client().auth.onAuthStateChange((_, session) => onSession(session));
  return () => subscription.unsubscribe();
}

export async function signIn(email, password) {
  return unwrap(await client().auth.signInWithPassword({ email, password }));
}

export async function signUp(email, password) {
  return unwrap(await client().auth.signUp({
    email,
    password,
    options: { emailRedirectTo: window.location.origin },
  }));
}

export async function signOut() {
  unwrap(await client().auth.signOut({ scope: 'local' }));
}

export async function readWorkspace(email) {
  const db = client();
  const [boards, invitations] = await Promise.all([
    db.from('boards').select('id,title,board_members!inner(role)').order('created_at'),
    db.from('board_invitations').select('id,board_title').eq('email', email)
      .is('accepted_at', null).order('created_at'),
  ]);
  return {
    boards: unwrap(boards).map(({ board_members, ...board }) => ({
      ...board,
      role: board_members[0].role,
    })),
    invitations: unwrap(invitations),
  };
}

export async function createBoard(title) {
  return unwrap(await client().rpc('create_team_board', { p_title: title }));
}

export async function inviteMember(boardId, email) {
  unwrap(await client().rpc('invite_explicit_board_member', { p_board_id: boardId, p_email: email }));
}

export async function acceptInvitation(id) {
  return unwrap(await client().rpc('accept_board_invitation', { p_invite_id: id }));
}

export async function readBoard(boardId) {
  const data = unwrap(await client()
    .from('boards')
    .select('id,title,columns(id,title,position,cards(id,title,position))')
    .eq('id', boardId)
    .single());

  data.columns.sort((a, b) => a.position - b.position);
  for (const lane of data.columns) {
    lane.cards.sort((a, b) => a.position - b.position);
  }
  return data;
}

function watchChanges(topic, options, onChange, onStatus) {
  const db = client();
  const channel = db.channel(topic).on('postgres_changes', options, onChange).subscribe(onStatus);
  return () => { void db.removeChannel(channel); };
}

export function watchBoard(boardId, onChange, onStatus) {
  return watchChanges(`kanban-board-${boardId}`, {
    event: 'UPDATE',
    schema: 'public',
    table: 'board_revisions',
    filter: `board_id=eq.${boardId}`,
  }, onChange, onStatus);
}

export function watchInvitations(onChange) {
  return watchChanges('kanban-invitations', {
    event: 'INSERT',
    schema: 'public',
    table: 'board_invitations',
  }, onChange, (status) => { if (status === 'SUBSCRIBED') onChange(); });
}

export async function saveCard(boardId, { cardId, laneId, title = null, beforeId = null }) {
  const target = {
    p_board_id: boardId,
    p_card_id: cardId,
    p_column_id: laneId,
  };

  if (title !== null) {
    unwrap(await client().rpc('create_board_card', { ...target, p_title: title }));
    return;
  }

  unwrap(await client().rpc('save_board_card', {
    ...target,
    p_before_card_id: beforeId,
  }));
}
