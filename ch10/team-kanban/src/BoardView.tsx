import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent, PointerEvent, ReactNode } from 'react'
import { addCard, loadBoard, moveCard, subscribeToBoard } from './board'
import type { Board, DropTarget, RealtimeStatus } from './board'

interface Draft {
  id: string
  columnId: string
  title: string
}

interface DragGesture {
  cardId: string
  pointerId: number
  startX: number
  startY: number
  moved: boolean
}

function getDropTarget(event: PointerEvent, movingCardId: string): DropTarget | null {
  const hit = document.elementFromPoint(event.clientX, event.clientY)
  const lane = hit?.closest<HTMLElement>('[data-column-id]')
  if (!lane?.dataset.columnId) return null

  const cards = Array.from(lane.querySelectorAll<HTMLElement>('[data-card-id]'))
  const before = cards.find((card) => {
    const bounds = card.getBoundingClientRect()
    return card.dataset.cardId !== movingCardId && event.clientY < bounds.top + bounds.height / 2
  })
  return { columnId: lane.dataset.columnId, beforeId: before?.dataset.cardId ?? null }
}

export function BoardView({ boardId, toolbar }: { boardId: string; toolbar: ReactNode }) {
  const [board, setBoard] = useState<Board | null>(null)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [realtime, setRealtime] = useState<RealtimeStatus>('connecting')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [draggedId, setDraggedId] = useState<string | null>(null)
  const [target, setTarget] = useState<DropTarget | null>(null)
  const writing = useRef(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const gesture = useRef<DragGesture | null>(null)
  const boardRequest = useRef<AbortController | null>(null)

  const refresh = useCallback(async (background = false) => {
    boardRequest.current?.abort()
    const controller = new AbortController()
    boardRequest.current = controller
    const { signal } = controller
    if (!background) {
      setLoading(true)
      setLoadError('')
    }
    try {
      const result = await loadBoard(boardId, signal)
      if (!signal.aborted) {
        setBoard(result)
        setLoadError('')
      }
    } catch (cause) {
      if (!signal.aborted) {
        setLoadError(cause instanceof Error ? cause.message : '보드를 불러오지 못했습니다.')
      }
    } finally {
      if (!signal.aborted) {
        boardRequest.current = null
        setLoading(false)
      }
    }
  }, [boardId])

  useEffect(() => {
    let active = true
    let refreshTimer: number | undefined

    function scheduleRefresh() {
      if (!active || refreshTimer !== undefined) return
      // A single drag can update several rows. Read the committed order once.
      refreshTimer = window.setTimeout(() => {
        refreshTimer = undefined
        void refresh(true)
      }, 75)
    }

    void refresh()
    const unsubscribe = subscribeToBoard(scheduleRefresh, (status) => {
      if (!active) return
      setRealtime(status)
      // Catch up on changes made before joining or while disconnected.
      if (status === 'connected') scheduleRefresh()
    })

    return () => {
      active = false
      window.clearTimeout(refreshTimer)
      boardRequest.current?.abort()
      unsubscribe?.()
    }
  }, [refresh])

  function openDraft(columnId: string) {
    setError('')
    setDraft({ id: crypto.randomUUID(), columnId, title: '' })
    dialog.current?.showModal()
  }

  async function save(action: () => Promise<void>, onSuccess?: () => void) {
    if (writing.current || loading) return
    writing.current = true
    setSaving(true)
    setError('')
    try {
      await action()
      onSuccess?.()
      await refresh()
    } catch {
      setError('카드를 저장하지 못했습니다. 다시 시도해 주세요.')
    } finally {
      writing.current = false
      setSaving(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft?.title.trim()) return
    const { id, columnId, title } = draft
    void save(() => addCard(id, columnId, title.trim()), () => dialog.current?.close())
  }

  function clearDrag() {
    gesture.current = null
    setDraggedId(null)
    setTarget(null)
  }

  function startDrag(event: PointerEvent<HTMLLIElement>, cardId: string) {
    if (busy || gesture.current || !event.isPrimary || event.button !== 0) return
    if (event.pointerType === 'touch' && !(event.target instanceof Element && event.target.closest('.grip'))) return
    gesture.current = {
      cardId,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function trackDrag(event: PointerEvent<HTMLLIElement>) {
    const current = gesture.current
    if (!current || current.pointerId !== event.pointerId) return
    if (!current.moved) {
      if (Math.hypot(event.clientX - current.startX, event.clientY - current.startY) < 6) return
      current.moved = true
      setDraggedId(current.cardId)
    }
    const next = getDropTarget(event, current.cardId)
    setTarget((previous) => previous?.columnId === next?.columnId &&
      previous?.beforeId === next?.beforeId ? previous : next)
  }

  function finishDrag(event: PointerEvent<HTMLLIElement>) {
    const current = gesture.current
    if (!current || current.pointerId !== event.pointerId) return
    const next = current.moved ? getDropTarget(event, current.cardId) : null
    clearDrag()
    if (next) void save(() => moveCard(current.cardId, next))
  }

  function moveWithKeyboard(event: KeyboardEvent<HTMLButtonElement>, laneIndex: number, cardIndex: number) {
    if (!board || saving || loading) return
    const lane = board.columns[laneIndex]
    const card = lane.cards[cardIndex]
    let next: DropTarget | undefined

    switch (event.key) {
      case 'ArrowUp':
        if (cardIndex > 0) next = { columnId: lane.id, beforeId: lane.cards[cardIndex - 1].id }
        break
      case 'ArrowDown':
        if (cardIndex < lane.cards.length - 1) {
          next = { columnId: lane.id, beforeId: lane.cards[cardIndex + 2]?.id ?? null }
        }
        break
      case 'ArrowLeft':
      case 'ArrowRight': {
        const adjacent = board.columns[laneIndex + (event.key === 'ArrowLeft' ? -1 : 1)]
        if (adjacent) next = { columnId: adjacent.id, beforeId: null }
        break
      }
      default:
        return
    }

    event.preventDefault()
    if (next) {
      const destination = next
      void save(() => moveCard(card.id, destination)).then(() => {
        document.getElementById('card-handle-' + card.id)?.focus()
      })
    }
  }

  const busy = saving || loading
  const realtimeLabel = {
    connecting: '실시간 연결 중',
    connected: '실시간 연결됨',
    disconnected: '실시간 연결 끊김',
  }[realtime]
  const notice = loadError || (!draft && error)

  return (
    <>
      <header className="masthead">
        <div className="brand"><span className="brand-icon" aria-hidden="true"><i /><i /><i /></span>우리 팀 보드</div>
        <div className="board-status">
          <div className="status" data-status={realtime} role="status">
            <span className="dot" aria-hidden="true" />{realtimeLabel}
          </div>
          {busy && <span className="operation-status" role="status">{saving ? '저장 중' : '불러오는 중'}</span>}
        </div>
      </header>

      <main>
        {toolbar}
        <div className="board-heading">
          <div>
            <h1>{board?.title ?? '우리 팀 보드'}</h1>
            <p>카드를 끌어 옮겨 진행 상태를 업데이트하세요.</p>
          </div>
          <button className="primary" type="button" disabled={busy || !board?.columns.length}
            onClick={() => board?.columns[0] && openDraft(board.columns[0].id)}>
            <span aria-hidden="true">+</span> 카드 추가
          </button>
        </div>

        {notice && (
          <div className="notice" role="alert">{notice}
            <button type="button" onClick={() => { setError(''); void refresh() }} disabled={busy}>다시 불러오기</button>
          </div>
        )}

        {!board && loading && <p className="loading">보드를 불러오는 중…</p>}

        <div className="lanes">
          {board?.columns.map((lane, laneIndex) => {
            const active = target?.columnId === lane.id
            return (
              <section className="lane" key={lane.id} data-tone={lane.position} data-active={active}
                data-column-id={lane.id} aria-labelledby={'lane-' + lane.id}>
                <div className="lane-heading">
                  <span className="dot" aria-hidden="true" />
                  <h2 id={'lane-' + lane.id}>{lane.title}</h2>
                  <span className="count" aria-label={lane.cards.length + '개 카드'}>{lane.cards.length}</span>
                </div>

                <ul className="cards">
                  {lane.cards.map((card, cardIndex) => (
                    <li className="card" key={card.id} data-card-id={card.id} data-dragging={draggedId === card.id}
                      data-interactive={!busy}
                      data-before={active && target.beforeId === card.id}
                      onPointerDown={(event) => startDrag(event, card.id)}
                      onPointerMove={trackDrag}
                      onPointerUp={finishDrag}
                      onLostPointerCapture={clearDrag}>
                      <button type="button" className="grip" id={'card-handle-' + card.id}
                        aria-label={card.title + ' 이동'}
                        aria-describedby="keyboard-help"
                        title="방향키로 이동"
                        onKeyDown={(event) => moveWithKeyboard(event, laneIndex, cardIndex)}>
                        <span aria-hidden="true" />
                      </button>
                      <span className="card-title">{card.title}</span>
                    </li>
                  ))}
                </ul>
                <div className="lane-space" data-before={active && target.beforeId === null}>
                  {lane.cards.length === 0 && <span>카드를 여기에 놓으세요</span>}
                </div>
                <button type="button" className="lane-add" onClick={() => openDraft(lane.id)} disabled={busy}>
                  <span aria-hidden="true">+</span> 카드 추가
                </button>
              </section>
            )
          })}
        </div>
        <p className="sr-only" id="keyboard-help">위·아래 방향키로 순서를, 왼쪽·오른쪽 방향키로 컬럼을 바꿉니다.</p>
      </main>

      <dialog ref={dialog} aria-labelledby="create-title"
        onClose={() => setDraft(null)} onCancel={(event) => { if (writing.current) event.preventDefault() }}>
        <form onSubmit={submit}>
          <h2 id="create-title">카드 추가</h2>
          <label htmlFor="card-title">카드 제목</label>
          <input id="card-title" placeholder="예: 회의록 정리하기" maxLength={120} required
            value={draft?.title ?? ''} disabled={saving} onChange={(event) => {
              const title = event.target.value
              setDraft((current) => current && { ...current, title })
            }} />
          <label htmlFor="card-lane">컬럼</label>
          <select id="card-lane" value={draft?.columnId ?? ''} disabled={saving}
            onChange={(event) => {
              const columnId = event.target.value
              setDraft((current) => current && { ...current, columnId })
            }}>
            {board?.columns.map((lane) => <option key={lane.id} value={lane.id}>{lane.title}</option>)}
          </select>
          {error && draft && <p className="form-error" role="alert">{error}</p>}
          <div className="dialog-actions">
            <button type="button" className="secondary" disabled={saving} onClick={() => dialog.current?.close()}>취소</button>
            <button type="submit" className="primary" disabled={busy || !draft?.title.trim()}>
              {saving ? '저장 중…' : '추가'}
            </button>
          </div>
        </form>
      </dialog>
    </>
  )
}
