let inFlight

export function refreshDashboard(page, { fetcher = fetch, cacheStorage = globalThis.caches, location = window.location, history = window.history } = {}) {
  if (inFlight) return inFlight
  inFlight = (async () => {
    const response = await fetcher('/dashboard-api/refresh', {
      method: 'POST', headers: { 'X-2ez-refresh': '1' }, cache: 'no-store', signal: AbortSignal.timeout(15000),
    })
    if (!response.ok) throw new Error('Could not refresh cached data. Please try again.')
    const result = await response.json()
    if (result.ok !== true || !Array.isArray(result.assets) || result.assets.length > 256 || result.assets.some(asset => typeof asset !== 'string' || !/^\/(?:assets\/|fonts\/)?[\w.%-]+$/.test(asset))) {
      throw new Error('Could not load the latest assets. Please try again.')
    }
    if (cacheStorage) {
      const keys = await cacheStorage.keys()
      await Promise.all(keys.filter(key => key.startsWith('2ez-dashboard-')).map(key => cacheStorage.delete(key)))
    }
    // Explicit reload fetches also work when Clear-Site-Data is unsupported.
    // Warm every current chunk, font and image, including lazy service pages.
    const queue = [...new Set(result.assets)]
    await Promise.all(Array.from({ length: Math.min(4, queue.length) }, async () => {
      while (queue.length) {
        const asset = await fetcher(queue.shift(), { cache: 'reload', signal: AbortSignal.timeout(15000) })
        if (!asset.ok) throw new Error('Could not load the latest assets. Please try again.')
        await asset.arrayBuffer()
      }
    }))
    const document = await fetcher(location.pathname + location.search, { cache: 'reload', signal: AbortSignal.timeout(15000) })
    if (!document.ok) throw new Error('Could not reload the dashboard. Please try again.')
    await document.text()
    if (page) history.replaceState(null, '', `${location.pathname}${location.search}#${encodeURIComponent(page)}`)
    location.reload()
  })().finally(() => { inFlight = undefined })
  return inFlight
}
