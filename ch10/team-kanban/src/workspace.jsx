import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AuthScreen, PageHeader } from './account.jsx';
import { acceptInvitation, createBoard, readWorkspace, signOut, watchInvitations, watchSession } from './board.js';

export function WorkspaceApp({ BoardView }) {
  const [session, setSession] = useState(undefined);
  const [error, setError] = useState('');

  useEffect(() => {
    try {
      return watchSession(setSession);
    } catch (problem) {
      setError(problem.message);
    }
  }, []);

  if (error || session === undefined) {
    return (
      <>
        <PageHeader />
        <main className="shell">
          {error ? <p role="alert">{error}</p> : <p role="status">로그인 상태를 확인하는 중…</p>}
        </main>
      </>
    );
  }

  return session
    ? <SignedIn key={session.user.id} email={session.user.email.toLowerCase()} BoardView={BoardView} />
    : <AuthScreen />;
}

function SignedIn({ email, BoardView }) {
  const [workspace, setWorkspace] = useState(null);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const request = useRef(0);
  const operation = useRef(false);

  const refresh = useCallback(async () => {
    const sequence = ++request.current;
    try {
      const data = await readWorkspace(email);
      if (sequence === request.current) {
        setWorkspace(data);
        setLoadError('');
      }
    } catch {
      if (sequence === request.current) setLoadError('보드와 초대를 불러오지 못했습니다.');
    }
  }, [email]);

  useEffect(() => {
    let active = true;
    const stop = watchInvitations(() => { if (active) void refresh(); });
    void refresh();
    return () => {
      active = false;
      request.current += 1;
      stop();
    };
  }, [refresh]);

  async function changeWorkspace(action, failureMessage) {
    if (operation.current) return;
    operation.current = true;
    setBusy(true);
    setActionError('');
    try {
      const boardId = await action();
      setSelected(boardId);
      await refresh();
    } catch {
      setActionError(failureMessage);
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }

  async function logOut() {
    setActionError('');
    try {
      await signOut();
    } catch {
      setActionError('로그아웃하지 못했습니다. 다시 시도해 주세요.');
    }
  }

  function makeBoard(event) {
    event.preventDefault();
    const title = new FormData(event.currentTarget).get('title').trim();
    if (title) void changeWorkspace(() => createBoard(title), '보드를 만들지 못했습니다.');
  }

  const boards = workspace?.boards ?? [];
  const invitations = workspace?.invitations ?? [];
  const selection = boards.find((board) => board.id === selected) ?? boards[0];
  const controls = (
    <div className="workspace-controls">
      <div className="workspace-row">
        <span className="account-email">{email}</span>
        {boards.length > 1 && (
          <select className="board-select" aria-label="보드 선택" value={selection.id}
            onChange={(event) => setSelected(event.target.value)}>
            {boards.map((board) => <option key={board.id} value={board.id}>{board.title}</option>)}
          </select>
        )}
        <details className="workspace-detail">
          <summary>보드 만들기</summary>
          <form className="workspace-form" onSubmit={makeBoard}>
            <label>보드 이름<input name="title" required maxLength={100} disabled={busy} /></label>
            <button className="primary" disabled={busy}>만들기</button>
          </form>
        </details>
      </div>
      {!!invitations.length && (
        <section className="invitations" aria-label="받은 초대">
          <h2>받은 초대</h2>
          {invitations.map((invite) => (
            <div className="invitation" key={invite.id}>
              <span>{invite.board_title}</span>
              <button className="primary" disabled={busy} onClick={() => void changeWorkspace(
                () => acceptInvitation(invite.id), '초대를 수락하지 못했습니다. 다시 확인해 주세요.',
              )}>초대 수락</button>
            </div>
          ))}
        </section>
      )}
      {(loadError || actionError) && (
        <div className="notice" role="alert">
          <span>{actionError || loadError}</span>
          {loadError && <button className="secondary" onClick={refresh}>다시 불러오기</button>}
        </div>
      )}
    </div>
  );

  if (selection) {
    return <BoardView key={selection.id} selection={selection} controls={controls} onSignOut={logOut} />;
  }

  return (
    <>
      <PageHeader onSignOut={logOut} />
      <main className="shell">
        {controls}
        {workspace ? (
          <section className="workspace-empty">
            <h1>참여 중인 보드가 없어요</h1>
            <p>새 보드를 만들거나 받은 초대를 수락해 주세요.</p>
            <button className="secondary" onClick={refresh}>받은 초대 확인</button>
          </section>
        ) : !loadError && <p role="status">보드와 초대를 확인하는 중…</p>}
      </main>
    </>
  );
}
