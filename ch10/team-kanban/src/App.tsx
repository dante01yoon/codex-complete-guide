import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { BoardView } from './BoardView'
import {
  authenticate, createBoard, inviteMember, listMemberBoards, removeMember, signOut, watchSession,
} from './board'
import type { MemberBoard } from './board'

type AuthMode = 'signin' | 'signup'
type WorkspaceAction = 'create' | 'invite' | 'remove'

function PlainPage({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="masthead">
        <div className="brand"><span className="brand-icon" aria-hidden="true"><i /><i /><i /></span>우리 팀 보드</div>
      </header>
      <main>{children}</main>
    </>
  )
}

function AuthForm({ mode, onModeChange }: {
  mode: AuthMode
  onModeChange: (mode: AuthMode) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const joining = mode === 'signup'

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const session = await authenticate(mode, String(values.get('email')).trim(), String(values.get('password')))
      if (joining && !session) {
        form.reset()
        setMessage('가입 확인 메일을 보냈습니다. 이메일 확인 후 로그인해 주세요.')
      }
    } catch (cause) {
      const code = (cause as { code?: string } | null)?.code
      if (code === 'email_not_confirmed') setError('이메일 확인을 완료한 뒤 로그인해 주세요.')
      else if (code === 'invalid_credentials') setError('이메일 또는 비밀번호를 확인해 주세요.')
      else setError(joining ? '회원가입을 완료하지 못했습니다. 입력을 확인하고 다시 시도해 주세요.'
        : '로그인에 실패했습니다. 잠시 후 다시 시도해 주세요.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <PlainPage>
      <section className="auth-panel" aria-labelledby="auth-title">
        <h1 id="auth-title">{joining ? '회원가입' : '로그인'}</h1>
        <form onSubmit={submit}>
          <label htmlFor="auth-email">이메일</label>
          <input id="auth-email" name="email" type="email" autoComplete="username" required />
          <label htmlFor="auth-password">비밀번호</label>
          <input id="auth-password" name="password" type="password" required
            minLength={joining ? 6 : undefined} autoComplete={joining ? 'new-password' : 'current-password'} />
          {error && <p className="form-error" role="alert">{error}</p>}
          {message && <p className="success-message" role="status">{message}</p>}
          <button type="submit" className="primary" disabled={busy}>
            {busy ? '처리 중…' : joining ? '회원가입' : '로그인'}
          </button>
        </form>
        <div className="auth-links">
          <button type="button" className="link-button" disabled={busy}
            onClick={() => onModeChange(joining ? 'signin' : 'signup')}>
            {joining ? '로그인으로 이동' : '회원가입으로 이동'}
          </button>
        </div>
      </section>
    </PlainPage>
  )
}

function Workspace({ session, onSignOut }: { session: Session; onSignOut: () => Promise<void> }) {
  const userId = session.user.id
  const [boards, setBoards] = useState<MemberBoard[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [loading, setLoading] = useState(true)
  const [panel, setPanel] = useState<WorkspaceAction | null>(null)
  const [pending, setPending] = useState(false)
  const [boardError, setBoardError] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const request = useRef<AbortController | null>(null)
  const selected = boards.find(({ board }) => board.id === selectedId) ?? boards[0]

  const refreshBoards = useCallback(async () => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    try {
      const nextBoards = await listMemberBoards(userId, controller.signal)
      if (!controller.signal.aborted) {
        setBoards(nextBoards)
        setBoardError('')
      }
    } catch {
      if (!controller.signal.aborted) setBoardError('보드 목록을 불러오지 못했습니다.')
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }, [userId])

  useEffect(() => {
    const refresh = () => { void refreshBoards() }
    refresh()
    window.addEventListener('focus', refresh)
    return () => {
      request.current?.abort()
      window.removeEventListener('focus', refresh)
    }
  }, [refreshBoards])

  function openPanel(next: WorkspaceAction) {
    setMessage('')
    setError('')
    setPanel(next)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || !panel) return
    const values = new FormData(event.currentTarget)
    setPending(true)
    setError('')
    try {
      if (panel === 'create') {
        const title = String(values.get('title')).trim()
        if (!title) return
        const id = await createBoard(title)
        request.current?.abort()
        setBoards((current) => [...current.filter(({ board }) => board.id !== id), { board: { id, title }, role: 'owner' }])
        setSelectedId(id)
        setLoading(false)
        setBoardError('')
        setMessage('보드를 만들었습니다.')
      } else if (selected?.role === 'owner') {
        const email = String(values.get('email')).trim()
        if (panel === 'remove') {
          await removeMember(selected.board.id, email)
          setMessage('이 멤버의 보드 접근 권한을 제거했습니다.')
        } else {
          await inviteMember(selected.board.id, email)
          setMessage('초대했습니다. 해당 계정의 보드 목록에서 열 수 있습니다.')
        }
      }
      setPanel(null)
    } catch (cause) {
      const code = (cause as { code?: string } | null)?.code
      if (panel === 'remove') {
        setError(code === 'P0002' ? '이 이메일로 내보낼 수 있는 멤버가 없습니다.' : '멤버를 내보내지 못했습니다.')
      } else if (panel === 'invite') {
        setError(code === 'P0002' ? '이 이메일로 가입하고 확인을 마친 계정이 필요합니다.' : '멤버를 초대하지 못했습니다.')
      } else {
        setError('보드를 만들지 못했습니다.')
      }
    } finally {
      setPending(false)
    }
  }

  async function logout() {
    setPending(true)
    setError('')
    try {
      await onSignOut()
    } catch {
      setError('로그아웃하지 못했습니다. 다시 시도해 주세요.')
      setPending(false)
    }
  }

  const toolbar = (
    <>
      <div className="workspace-bar" aria-label="보드 및 계정">
        <div className="workspace-actions">
          {selected && (
            <>
              <label className="sr-only" htmlFor="board-picker">보드 선택</label>
              <select id="board-picker" value={selected.board.id} disabled={pending} onChange={(event) => {
                setSelectedId(event.target.value)
                setPanel(null)
                setError('')
                setMessage('')
              }}>
                {boards.map(({ board }) => <option key={board.id} value={board.id}>{board.title}</option>)}
              </select>
              <span className="member-role">{selected.role === 'owner' ? '소유자' : '멤버'}</span>
            </>
          )}
          <button type="button" className="secondary" disabled={pending} onClick={() => openPanel('create')}>보드 만들기</button>
          {selected?.role === 'owner' && (
            <>
              <button type="button" className="secondary" disabled={pending} onClick={() => openPanel('invite')}>멤버 초대</button>
              <button type="button" className="secondary" disabled={pending} onClick={() => openPanel('remove')}>멤버 내보내기</button>
            </>
          )}
        </div>
        <div className="account-actions">
          <span className="account-email">{session.user.email}</span>
          <button type="button" className="link-button" onClick={() => void logout()} disabled={pending}>로그아웃</button>
        </div>
      </div>
      {boardError && (
        <div className="notice" role="alert">{boardError}
          <button type="button" onClick={() => void refreshBoards()}>다시 불러오기</button>
        </div>
      )}
      {message && <p className="success-message board-message" role="status">{message}</p>}
      {panel && (
        <form className="workspace-form" key={panel} onSubmit={submit}>
          {panel === 'create' ? (
            <>
              <label htmlFor="new-board-title">보드 이름</label>
              <input id="new-board-title" name="title" placeholder="예: 제품 출시 준비" maxLength={80} required autoFocus />
            </>
          ) : (
            <>
              <label htmlFor="member-email">{panel === 'remove' ? '내보낼 멤버의 이메일' : '초대할 이메일'}</label>
              <input id="member-email" name="email" type="email" placeholder="가입한 계정의 이메일" required autoFocus />
            </>
          )}
          <div className="workspace-actions">
            <button type="submit" className="primary" disabled={pending}>
              {panel === 'create' ? '만들기' : panel === 'remove' ? '내보내기' : '초대하기'}
            </button>
            <button type="button" className="secondary" disabled={pending} onClick={() => { setPanel(null); setError('') }}>취소</button>
          </div>
        </form>
      )}
      {error && <p className="form-error board-message" role="alert">{error}</p>}
    </>
  )

  if (selected) {
    return <BoardView key={selected.board.id} boardId={selected.board.id} toolbar={toolbar} />
  }

  return (
    <PlainPage>
      {toolbar}
      <div className="workspace-empty">
        <h1>내 보드</h1>
        <p>{loading ? '보드를 불러오는 중…' : '보드를 만들거나 초대를 받으면 이곳에 표시됩니다.'}</p>
        {!loading && <button type="button" className="link-button" onClick={() => void refreshBoards()}>보드 목록 다시 불러오기</button>}
      </div>
    </PlainPage>
  )
}

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [mode, setMode] = useState<AuthMode>('signin')

  useEffect(() => watchSession(setSession), [])

  if (session === undefined) return <PlainPage><p role="status">세션 확인 중…</p></PlainPage>
  if (session) {
    return <Workspace key={session.user.id} session={session} onSignOut={async () => {
      setMode('signin')
      await signOut()
    }} />
  }

  return <AuthForm key={mode} mode={mode} onModeChange={setMode} />
}
