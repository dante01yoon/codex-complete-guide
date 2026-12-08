import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import ChargingMap from './ChargingMap.jsx';
import { formatNumber, statuses } from './status.js';
import './styles.css';

const snapshotFormat = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23',
});

function Header({ fetchedAt }) {
  return (
    <header className="site-header">
      <div className="brand">
        <svg viewBox="0 0 40 40" fill="none" aria-hidden="true">
          <path d="M6 35V9a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v26M4 35h22M24 18h2.5a3 3 0 0 1 3 3v6a2.8 2.8 0 0 0 5.6 0V15m-2.8-6v4m5.6-4v4m-6 0h6v1a3 3 0 1 1-6 0v-1Z" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>
          <path d="M10 10h10v7H10zM16 20l-5 8h4l-1 6 6-9h-5l1-5Z" fill="currentColor"/>
        </svg>
        <h1>서울 전기차 충전소</h1>
      </div>
      {fetchedAt && (
        <div className="snapshot">
          <span>저장 스냅샷</span><time dateTime={fetchedAt}>{snapshotFormat.format(new Date(fetchedAt))} KST</time>
        </div>
      )}
    </header>
  );
}

function StatusPanel({ data, activeCode, onStatusChange, displayed }) {
  const total = Object.values(data.counts).reduce((sum, count) => sum + count, 0);
  const unmapped = data.stations.filter((station) => !station.position).length;
  return (
    <aside className="status-panel" aria-labelledby="status-title">
      <div className="status-heading">
        <h2 id="status-title">충전기 현황</h2>
        <p>서울특별시 <span>·</span> 저장 데이터</p>
      </div>
      <div className="totals">
        <div className="total-label">총 충전기</div>
        <div className="total-value">{formatNumber(total)}<small>기</small></div>
        <div className="station-total">충전소 <strong>{formatNumber(data.stations.length)}</strong>곳</div>
      </div>
      <div className="status-strip" aria-hidden="true">
        {displayed.map(({ code, color }) => {
          const count = data.counts[code] ?? 0;
          const percent = total ? count / total * 100 : 0;
          return <div key={code} style={{ flexGrow: count, background: color, opacity: activeCode && code !== activeCode ? 0.34 : 1 }}>
            {percent >= 11 && `${percent.toFixed(1)}%`}
          </div>;
        })}
      </div>
      <div className="status-list-heading">
        <h3>상태별 충전기</h3>
        <button aria-pressed={!activeCode} type="button" onClick={() => onStatusChange(null)}>전체 보기</button>
      </div>
      <ul className="status-list">
        {displayed.map(({ code, label, color }) => (
          <li key={code}>
            <button aria-pressed={activeCode === code} type="button"
              onClick={() => onStatusChange(activeCode === code ? null : code)}
              style={{ '--status-color': color }}>
              <span className="status-name"><i className="dot" />{label}</span>
              <strong>{formatNumber(data.counts[code] ?? 0)}</strong>
            </button>
          </li>
        ))}
      </ul>
      <footer className="source-note">
        <span>삭제 표시 충전기 {formatNumber(data.deleted)}기 집계 제외</span>
        {!!unmapped && <span>좌표 누락·이상 충전소 {formatNumber(unmapped)}곳 지도 제외</span>}
        <a href="https://www.data.go.kr/data/15076352/openapi.do" target="_blank" rel="noreferrer">출처 · 한국환경공단 전기자동차 충전소 정보 ↗</a>
      </footer>
    </aside>
  );
}

function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [activeCode, setActiveCode] = useState(null);

  useEffect(() => {
    const request = new AbortController();
    fetch(`${import.meta.env.BASE_URL}chargers.json`, { signal: request.signal })
      .then((response) => {
        if (!response.ok) throw new Error('Snapshot unavailable');
        return response.json();
      })
      .then(setData)
      .catch(() => { if (!request.signal.aborted) setError(true); });
    return () => request.abort();
  }, []);

  const displayed = statuses.filter(({ code }) => code !== '6' || data?.counts[code]);

  return (
    <div className="app-shell">
      <Header fetchedAt={data?.fetchedAt}/>
      {data ? (
        <main className="dashboard">
          <ChargingMap stations={data.stations} districts={data.districts} activeCode={activeCode} enabledStatuses={displayed}/>
          <StatusPanel data={data} activeCode={activeCode} onStatusChange={setActiveCode} displayed={displayed}/>
        </main>
      ) : <p className="app-message" role={error ? 'alert' : 'status'}>
        {error ? '저장된 충전소 데이터를 불러오지 못했습니다.' : '저장된 충전소 데이터를 불러오는 중…'}
      </p>}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
