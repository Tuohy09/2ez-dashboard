import { useEffect, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';

export default function PcTerminal({ demo, name, disabled }) {
  const host = useRef(null), connection = useRef(null), terminal = useRef(null), fitAddon = useRef(null);
  const [status, setStatus] = useState('Disconnected'), [connected, setConnected] = useState(false);
  useEffect(() => {
    const term = new Terminal({ fontFamily: '"DM Mono", monospace', fontSize: 13, scrollback: 3000, theme: { background: '#181a1d', foreground: '#e4e6e8', cursor: '#b798fa' } });
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updateCursor = () => { term.options.cursorBlink = !motion.matches; };
    updateCursor();
    motion.addEventListener('change', updateCursor);
    const fit = new FitAddon(); term.loadAddon(fit); term.open(host.current);
    terminal.current = term; fitAddon.current = fit;
    const resize = () => { try { fit.fit(); } catch { /* Wait for layout. */ } const ws = connection.current; if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'resize', cols: term.cols, rows: term.rows })); };
    const observer = new ResizeObserver(resize); observer.observe(host.current); resize();
    const input = term.onData(data => { const ws = connection.current; if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'input', data })); });
    return () => {
      motion.removeEventListener('change', updateCursor);
      const ws = connection.current; connection.current = null;
      if (ws) { ws.onclose = null; ws.onmessage = null; ws.onerror = null; ws.close(); }
      observer.disconnect(); input.dispose(); term.dispose(); terminal.current = null;
    };
  }, []);
  const connect = () => {
    if (disabled || connection.current) return;
    setStatus('Connecting…'); setConnected(true);
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/pc-api/terminal`);
    connection.current = ws; let failed = false;
    ws.onmessage = event => {
      try {
        const message = JSON.parse(event.data);
        if (message.type === 'ready') {
          setStatus(demo ? 'Demo terminal' : 'SSH connected'); fitAddon.current.fit();
          ws.send(JSON.stringify({ type: 'resize', cols: terminal.current.cols, rows: terminal.current.rows })); terminal.current.focus();
        }
        if (message.type === 'error') { failed = true; setStatus(message.data); }
        if (message.type === 'output') terminal.current.write(demo ? message.data : Uint8Array.from(atob(message.data), c => c.charCodeAt(0)));
      } catch { failed = true; setStatus('Unexpected terminal response. Reconnect to try again.'); ws.close(); }
    };
    ws.onerror = () => { failed = true; setStatus('Connection failed. Check PC settings and sign-in status.'); };
    ws.onclose = () => { if (connection.current !== ws) return; connection.current = null; setConnected(false); if (!failed) setStatus('Disconnected'); };
  };
  return <section className="pc-panel pc-terminal-panel" aria-label="Gaming PC terminal">
    <div className="pc-section-head"><div><h2>{name} · Terminal</h2><p className="pc-muted">{demo ? 'Simulated session. No commands are executed.' : 'SSH session on your gaming PC. Commands are not recorded.'}</p></div><button className="pc-button" disabled={!connected && disabled} onClick={connected ? () => connection.current?.close() : connect}>{connected ? 'Disconnect' : 'Connect terminal'}</button></div>
    <p className="pc-terminal-status" role="status">{status}</p>
    <div className="pc-terminal-host" ref={host} />
    <div className="pc-terminal-keys" aria-label="Terminal keys">{[['Escape', '\x1b'], ['Tab', '\t'], ['Ctrl C', '\x03'], ['↑', '\x1b[A'], ['↓', '\x1b[B']].map(([label, data]) => <button key={label} className="pc-button" disabled={!connected} onClick={() => { if (connection.current?.readyState === WebSocket.OPEN) { connection.current.send(JSON.stringify({ type: 'input', data })); terminal.current.focus(); } }}>{label}</button>)}</div>
  </section>;
}
