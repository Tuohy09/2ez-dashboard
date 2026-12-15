export async function pcRequest(endpoint, { method = 'GET', data } = {}) {
  let response;
  try {
    response = await fetch(`/pc-api/${endpoint}`, {
      method, signal: AbortSignal.timeout(55000),
      headers: method === 'GET' ? {} : { 'Content-Type': 'application/json', 'X-2ez-pc': '1' },
      body: method === 'GET' ? undefined : JSON.stringify(data || {}),
    });
  } catch {
    throw Object.assign(new Error(endpoint.startsWith('actions/') ? 'Delivery is unconfirmed. Check the PC before trying another power action.' : 'PC Command Centre is unavailable. Try reconnecting.'), { deliveryUnconfirmed: endpoint.startsWith('actions/') });
  }
  let result;
  try { result = await response.json(); } catch {
    throw Object.assign(new Error('PC Command Centre returned an unexpected response.'), { deliveryUnconfirmed: endpoint.startsWith('actions/') });
  }
  if (!response.ok) throw Object.assign(new Error(result.error || 'PC request failed.'), { status: response.status, deliveryUnconfirmed: result.deliveryUnconfirmed });
  return result;
}
export const stateLabel = state => ({ online: 'Online', unreachable: 'Unreachable', unconfigured: 'Not configured', starting: 'Starting', 'shutting-down': 'Shutting down', restarting: 'Restarting', suspending: 'Suspending' }[state] || 'Checking');
export const bytes = value => {
  if (!Number.isFinite(value)) return '—';
  const unit = value >= 1073741824 ? 1073741824 : value >= 1048576 ? 1048576 : 1024;
  return `${(value / unit).toFixed(1)} ${unit === 1073741824 ? 'GiB' : unit === 1048576 ? 'MiB' : 'KiB'}`;
};
export const percent = value => Number.isFinite(value) ? `${Math.round(value)}%` : '—';
export const temperature = value => Number.isFinite(value) ? `${Math.round(value)}°C` : 'Temperature unavailable';
export const dateTime = value => value && Number.isFinite(+new Date(value)) ? new Date(value).toLocaleString() : 'Never';
export const uptime = value => Number.isFinite(value) ? `${Math.floor(value / 86400)}d ${Math.floor(value % 86400 / 3600)}h ${Math.floor(value % 3600 / 60)}m` : '—';
