import { useEffect, useState } from 'react';
import { arrRequest, episodeCode, serviceName } from '../arr/api';
import { bytes } from './api';
import Modal from './Modal';

const active = command => ['queued', 'started'].includes(command?.status);

export default function ManualImport({ service, torrent, onClose, onRefresh }) {
  const name = serviceName(service);
  const tv = service === 'sonarr';
  const endpoint = `queue/torrents/${encodeURIComponent(torrent.hash)}/import`;
  const [records, setRecords] = useState(null);
  const [selected, setSelected] = useState([]);
  const [command, setCommand] = useState(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [revision, setRevision] = useState(0);
  const watching = active(command);

  useEffect(() => {
    const controller = new AbortController();
    arrRequest(service, endpoint, { signal: controller.signal, timeoutMs: 90000 }).then(result => {
      if (controller.signal.aborted) return;
      setRecords(result.records);
      setCommand(result.command || null);
    }).catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [service, endpoint, revision]);

  useEffect(() => {
    if (!watching) return;
    const controller = new AbortController();
    let pending = false;
    const timer = setInterval(async () => {
      if (pending) return;
      pending = true;
      try {
        const { command: reported } = await arrRequest(service, `${endpoint}/status`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setError('');
        setCommand(reported || { status: 'unknown' });
        if (!active(reported)) { clearInterval(timer); onRefresh(); }
      } catch (error) {
        if (!controller.signal.aborted) setError(error.message);
      } finally { pending = false; }
    }, 2500);
    return () => { controller.abort(); clearInterval(timer); };
  }, [endpoint, onRefresh, service, watching]);

  function reload() {
    setError('');
    setRecords(null);
    setSelected([]);
    setCommand(null);
    setRevision(value => value + 1);
  }
  async function submit(event) {
    event.preventDefault();
    if (!selected.length || submitting || command) return;
    setError('');
    setSubmitting(true);
    try {
      const result = await arrRequest(service, endpoint, { method: 'POST', data: { fileIds: selected }, timeoutMs: 110000 });
      setCommand(result.command);
      onRefresh();
    } catch (error) {
      setError(error.message);
    } finally { setSubmitting(false); }
  }
  const retainFiles = 'Imports use hardlinks or copies.';
  let status = '';
  if (watching) status = command.status === 'queued' ? `${name} queued the import.` : `${name} is importing the selected files…`;
  else if (command?.status === 'completed') status = `${name} finished the import command. The queue will show any remaining import issues.`;
  else if (command?.status === 'unknown') status = `${name} stopped reporting this command. Check the queue before trying again.`;
  else if (command) status = `${name} reported the import command as ${command.status}. Check the queue for details.`;

  return <Modal title={`Manual import · ${name}`} onClose={onClose} busy={submitting}>
    <p className="qb-modal-description">{torrent.name}</p>
    {error && <p className="qb-error" role="alert">{error}</p>}
    <form onSubmit={submit}>
      {command ? <p role="status">{status}</p> : !records ? (
        !error && <p role="status">Reading import candidates from {name}…</p>
      ) : records.length === 0 ? <p>{name} found no files to import for this download.</p> : <>
        <p>{tv ? 'Choose the files to import.' : 'Choose one file to import.'} {retainFiles}</p>
        <fieldset className="qb-import-files" aria-label="Files to import" disabled={submitting}>
          {records.map(file => <div key={file.id}>
            <label className="qb-check">
              <input type={tv ? 'checkbox' : 'radio'} name="import-file" checked={selected.includes(file.id)}
                disabled={file.reasons.length > 0 || (tv && selected.length >= 200 && !selected.includes(file.id))}
                onChange={event => {
                  const checked = event.target.checked;
                  setSelected(previous => tv ? (checked ? [...previous, file.id] : previous.filter(id => id !== file.id)) : [file.id]);
                }} />
              <span><strong>{file.name}</strong><br />
                {[file.title, file.year, file.quality, Number.isFinite(file.size) ? bytes(file.size) : null].filter(Boolean).join(' · ')}
                {file.episodes.map(episode => <span className="qb-import-episode" key={`${episode.seasonNumber}/${episode.episodeNumber}`}>{episodeCode(episode)} · {episode.title}</span>)}
              </span>
            </label>
            {file.reasons.length > 0 && <ul className="qb-import-warning">{file.reasons.map((reason, index) => <li key={index}>{reason}</li>)}</ul>}
          </div>)}
        </fieldset>
      </>}
      <footer>
        <button type="button" className="qb-button" onClick={onClose} disabled={submitting}>{command ? 'Close' : 'Cancel'}</button>
        {!watching && (error || records?.length === 0) && <button type="button" className="qb-button" onClick={reload} disabled={submitting}>Reload files</button>}
        {!command && records?.length > 0 && <button className="qb-button qb-primary" disabled={submitting || !selected.length}>
          {submitting ? 'Submitting…' : selected.length ? `Import ${selected.length} ${selected.length === 1 ? 'file' : 'files'}` : 'Import selected files'}
        </button>}
      </footer>
    </form>
  </Modal>;
}
