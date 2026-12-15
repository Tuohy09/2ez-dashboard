import { useRef, useState } from 'react';
import { refreshDashboard } from './refreshDashboard';

export default function RefreshButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const locked = useRef(false);
  async function refresh() {
    if (locked.current) return;
    const detail = {};
    if (!window.dispatchEvent(new CustomEvent('2ez-before-refresh', { cancelable: true, detail }))) return;
    locked.current = true;
    setBusy(true); setError('');
    try { await refreshDashboard(detail.page); }
    catch (error) { setError(error.name === 'TimeoutError' ? 'Refresh timed out. Check your connection and try again.' : error.message); }
    finally { locked.current = false; setBusy(false); }
  }
  return <>
    <button className="refresh-button" type="button" aria-label="Refresh dashboard" title="Clear cached data and reload all assets" aria-busy={busy} disabled={busy} onClick={refresh}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6.1 7a7 7 0 0 1 11.6-1L20 9M4 15l2.3 3A7 7 0 0 0 17.9 17"/></svg>
      {busy ? 'Refreshing…' : 'Refresh dashboard'}
    </button>
    {busy && <div className="refresh-feedback" role="status">Refreshing data and assets…</div>}
    {error && <div className="refresh-feedback refresh-error" role="alert"><span>{error}</span><button type="button" onClick={refresh}>Try again</button><button type="button" aria-label="Dismiss refresh error" onClick={() => setError('')}>Dismiss</button></div>}
  </>;
}
