import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Check, Circle, Ellipsis, GripVertical, Layers3, Plus, UserPlus, X,
} from 'lucide-react';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import { InviteDialog, PageHeader } from './account.jsx';
import { WorkspaceApp } from './workspace.jsx';
import { readBoard, saveCard, watchBoard } from './board.js';
import './style.css';

function CardDialog({ dialog, lanes, busy, error, onClose, onSave }) {
  const element = useRef(null);
  const titleInput = useRef(null);
  const [laneId, setLaneId] = useState(dialog.laneId);
  const [title, setTitle] = useState('');
  const [beforeId, setBeforeId] = useState('');
  const adding = dialog.type === 'add';
  const lane = lanes.find((item) => item.id === laneId);

  useEffect(() => {
    element.current.showModal();
    titleInput.current?.focus();
  }, []);

  function submit(event) {
    event.preventDefault();
    onSave({
      cardId: dialog.cardId,
      laneId,
      title: adding ? title.trim() : null,
      beforeId: adding ? null : beforeId || null,
    });
  }

  return (
    <dialog
      ref={element}
      aria-labelledby="dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <form onSubmit={submit}>
        <div className="dialog-header">
          <h2 id="dialog-title">{adding ? '카드 추가' : '카드 이동'}</h2>
          <button type="button" className="icon-button" aria-label="닫기" onClick={onClose} disabled={busy}>
            <X size={21} />
          </button>
        </div>
        {adding ? (
          <label>
            카드 제목
            <input
              ref={titleInput}
              required
              disabled={busy}
              maxLength={160}
              placeholder="어떤 작업인가요?"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
        ) : <p className="moving-title">{dialog.title}</p>}
        <label>
          컬럼
          <select value={laneId} disabled={busy} onChange={(event) => {
            setLaneId(event.target.value);
            setBeforeId('');
          }}>
            {lanes.map((item) => <option value={item.id} key={item.id}>{item.title}</option>)}
          </select>
        </label>
        {!adding && (
          <label>
            위치
            <select value={beforeId} disabled={busy} onChange={(event) => setBeforeId(event.target.value)}>
              <option value="">맨 아래</option>
              {lane.cards.filter((card) => card.id !== dialog.cardId).map((card) => (
                <option key={card.id} value={card.id}>{card.title} 앞</option>
              ))}
            </select>
          </label>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="secondary" disabled={busy} onClick={onClose}>취소</button>
          <button className="primary" disabled={busy || (adding && !title.trim())}>
            {busy ? '저장 중…' : adding ? '추가' : '이동'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

const laneStyles = [
  { name: 'todo', Icon: Layers3 },
  { name: 'doing', Icon: Circle },
  { name: 'done', Icon: Check },
];

function BoardView({ selection, onSignOut, controls }) {
  const [board, setBoard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [syncError, setSyncError] = useState('');
  const [connection, setConnection] = useState('connecting');
  const [dialogError, setDialogError] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [dialog, setDialog] = useState(null);
  const [inviting, setInviting] = useState(false);
  const [dragId, setDragId] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);
  const operation = useRef(false);
  const boardRequest = useRef(0);

  const syncBoard = useCallback(async (failureMessage) => {
    const request = ++boardRequest.current;
    try {
      const nextBoard = await readBoard(selection.id);
      if (request === boardRequest.current) {
        setBoard(nextBoard);
        setSyncError('');
      }
    } catch (problem) {
      if (request === boardRequest.current) {
        setSyncError(failureMessage ?? (
          problem instanceof Error ? problem.message : '보드를 불러오지 못했습니다.'
        ));
      }
    } finally {
      if (request === boardRequest.current) setLoading(false);
    }
  }, [selection.id]);

  function reload() {
    setLoading(true);
    setError('');
    void syncBoard();
  }

  useEffect(() => {
    let active = true;
    const stopWatching = watchBoard(
      selection.id,
      () => { if (active) void syncBoard(); },
      (status) => {
        if (!active) return;
        const connected = status === 'SUBSCRIBED';
        setConnection(connected ? 'connected' : 'disconnected');
        // Fetch after subscribing to catch changes during startup or a disconnect.
        if (connected) void syncBoard();
      },
    );
    void syncBoard();

    return () => {
      active = false;
      boardRequest.current += 1;
      stopWatching();
    };
  }, [selection.id, syncBoard]);

  function openAdd(laneId) {
    setDialogError('');
    setDialog({ type: 'add', laneId, cardId: crypto.randomUUID() });
  }

  function openMove(card, laneId) {
    setDialogError('');
    setDialog({ type: 'move', laneId, cardId: card.id, title: card.title });
  }

  async function persist(change) {
    if (operation.current) return;
    operation.current = true;
    setBusy(true);
    setError('');
    setDialogError('');
    setAnnouncement('');
    try {
      await saveCard(selection.id, change);
      setDialog(null);
      setAnnouncement(change.title ? '카드를 추가했습니다.' : '카드 위치를 저장했습니다.');
      await syncBoard('DB에 저장했습니다. 화면에 반영하려면 다시 불러와 주세요.');
    } catch {
      const message = '저장 결과를 확인하지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.';
      if (dialog) setDialogError(message);
      else setError(message);
    } finally {
      setBusy(false);
      operation.current = false;
    }
  }

  function clearDrag() {
    setDragId(null);
    setDropTarget(null);
  }

  function allowDrop(event, laneId, beforeId = null) {
    if (!dragId || busy) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'move';
    setDropTarget({ laneId, beforeId });
  }

  function drop(event, laneId, beforeId = null) {
    if (!dragId || busy) return;
    event.preventDefault();
    event.stopPropagation();
    clearDrag();
    if (dragId !== beforeId) void persist({ cardId: dragId, laneId, beforeId });
  }

  const lanes = board?.columns ?? [];
  const disabled = busy || loading;

  return (
    <>
      <PageHeader connection={connection} onSignOut={onSignOut} />

      <main className="shell">
        {controls}
        <div className="board-header">
          <div>
            <h1>{board?.title ?? selection.title}</h1>
            <p>카드를 끌어 놓아 작업 상태와 순서를 바꿀 수 있어요.</p>
          </div>
          <div className="board-actions">
            {selection.role === 'owner' && (
              <button className="secondary" onClick={() => setInviting(true)}>
                <UserPlus size={18} /> 멤버 초대
              </button>
            )}
            <button className="primary" disabled={disabled || !lanes.length} onClick={() => openAdd(lanes[0].id)}>
              <Plus size={20} /> 카드 추가
            </button>
          </div>
        </div>
        <div className="access access-member">{selection.role === 'owner' ? '보드 소유자' : '보드 멤버'}</div>

        <p className="sr-only" role="status">{announcement}</p>
        {(error || syncError) && <div className="notice" role="alert">
          <span>{error || syncError}</span>
          <button className="secondary" onClick={reload} disabled={disabled}>다시 불러오기</button>
        </div>}
        {!board && loading && <p className="loading" role="status">보드를 불러오는 중…</p>}

        <div className="lanes" aria-label="칸반 보드" aria-busy={disabled}>
          {lanes.map((lane, index) => {
            const { name, Icon } = laneStyles[index] ?? laneStyles[0];
            const atEnd = dropTarget?.laneId === lane.id && dropTarget.beforeId === null;
            return (
              <section
                className={`lane lane-${name}${atEnd ? ' drop-lane' : ''}`}
                aria-labelledby={`lane-${lane.id}`}
                data-lane={lane.title}
                key={lane.id}
                onDragOver={(event) => allowDrop(event, lane.id)}
                onDrop={(event) => drop(event, lane.id)}
              >
                <div className="lane-header">
                  <span className="lane-dot" aria-hidden="true" />
                  <h2 id={`lane-${lane.id}`}>{lane.title}</h2>
                  <span className="count" aria-label={`카드 ${lane.cards.length}개`}>{lane.cards.length}</span>
                  <button
                    className="icon-button"
                    aria-label={`${lane.title} 카드 추가`}
                    onClick={() => openAdd(lane.id)}
                    disabled={disabled}
                  >
                    <Plus size={21} />
                  </button>
                </div>

                <ul className="cards">
                  {lane.cards.map((card) => (
                    <li
                      className={`card${dragId === card.id ? ' dragging' : ''}${dropTarget?.beforeId === card.id && dragId !== card.id ? ' drop-before' : ''}`}
                      key={card.id}
                      draggable={!disabled}
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = 'move';
                        event.dataTransfer.setData('text/plain', card.title);
                        setDragId(card.id);
                      }}
                      onDragEnd={clearDrag}
                      onDragOver={(event) => allowDrop(event, lane.id, card.id)}
                      onDrop={(event) => drop(event, lane.id, card.id)}
                    >
                      <GripVertical size={17} className="grip" aria-hidden="true" />
                      <span className="card-title">{card.title}</span>
                      <button
                        className="icon-button"
                        aria-label={`${card.title} 이동`}
                        onClick={() => openMove(card, lane.id)}
                        disabled={disabled}
                      >
                        <Ellipsis size={21} />
                      </button>
                    </li>
                  ))}
                </ul>

                {!lane.cards.length && (
                  <div className="empty">
                    <span className="empty-icon"><Icon size={25} strokeWidth={2.3} aria-hidden="true" /></span>
                    <p>아직 카드가 없어요</p>
                  </div>
                )}

                <button className="lane-add" onClick={() => openAdd(lane.id)} disabled={disabled}>
                  <Plus size={17} /> 카드 추가
                </button>
              </section>
            );
          })}
        </div>
      </main>

      {dialog && (
        <CardDialog
          key={dialog.cardId}
          dialog={dialog}
          lanes={lanes}
          busy={busy}
          error={dialogError}
          onClose={() => setDialog(null)}
          onSave={persist}
        />
      )}
      {inviting && <InviteDialog board={selection} onClose={() => setInviting(false)} />}
    </>
  );
}

createRoot(document.getElementById('root')).render(<WorkspaceApp BoardView={BoardView} />);
