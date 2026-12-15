import { useState } from 'react';
import usePc from './usePc';
import { powerPc } from './store';
import { stateLabel, percent } from './api';
import './pc.css';

export default function PcWidget({ compact = false, title = 'Gaming PC' }) {
  const { session, status, config, error, busy, uncertain } = usePc();
  const [actionError, setActionError] = useState('');
  const available = session?.authenticated && status && !error;
  const open = event => {
    if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) { event.preventDefault(); window.dispatchEvent(new CustomEvent('2ez-navigate', { detail: 'pc' })); }
  };
  return <section className={`pc-widget live-svc-card${compact ? ' night-pc' : ''}`} data-sort-id="pc-command-centre" aria-label="Gaming PC widget">
    {compact && <div className="night-pc-icon" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="3" y="3" width="18" height="13" rx="2"/><path d="M8 21h8m-4-5v5"/></svg></div>}
    <div className="pc-widget-head"><strong>{title}</strong><span className={`pc-status ${available && status.reachable ? 'pc-online' : ''}`}><i />{error ? 'Unavailable' : !session ? 'Connecting' : !session.authenticated ? 'Sign in' : stateLabel(status?.state)}</span></div>
    <p className="pc-muted">{session?.demo ? 'Demo · ' : ''}{config?.name || 'PC Command Centre'}</p>
    {(!compact || (available && status.reachable)) && <div className="pc-widget-readings"><span><strong>{available ? percent(status.metrics?.cpu) : '—'}</strong> CPU</span><span><strong>{available ? percent(status.metrics?.gpu?.usage) : '—'}</strong> GPU</span></div>}
    <div className="pc-actions"><a className="pc-button" href="#pc" onClick={open}>Open PC <span aria-hidden="true">↗</span></a>{available && status.configured && !status.reachable && <button className="pc-button pc-primary" disabled={busy || !!status.pending || uncertain} onClick={async () => { setActionError(''); try { await powerPc('wake'); } catch (e) { setActionError(e.message); } }}>Wake PC</button>}</div>
    {(actionError || uncertain) && <p className="pc-error-text" role="alert">{actionError || 'Delivery unconfirmed. Open PC to review.'}</p>}
  </section>;
}
