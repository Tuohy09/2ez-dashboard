import { pcRequest } from './api';

const initial = { session: null, status: null, config: null, error: '', busy: false, loading: false, message: '', uncertain: false, revision: 0 };
let state = initial, inFlight, timer;
const listeners = new Set();
const update = values => { state = { ...state, ...values }; listeners.forEach(listener => listener()); };
export const getPcState = () => state;

export function refreshPc(force = false, reloadConfig = false) {
  if (inFlight) return inFlight;
  if (state.busy && !force) return Promise.resolve();
  update({ loading: true });
  inFlight = (async () => {
    try {
      const session = await pcRequest('session');
      if (!session.authenticated) { update({ session, status: null, config: null, error: '' }); return; }
      const [status, config] = await Promise.all([pcRequest('status'), state.config && !reloadConfig ? Promise.resolve(state.config) : pcRequest('config')]);
      update({ session, status, config, error: '', ...(state.status?.pending && !status.pending ? { message: 'Power check finished. See Activity for the result.' } : {}) });
    } catch (error) {
      update({ error: error.message, ...(error.status === 401 ? { session: { authenticated: false }, status: null, config: null } : {}) });
    } finally { inFlight = null; update({ loading: false }); }
  })();
  return inFlight;
}
const offline = () => update({ error: 'Your browser is offline. Reconnect to control the PC.' });
const visibleRefresh = () => { if (document.visibilityState !== 'hidden') refreshPc(); };
export function subscribePc(listener) {
  listeners.add(listener);
  if (listeners.size === 1) {
    visibleRefresh();
    timer = setInterval(visibleRefresh, 10000);
    document.addEventListener('visibilitychange', visibleRefresh);
    window.addEventListener('online', visibleRefresh);
    window.addEventListener('offline', offline);
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) { clearInterval(timer); document.removeEventListener('visibilitychange', visibleRefresh); window.removeEventListener('online', visibleRefresh); window.removeEventListener('offline', offline); }
  };
}
export async function mutatePc(endpoint, data, message, method = 'POST') {
  if (state.busy) throw new Error('Another PC request is running.');
  update({ busy: true, message: '' });
  try {
    await inFlight;
    if (endpoint.startsWith('actions/')) {
      const action = endpoint.split('/')[1];
      if (state.error || state.uncertain || !state.status?.configured || state.status.pending || (action === 'wake' ? state.status.reachable : !state.status.reachable)) throw new Error('The PC state changed. Refresh its status before trying again.');
    }
    const result = await pcRequest(endpoint, { method, data });
    if (endpoint === 'logout') update({ ...initial, session: { authenticated: false } });
    else {
      update({ message: result.message || message || '', revision: state.revision + 1 });
      await refreshPc(true, ['login', 'config', 'upsnap/connect', 'upsnap/test', 'upsnap/disconnect'].includes(endpoint));
    }
    return result;
  } catch (error) {
    if (error.deliveryUnconfirmed) update({ uncertain: true });
    if (error.status === 401 || endpoint === 'logout') update({ session: { authenticated: false }, status: null, config: null });
    if (endpoint.startsWith('actions/')) await refreshPc(true);
    throw error;
  } finally { update({ busy: false }); }
}
export const acknowledgePc = () => update({ uncertain: false });
export function powerPc(action) {
  if (!state.status?.configured || state.error || state.uncertain || state.status?.pending || state.busy) return Promise.reject(new Error('Wait for the PC connection and current action to settle.'));
  return mutatePc(`actions/${action}`, { confirm: action }, action === 'wake' ? 'Wake requested. Waiting for SSH.' : 'Command sent. Waiting for a connection change.');
}
