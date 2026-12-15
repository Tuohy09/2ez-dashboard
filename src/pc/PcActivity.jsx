import { useCallback, useEffect, useState } from 'react';
import { dateTime, pcRequest } from './api';

export default function PcActivity({ revision }) {
  const [items, setItems] = useState(null), [error, setError] = useState(''), [refresh, setRefresh] = useState(0);
  const retry = useCallback(() => setRefresh(value => value + 1), []);
  useEffect(() => {
    let active = true;
    pcRequest('activity').then(value => { if (active) { setItems(value); setError(''); } }).catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [revision, refresh]);
  return <section className="pc-panel pc-activity"><div className="pc-section-head"><div><h2>Activity</h2><p className="pc-muted">Latest controller events. Terminal commands are not recorded.</p></div><button className="pc-button" onClick={retry}>Refresh activity</button></div>
    {error && <div className="pc-notice pc-error" role="alert">{error}</div>}
    {!items && !error && <p className="pc-muted" role="status">Loading activity…</p>}
    {items?.length === 0 && <p className="pc-muted">No activity yet. Power requests and connection changes will appear here.</p>}
    <ol>{items?.map(item => <li key={item.id}><time dateTime={item.at}>{dateTime(item.at)}</time><div><div className="pc-event-head"><strong>{item.action}</strong><span className={`pc-tag ${['failed', 'unconfirmed'].includes(item.result) ? 'pc-error-text' : ''}`}>{item.result}</span></div><p>{item.detail}</p></div></li>)}</ol>
  </section>;
}
