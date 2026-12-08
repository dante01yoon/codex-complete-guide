import React, { useEffect, useState } from 'react';
import { Kanban, X } from 'lucide-react';
import { inviteMember, signIn, signUp } from './board.js';

const connectionLabels = {
  connecting: '실시간 연결 중…',
  connected: '실시간 연결됨',
  disconnected: '실시간 연결 끊김',
};

export function PageHeader({ connection, onSignOut }) {
  return (
    <header className="topbar">
      <div className="shell brand">
        <span className="brand-icon"><Kanban aria-hidden="true" size={24} strokeWidth={1.8} /></span>
        <span>팀 칸반</span>
        <div className="header-actions">
          {onSignOut && <button className="secondary" type="button" onClick={onSignOut}>로그아웃</button>}
          {connection && (
            <span className={`connection connection-${connection}`} role="status">
              <span className="connection-dot" aria-hidden="true" />
              {connectionLabels[connection]}
            </span>
          )}
        </div>
      </div>
    </header>
  );
}

export function AuthScreen() {
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const email = values.get('email').trim().toLowerCase();
      const password = values.get('password');
      if (register) {
        const { session } = await signUp(email, password);
        if (!session) setMessage('가입 요청을 접수했습니다. 받은 메일에서 주소를 인증한 뒤 로그인해 주세요.');
      } else {
        await signIn(email, password);
      }
      form.reset();
    } catch (problem) {
      if (problem.code === 'email_not_confirmed') {
        setError('가입 메일에서 이메일 주소를 먼저 인증해 주세요.');
      } else if (problem.code === 'invalid_credentials') {
        setError('이메일이나 비밀번호가 맞지 않습니다.');
      } else if (problem.code === 'email_address_invalid') {
        setError('이 주소로는 가입할 수 없습니다. 인증 메일을 받을 수 있는 이메일 주소를 입력해 주세요.');
      } else if (problem.code === 'over_email_send_rate_limit') {
        setError('이메일 발송 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.');
      } else {
        setError(register ? '가입 요청에 실패했습니다. 이메일 주소와 비밀번호를 확인해 주세요.' : '로그인하지 못했습니다. 잠시 후 다시 시도해 주세요.');
      }
    } finally {
      setBusy(false);
    }
  }

  function switchMode() {
    setRegister(!register);
    setError('');
    setMessage('');
  }

  return (
    <>
      <PageHeader />
      <main className="shell">
        <section className="auth-panel">
          <h1>{register ? '회원가입' : '로그인'}</h1>
          <form key={register ? 'signup' : 'signin'} onSubmit={submit}>
            <label>
              이메일
              <input name="email" type="email" autoComplete="email" maxLength={254} required disabled={busy} />
            </label>
            <label>
              비밀번호
              <input name="password" type="password" minLength={register ? 8 : undefined}
                autoComplete={register ? 'new-password' : 'current-password'} required disabled={busy} />
              {register && <small>8자 이상 입력해 주세요.</small>}
            </label>
            {error && <p className="error" role="alert">{error}</p>}
            {message && <p className="success-message" role="status">{message}</p>}
            <button className="primary" disabled={busy}>{busy ? '처리 중…' : register ? '가입하기' : '로그인'}</button>
          </form>
          <button type="button" className="text-button" onClick={switchMode} disabled={busy}>
            {register ? '로그인으로 돌아가기' : '회원가입'}
          </button>
        </section>
      </main>
    </>
  );
}

export function InviteDialog({ board, onClose }) {
  const [recipient, setRecipient] = useState('');
  const [savedEmail, setSavedEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialog = React.useRef(null);
  const field = React.useRef(null);

  useEffect(() => {
    dialog.current.showModal();
    field.current.focus();
  }, []);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const email = recipient.trim().toLowerCase();
      await inviteMember(board.id, email);
      setSavedEmail(email);
    } catch {
      setError('초대를 등록하지 못했습니다. 주소와 보드 권한을 확인해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  const subject = `[${board.title}] 팀 칸반 보드 초대`;
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
  const body = `‘${board.title}’ 보드에 초대했습니다. 팀 칸반에 ${savedEmail} 주소로 로그인하고 받은 초대에서 수락해 주세요.${local ? '' : '\n\n' + window.location.origin}`;
  const emailLink = `mailto:${encodeURIComponent(savedEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  return (
    <dialog ref={dialog} aria-labelledby="invite-title" onCancel={(event) => {
      event.preventDefault();
      if (!busy) onClose();
    }}>
      <form onSubmit={submit}>
        <div className="dialog-header">
          <h2 id="invite-title">멤버 초대</h2>
          <button type="button" className="icon-button" aria-label="닫기" onClick={onClose} disabled={busy}>
            <X size={21} />
          </button>
        </div>
        {savedEmail ? (
          <>
            <p className="success-message" role="status">{savedEmail}에 대한 초대를 등록했습니다.</p>
            <p>받는 사람이 이 주소로 로그인하면 받은 초대에서 수락할 수 있습니다.</p>
            <div className="dialog-actions">
              <button type="button" className="secondary" onClick={onClose}>완료</button>
              <a className="primary" href={emailLink}>초대 메일 작성</a>
            </div>
          </>
        ) : (
          <>
            <label>
              초대할 이메일
              <input ref={field} value={recipient} onChange={(event) => setRecipient(event.target.value)}
                type="email" maxLength={254} required disabled={busy} />
            </label>
            {error && <p className="error" role="alert">{error}</p>}
            <div className="dialog-actions">
              <button type="button" className="secondary" onClick={onClose} disabled={busy}>취소</button>
              <button className="primary" disabled={busy}>{busy ? '등록 중…' : '초대 등록'}</button>
            </div>
          </>
        )}
      </form>
    </dialog>
  );
}
