import { lazy, Suspense, useState } from 'react';
import Modal from '../qbittorrent/Modal';
import usePc from './usePc';
import { acknowledgePc, mutatePc, powerPc, refreshPc } from './store';
import { bytes, dateTime, percent, stateLabel, temperature, uptime } from './api';
import PcSettings from './PcSettings';
import PcActivity from './PcActivity';
import '../qbittorrent/qbittorrent.css';
import './pc.css';
const PcTerminal = lazy(() => import('./PcTerminal'));
const actions = { wake: 'Wake PC', suspend: 'Suspend', restart: 'Restart', shutdown: 'Shut down' };
const descriptions = { suspend: 'Put the gaming PC to sleep. Active games and remote sessions will be interrupted.', restart: 'Restart the gaming PC. Save your work and close active games first.', shutdown: 'Shut down the gaming PC. Save your work and close active games first.' };

function Metric({ label, value, detail, level }) {
  return <div className="pc-metric"><span className="pc-eyebrow">{label}</span><strong>{value}</strong><div className="pc-meter" aria-hidden="true"><i style={{ width: `${Number.isFinite(level) ? Math.max(0, Math.min(100, level)) : 0}%` }} /></div><p>{detail}</p></div>;
}
function Login({ busy }) {
  const [password, setPassword] = useState(''), [error, setError] = useState('');
  return <form className="pc-panel pc-login" onSubmit={async event => { event.preventDefault(); setError(''); try { await mutatePc('login', { password }); setPassword(''); } catch (e) { setError(e.message); } }}>
    <span className="pc-eyebrow">PC COMMAND CENTRE</span><h2>Connect to your gaming PC</h2><p className="pc-muted">Sign in once on this device to see live readings and control your rig. You’ll stay signed in until you sign out.</p>
    <label>Command centre password<input type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} disabled={busy} /></label>
    {error && <p className="pc-error-text" role="alert">{error}</p>}<button className="pc-button pc-primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
  </form>;
}
export default function PcPage() {
  const { session, status, config, error, busy, loading, message, uncertain, revision } = usePc();
  const [tab, setTab] = useState('Overview'), [confirm, setConfirm] = useState(null), [actionError, setActionError] = useState('');
  const name = config?.name || 'Gaming PC', metrics = status?.metrics || {};
  const blocked = busy || !!error || !status?.configured || !!status?.pending || uncertain;
  const perform = async action => { setActionError(''); try { await powerPc(action); setConfirm(null); } catch (e) { setActionError(e.message); setConfirm(null); } };
  const connection = error ? 'Status unavailable' : stateLabel(status?.state);
  return <main className="pc-page">
    <div className="pc-intro"><div><p className="pc-eyebrow">YOUR GAMING RIG</p><h1>{name}</h1><p className="pc-muted">Power, performance, and a direct connection to your PC.</p></div><a className="pc-button" href="https://2ez.dinosaur-banana.ts.net:8443" target="_blank" rel="noreferrer">Standalone app <span aria-hidden="true">↗</span></a></div>
    {session?.demo && <div className="pc-notice">Demo mode · Sample readings and simulated controls. No hardware is contacted.</div>}
    {error && <div className="pc-notice pc-error" role="alert"><span>{error}{status ? ' Last readings may be stale.' : ''}</span><button className="pc-button" disabled={loading || busy} onClick={() => refreshPc()}>Retry connection</button></div>}
    {!session && !error && <div className="pc-panel pc-loading" role="status">Connecting to PC Command Centre…</div>}
    {session && !session.authenticated && <Login busy={busy} />}
    {session?.authenticated && status && config && <>
      <div className="pc-connection"><span className={`pc-status ${status.reachable && !error ? 'pc-online' : ''}`}><i />{connection}</span><span>{config.host || 'Add a connection in Settings'}</span><span>Checked {dateTime(status.checkedAt)}</span><button className="pc-text-button" disabled={loading || busy} onClick={() => refreshPc()}>{loading ? 'Refreshing…' : 'Refresh status'}</button></div>
      <nav className="pc-tabs" aria-label="Gaming PC sections">{['Overview', 'Terminal', 'Activity', 'Settings'].map(item => <button key={item} aria-current={tab === item ? 'page' : undefined} onClick={() => setTab(item)}>{item}</button>)}</nav>
      {message && <p className="pc-notice" role="status">{message}</p>}
      {actionError && <p className="pc-notice pc-error" role="alert">{actionError}</p>}
      {uncertain && <div className="pc-notice pc-error"><span>Power delivery is unconfirmed. Check the PC before enabling power controls again.</span><button className="pc-button" disabled={busy || !!status.pending || !!error} onClick={() => { acknowledgePc(); setActionError(''); }}>I’ve checked the PC</button></div>}
      {status.pending && <p className="pc-notice" role="status">{stateLabel(status.state)} · Waiting for the expected SSH connection change. This can take {status.pending === 'wake' ? 'three' : 'two'} minutes.</p>}
      {status.error && <p className="pc-notice pc-error" role="alert">{status.error}</p>}
      {tab === 'Overview' && <>
        <section className="pc-panel pc-power" aria-label="Gaming PC power controls"><div className="pc-power-main"><div className="pc-device" aria-hidden="true"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2"><rect x="7" y="9" width="50" height="34" rx="4"/><path d="M23 54h18M32 43v11M17 29h8l5-10 7 16 5-9h6"/></svg></div><div><h2>{status.reachable ? 'Your PC is within reach' : status.configured ? 'Ready when you are' : 'Set up your connection'}</h2><p className="pc-muted">{status.reachable ? 'SSH is available. Manage power or open a terminal.' : status.configured ? 'The PC may be off, asleep, or disconnected. Wake waits for SSH.' : 'Add the PC’s network and SSH details in Settings.'}</p></div></div><div className="pc-actions">{Object.entries(actions).map(([action, label]) => <button key={action} className={`pc-button ${action === 'wake' ? 'pc-primary' : action === 'shutdown' ? 'pc-danger' : ''}`} disabled={blocked || (action === 'wake' ? status.reachable : !status.reachable)} onClick={() => action === 'wake' ? perform(action) : setConfirm(action)}>{label}</button>)}</div><div className="pc-power-footer"><span>Uptime <strong>{uptime(metrics.uptime)}</strong></span><span>Last seen <strong>{dateTime(status.lastSeen)}</strong></span></div></section>
        <div className="pc-section-head pc-metrics-heading"><h2>System at a glance</h2><span className="pc-eyebrow">{error ? 'LAST KNOWN READINGS' : 'UPDATES EVERY 10 SECONDS'}</span></div>
        <section className="pc-metrics" aria-label="Gaming PC metrics">
          <Metric label="CPU load" value={percent(metrics.cpu)} level={metrics.cpu} detail={temperature(metrics.cpuTemperature)} />
          <Metric label="GPU load" value={percent(metrics.gpu?.usage)} level={metrics.gpu?.usage} detail={metrics.gpu ? `${metrics.gpu.name} · ${temperature(metrics.gpu.temperature)}` : 'No supported GPU reading'} />
          <Metric label="Memory" value={bytes(metrics.memoryUsed)} level={metrics.memoryUsed / metrics.memoryTotal * 100} detail={metrics.memoryTotal ? `of ${bytes(metrics.memoryTotal)} total` : 'Memory unavailable'} />
          <Metric label="Home storage" value={bytes(metrics.diskUsed)} level={metrics.diskUsed / metrics.diskTotal * 100} detail={metrics.diskTotal ? `of ${bytes(metrics.diskTotal)} total` : 'Filesystem unavailable'} />
        </section>
        <section className="pc-network pc-panel" aria-label="Gaming PC network"><div><h2>Network traffic</h2><p className="pc-muted">Across the PC’s active network interfaces.</p></div><dl><div><dt>Download</dt><dd>{bytes(metrics.download)}{Number.isFinite(metrics.download) ? '/s' : ''}</dd></div><div><dt>Upload</dt><dd>{bytes(metrics.upload)}{Number.isFinite(metrics.upload) ? '/s' : ''}</dd></div></dl></section>
      </>}
      {tab === 'Terminal' && <Suspense fallback={<div className="pc-panel" role="status">Loading terminal…</div>}><PcTerminal demo={session.demo} name={name} disabled={blocked || !status.reachable} /></Suspense>}
      {tab === 'Activity' && <PcActivity revision={revision} />}
      {tab === 'Settings' && <PcSettings config={config} busy={busy} blocked={!!status.pending || !!error || uncertain} demo={session.demo} />}
      <footer className="pc-footer"><span>Gaming PC · {config.username ? `${config.username}@${config.host}` : 'Connection not configured'}</span>{!session.demo && <button className="pc-text-button" disabled={busy} onClick={async () => { setActionError(''); try { await mutatePc('logout'); } catch (e) { setActionError(e.message); } }}>Sign out of PC</button>}</footer>
    </>}
    {confirm && <Modal title={`${actions[confirm]} ${name}?`} busy={busy} onClose={() => setConfirm(null)}><p>{descriptions[confirm]}</p><footer><button className="pc-button" disabled={busy} onClick={() => setConfirm(null)}>Cancel</button><button className="pc-button pc-danger" disabled={blocked} onClick={() => perform(confirm)}>{busy ? 'Sending…' : actions[confirm]}</button></footer></Modal>}
  </main>;
}
