import { useState } from 'react';
import Modal from '../qbittorrent/Modal';
import { mutatePc } from './store';

const fields = [['name', 'PC name', 'text'], ['host', 'SSH host', 'text'], ['port', 'SSH port', 'number'], ['username', 'SSH username', 'text'], ['mac', 'Wired MAC address', 'text'], ['broadcast', 'LAN broadcast address', 'text'], ['fingerprint', 'SSH host fingerprint', 'text']];
export default function PcSettings({ config, busy, blocked, demo }) {
  const [values, setValues] = useState(() => Object.fromEntries(fields.map(([key]) => [key, config[key] ?? ''])));
  const [identity, setIdentity] = useState(''), [password, setPassword] = useState(''), [error, setError] = useState(''), [disconnect, setDisconnect] = useState(false);
  const run = async (endpoint, data, message, method) => {
    setError('');
    try { const result = await mutatePc(endpoint, data, message, method); if (endpoint === 'upsnap/connect') setPassword(''); if (endpoint === 'upsnap/disconnect') setDisconnect(false); return result; }
    catch (e) { setError(e.message); return null; }
  };
  return <div className="pc-settings">
    {error && <div className="pc-notice pc-error" role="alert">{error}</div>}
    <form className="pc-panel" onSubmit={event => { event.preventDefault(); run('config', { ...values, port: Number(values.port) }, 'Connection settings saved.', 'PUT'); }}>
      <div className="pc-section-head"><div><h2>Connection</h2><p className="pc-muted">Connect to the wired gaming PC through SSH.</p></div><span className="pc-tag">{config.keyPresent ? 'SSH key available' : 'SSH key missing'}</span></div>
      <fieldset disabled={busy || blocked} className="pc-field-grid">{fields.map(([key, label, type]) => <label className={key === 'fingerprint' ? 'pc-wide' : ''} key={key}>{label}<input name={key} type={type} required maxLength={key === 'name' ? 60 : 253} min={type === 'number' ? 1 : undefined} max={type === 'number' ? 65535 : undefined} value={values[key]} onChange={event => setValues(previous => ({ ...previous, [key]: event.target.value }))} spellCheck={false} autoComplete="off" /></label>)}</fieldset>
      <p className="pc-muted pc-help">Verify the Ed25519 SHA256 host fingerprint directly on the PC before saving. Saving settings closes its active terminals.</p>
      <div className="pc-actions"><button className="pc-button pc-primary" disabled={busy || blocked}>Save connection</button><button type="button" className="pc-button" disabled={busy || blocked} onClick={async () => { const result = await run('test', {}, 'Connection check completed.'); if (result?.error) setError(result.error); else if (result && !result.reachable) setError('SSH is unreachable. Check the saved address and PC connection.'); }}>Test saved connection</button></div>
    </form>
    <form className="pc-panel" onSubmit={event => { event.preventDefault(); run('upsnap/connect', { identity, password }, 'UpSnap connected. Wake will use UpSnap.'); }}>
      <div className="pc-section-head"><div><h2>Wake connection</h2><p className="pc-muted">{config.upsnap?.enabled ? `UpSnap · ${config.upsnap.identity}` : 'Direct Wake-on-LAN'}</p></div><span className="pc-tag">{config.upsnap?.enabled ? 'UpSnap' : 'LAN broadcast'}</span></div>
      {config.upsnap?.device && <p className="pc-muted pc-help">Device: {config.upsnap.device.name || config.upsnap.device.id || 'Matched by MAC'}</p>}
      {demo ? <p className="pc-muted">UpSnap settings are available in the live service.</p> : <>
        <p className="pc-muted pc-help">Use a regular UpSnap account with permission to wake this PC. Connecting and testing do not wake the device.</p>
        <fieldset disabled={busy || blocked} className="pc-field-grid"><label>UpSnap username or email<input required autoComplete="username" value={identity} onChange={event => setIdentity(event.target.value)} /></label><label>UpSnap password<input type="password" required autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} /></label></fieldset>
        <div className="pc-actions"><button className="pc-button pc-primary" disabled={busy || blocked}>{config.upsnap?.enabled ? 'Update UpSnap account' : 'Connect UpSnap'}</button>{config.upsnap?.enabled && <><button type="button" className="pc-button" disabled={busy || blocked} onClick={() => run('upsnap/test', {}, 'UpSnap connection verified.')}>Test UpSnap</button><button type="button" className="pc-button" disabled={busy || blocked} onClick={() => setDisconnect(true)}>Use direct Wake-on-LAN</button></>}</div>
      </>}
    </form>
    {disconnect && <Modal title="Use direct Wake-on-LAN?" busy={busy} onClose={() => setDisconnect(false)}><p>Remove the saved UpSnap account from PC Command Centre. Future wake requests will send a LAN magic packet using your saved connection settings.</p>{error && <p className="pc-error-text" role="alert">{error}</p>}<footer><button className="pc-button" disabled={busy} onClick={() => setDisconnect(false)}>Cancel</button><button className="pc-button pc-primary" disabled={busy} onClick={() => run('upsnap/disconnect', {}, 'Direct Wake-on-LAN enabled.')}>Use direct Wake-on-LAN</button></footer></Modal>}
  </div>;
}
