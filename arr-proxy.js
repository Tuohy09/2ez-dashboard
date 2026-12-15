import express from 'express'
import { createHash, randomUUID } from 'node:crypto'

const positive = value => Number.isSafeInteger(value) && value > 0
const torrentHash = value => typeof value === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(value) ? value.toLowerCase() : null
const importing = status => status === 'queued' || status === 'started'
const manualImportReady = item => item?.status === 'completed' && !['importing', 'imported'].includes(item.trackedDownloadState)
const ids = value => Array.isArray(value) && value.length > 0 && value.length <= 25 && value.every(positive) && new Set(value).size === value.length
const fields = (value, keys) => Object.fromEntries(keys.filter(key => value?.[key] !== undefined).map(key => [key, value[key]]))
const titleFields = ['id', 'title', 'sortTitle', 'year', 'overview', 'status', 'monitored', 'path', 'qualityProfileId', 'genres', 'runtime', 'network', 'studio', 'added', 'nextAiring', 'tvdbId', 'tmdbId', 'hasFile', 'isAvailable', 'sizeOnDisk', 'digitalRelease', 'physicalRelease', 'inCinemas', 'seriesType']
export const cleanTitle = value => ({
  ...fields(value, titleFields),
  statistics: fields(value?.statistics, ['seasonCount', 'episodeCount', 'episodeFileCount', 'totalEpisodeCount', 'sizeOnDisk']),
  seasons: (value?.seasons || []).map(season => ({ ...fields(season, ['seasonNumber', 'monitored']), statistics: fields(season.statistics, ['episodeCount', 'episodeFileCount', 'totalEpisodeCount']) })),
  quality: value?.movieFile?.quality?.quality?.name,
})
const cleanEpisode = value => ({ ...fields(value, ['id', 'seriesId', 'title', 'seasonNumber', 'episodeNumber', 'airDateUtc', 'hasFile', 'monitored', 'overview']), ...(value?.series ? { series: cleanTitle(value.series) } : {}) })
const cleanQueue = value => ({
  ...fields(value, ['id', 'title', 'seriesId', 'movieId', 'size', 'sizeleft', 'status', 'trackedDownloadStatus', 'trackedDownloadState', 'timeleft', 'estimatedCompletionTime', 'downloadClient', 'protocol']),
  quality: value.quality?.quality?.name,
  statusMessages: (value.statusMessages || []).map(message => fields(message, ['title', 'messages'])),
  ...(value.series ? { series: cleanTitle(value.series) } : {}),
  ...(value.movie ? { movie: cleanTitle(value.movie) } : {}),
  ...(value.episode ? { episode: cleanEpisode(value.episode) } : {}),
})
const fail = (status, message) => Object.assign(new Error(message), { status })

export function createArrProxy({ service, base = process.env[`${service.toUpperCase()}_BASE`], apiKey = process.env[`${service.toUpperCase()}_API_KEY`], fetcher = fetch } = {}) {
  if (!['sonarr', 'radarr'].includes(service)) throw new Error('Unknown media service')
  const name = service === 'sonarr' ? 'Sonarr' : 'Radarr'
  const tv = service === 'sonarr'
  const entity = tv ? 'series' : 'movie'
  const titleId = tv ? 'seriesId' : 'movieId'
  const externalKey = tv ? 'tvdbId' : 'tmdbId'
  const router = express.Router()
  const cache = new Map()
  const releases = new Map()
  const changingTorrents = new Set()
  const importCommands = new Map()
  const releaseTTL = 10 * 60000
  let revision = 0
  router.clearCache = () => { revision++; cache.clear() }
  async function upstream(endpoint, method = 'GET', body, timeoutMs = 20000) {
    if (!base || !apiKey) throw fail(503, `${name} is not connected. Configure its server URL and API key, then restart the dashboard.`)
    let response
    try {
      response = await fetcher(`${base.replace(/\/+$/, '')}/api/v3/${endpoint}`, {
        method, headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-Api-Key': apiKey },
        body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(timeoutMs), redirect: 'error',
      })
    } catch { throw fail(502, `Cannot reach ${name}. Check the service connection and retry.`) }
    if ([401, 403].includes(response.status)) throw fail(403, `${name} denied access. Check its API key in the dashboard server configuration.`)
    if (!response.ok) throw fail(response.status < 500 ? response.status : 502, `${name} could not complete this request (${response.status}). Review its settings or logs before retrying.`)
    if (method === 'DELETE') { await response.text(); return }
    try { return response.status === 204 ? {} : await response.json() } catch { throw fail(502, `${name} returned an unexpected response. Check the service URL and retry.`) }
  }
  async function cached(key, loader, ttl = 30000) {
    const entry = cache.get(key)
    if (entry && Date.now() - entry.time < ttl) return entry.value
    const version = revision
    const value = await loader()
    if (version === revision) {
      cache.delete(key)
      if (cache.size >= 2048) cache.delete(cache.keys().next().value)
      cache.set(key, { value, time: Date.now() })
    }
    return value
  }
  const library = () => cached('library', async () => {
    const result = await upstream(entity)
    if (!Array.isArray(result)) throw fail(502, `${name} returned an invalid library. Retry the connection.`)
    return result.map(cleanTitle)
  })
  const options = () => cached('options', async () => {
    const [profiles, folders] = await Promise.all([upstream('qualityprofile'), upstream('rootfolder')])
    if (!Array.isArray(profiles) || !Array.isArray(folders)) throw fail(502, `${name} returned invalid library settings. Open its settings and retry.`)
    return { profiles: profiles.map(profile => fields(profile, ['id', 'name'])), folders: folders.map(folder => fields(folder, ['id', 'path', 'accessible', 'freeSpace'])) }
  }, 60000)
  async function queuedTorrents(target) {
    const matches = new Map()
    const scores = new Map()
    const imports = new Map()
    const includeUnknown = tv ? 'includeUnknownSeriesItems' : 'includeUnknownMovieItems'
    const pageSize = 250
    for (let page = 1; page <= 40; page++) {
      const result = await upstream(`queue?page=${page}&pageSize=${pageSize}&${includeUnknown}=true`)
      if (!Array.isArray(result?.records) || !Number.isSafeInteger(result.totalRecords) || result.totalRecords < 0) {
        throw fail(502, `${name} returned an invalid download queue.`)
      }
      for (const item of result.records) {
        // A Sonarr season pack can have several queue rows for one download.
        const hash = torrentHash(item?.downloadId)
        if (hash && positive(item.id) && typeof item.protocol === 'string' && item.protocol.toLowerCase() === 'torrent') {
          matches.set(hash, item)
          if (positive(item[titleId]) && Number.isFinite(item.customFormatScore)) scores.set(hash, item.customFormatScore)
          if (!target && (item.status === 'completed' || String(item.trackedDownloadState).startsWith('import'))) {
            if (!imports.has(hash)) {
              imports.set(hash, { ...fields(item, ['status', 'trackedDownloadState', 'trackedDownloadStatus']), canImport: manualImportReady(item), messages: new Set() })
            }
            const { messages } = imports.get(hash)
            if (typeof item.errorMessage === 'string' && item.errorMessage.trim()) messages.add(item.errorMessage.trim())
            for (const group of Array.isArray(item.statusMessages) ? item.statusMessages : []) {
              const reasons = Array.isArray(group?.messages) ? group.messages.filter(message => typeof message === 'string' && message.trim()) : []
              for (const text of reasons.length ? reasons : [group?.title]) {
                if (typeof text === 'string' && text.trim()) messages.add(text.trim())
              }
            }
          }
        }
      }
      if (matches.has(target) || page * (positive(result.pageSize) ? result.pageSize : pageSize) >= result.totalRecords) return { matches, scores, imports }
    }
    throw fail(502, `${name} has too many queue entries to sync.`)
  }
  async function importCandidates(hash) {
    const { matches } = await queuedTorrents(hash)
    const match = matches.get(hash)
    if (!manualImportReady(match)) throw fail(409, `This torrent is no longer waiting for import in ${name}.`)

    const candidates = await upstream(`manualimport?${new URLSearchParams({ downloadId: match.downloadId, filterExistingFiles: false })}`, 'GET', undefined, 60000)
    if (!Array.isArray(candidates)) throw fail(502, `${name} returned invalid import files.`)
    const files = new Map()
    for (const item of candidates) {
      if (torrentHash(item?.downloadId) !== hash || typeof item.path !== 'string' || !item.path) continue
      const title = item[entity]
      const episodes = tv && Array.isArray(item.episodes) ? item.episodes.filter(episode => positive(episode?.id)) : []
      const reasons = Array.isArray(item.rejections) ? item.rejections.map(rejection => {
        const reason = typeof rejection === 'string' ? rejection : rejection?.reason
        return typeof reason === 'string' && reason.trim() ? reason : 'Rejected by the service'
      }) : []
      if (!positive(title?.id) || (positive(match[titleId]) && title.id !== match[titleId])) reasons.push(`No matching ${entity} for this download.`)
      else if (tv && !episodes.length) reasons.push('No episode match.')
      if (!item.quality?.quality || !Array.isArray(item.languages)) reasons.push('Missing quality or language information.')
      if (/\.(exe|scr|msi|bat|cmd|com|ps1|sh|lnk)$/i.test(item.path)) reasons.push('This file is not a video.')

      const payload = {
        ...fields(item, ['path', 'folderName', 'releaseGroup', 'quality', 'languages', 'indexerFlags', ...(tv ? ['releaseType'] : [])]),
        [titleId]: title?.id,
        downloadId: match.downloadId,
        ...(tv ? { episodeIds: episodes.map(episode => episode.id) } : {}),
      }
      // Bind the selection to the scanned path, match and metadata. The browser sends no paths.
      const id = createHash('sha256').update(JSON.stringify([payload, item.size])).digest('base64url')
      files.set(id, { payload, row: {
        id, name: item.path.split(/[\\/]/).at(-1), size: item.size,
        title: title?.title, year: tv ? undefined : title?.year,
        episodes: episodes.map(episode => fields(episode, ['seasonNumber', 'episodeNumber', 'title'])),
        quality: item.quality?.quality?.name, reasons,
      } })
    }
    return files
  }
  async function importCommand(hash) {
    const entry = importCommands.get(hash)
    if (!entry) return null
    if (Date.now() - entry.time >= 3600000) {
      importCommands.delete(hash)
      return null
    }
    if (!importing(entry.status)) return fields(entry, ['id', 'status'])
    try {
      const result = await upstream(`command/${entry.id}`)
      if (result?.id !== entry.id || typeof result.status !== 'string') throw fail(502, `${name} returned an invalid import command.`)
      if (!importing(result.status)) router.clearCache()
      entry.status = result.status
      return fields(entry, ['id', 'status'])
    } catch (error) {
      if (error.status !== 404) throw error
      importCommands.delete(hash)
      return null
    }
  }
  const pageNumber = req => {
    const value = Number(req.query.page ?? 1)
    if (!positive(value) || value > 100000) throw fail(400, 'Choose a valid page.')
    return value
  }
  const queryOnly = (req, allowed) => {
    if (Object.keys(req.query).some(key => !allowed.includes(key)) || Object.values(req.query).some(value => typeof value !== 'string')) throw fail(400, 'Invalid request filters.')
  }
  const strictBody = (req, allowed) => {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body) || Object.keys(req.body).some(key => !allowed.includes(key))) throw fail(400, 'Invalid media request.')
    queryOnly(req, [])
    return req.body
  }
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (req.method !== 'GET') {
      let sameOrigin = true
      try { if (req.get('Origin')) sameOrigin = new URL(req.get('Origin')).host === req.get('Host') } catch { sameOrigin = false }
      if (!sameOrigin || req.get('Sec-Fetch-Site') === 'cross-site' || req.get('X-2ez-arr') !== '1') return res.status(403).json({ error: 'Use the dashboard to make media changes.' })
    }
    next()
  })
  router.use(express.json({ limit: '16kb' }))
  router.get('/summary', async (req, res) => {
    queryOnly(req, [])
    const summary = await cached('summary', async () => {
      const [items, status, health, queue, missing] = await Promise.all([
        library(), upstream('system/status'), upstream('health'), upstream('queue?page=1&pageSize=1'), upstream('wanted/missing?page=1&pageSize=1&monitored=true'),
      ])
      return { total: items.length, monitored: items.filter(item => item.monitored).length,
        collected: tv ? items.reduce((sum, item) => sum + (item.statistics.episodeFileCount || 0), 0) : items.filter(item => item.hasFile).length,
        missing: missing.totalRecords, queue: queue.totalRecords, version: status.version,
        health: health.map(item => fields(item, ['type', 'message'])), updated: new Date().toISOString(),
      }
    }, 15000)
    res.json(summary)
  })
  router.get('/library', async (req, res) => {
    queryOnly(req, ['page', 'query', 'filter', 'sort'])
    const page = pageNumber(req)
    const query = (req.query.query || '').trim().toLowerCase()
    const filter = req.query.filter || 'all', sort = req.query.sort || 'title'
    if (query.length > 200 || !['all', 'monitored', 'unmonitored', 'missing'].includes(filter) || !['title', 'added', 'year'].includes(sort)) throw fail(400, 'Invalid library filters.')
    const result = (await library()).filter(item => item.title.toLowerCase().includes(query) && (filter === 'all' || filter === 'monitored' && item.monitored || filter === 'unmonitored' && !item.monitored || filter === 'missing' && item.monitored && (tv ? (item.statistics.episodeCount || 0) > (item.statistics.episodeFileCount || 0) : !item.hasFile && item.isAvailable)))
    result.sort((a, b) => sort === 'added' ? (b.added || '').localeCompare(a.added || '') : sort === 'year' ? b.year - a.year || a.title.localeCompare(b.title) : (a.sortTitle || a.title).localeCompare(b.sortTitle || b.title))
    res.json({ records: result.slice((page - 1) * 24, page * 24), totalRecords: result.length, page, pageSize: 24 })
  })
  router.get('/queue', async (req, res) => {
    queryOnly(req, ['page'])
    const result = await upstream(`queue?page=${pageNumber(req)}&pageSize=24&${tv ? 'includeSeries=true&includeEpisode=true&includeUnknownSeriesItems=true' : 'includeMovie=true&includeUnknownMovieItems=true'}`)
    res.json({ ...fields(result, ['totalRecords', 'page', 'pageSize']), records: result.records.map(cleanQueue) })
  })
  router.get('/queue/torrents', async (req, res) => {
    queryOnly(req, [])
    const result = await cached('queued-torrents', async () => {
      const { matches, scores, imports } = await queuedTorrents()
      return {
        hashes: [...matches.keys()],
        scores: Object.fromEntries(scores),
        imports: Object.fromEntries([...imports].map(([hash, item]) => [hash, { ...item, messages: [...item.messages] }])),
      }
    }, 10000)
    res.json(result)
  })
  router.get('/history/torrent-scores', async (req, res) => {
    queryOnly(req, ['hashes'])
    const hashes = [...new Set((req.query.hashes || '').split(',').map(torrentHash))]
    if (hashes.length > 51 || hashes.includes(null)) throw fail(400, 'Choose valid torrent hashes.')
    const scores = {}
    // Imported torrents can keep seeding after they leave the Arr queue.
    for (let offset = 0; offset < hashes.length; offset += 8) {
      if (res.destroyed) return
      const batch = hashes.slice(offset, offset + 8)
      const results = await Promise.allSettled(batch.map(hash => cached(`torrent-score:${hash}`, async () => {
        const history = await upstream(`history?page=1&pageSize=1&eventType=1&downloadId=${hash.toUpperCase()}`, 'GET', undefined, 5000)
        if (!Array.isArray(history?.records)) throw fail(502, `${name} returned invalid download history.`)
        const match = history.records.find(item => torrentHash(item?.downloadId) === hash && item.eventType === 'grabbed')
        return Number.isFinite(match?.customFormatScore) ? match.customFormatScore : null
      }, 300000)))
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') scores[batch[index]] = result.value
      })
    }
    res.json({ scores })
  })
  router.get('/queue/torrents/:hash/import', async (req, res) => {
    queryOnly(req, [])
    const hash = torrentHash(req.params.hash)
    if (!hash) throw fail(400, 'Choose a valid torrent.')
    const command = await importCommand(hash)
    if (importing(command?.status)) return res.json({ records: [], command })
    const files = await importCandidates(hash)
    res.json({ records: [...files.values()].map(file => file.row) })
  })
  router.get('/queue/torrents/:hash/import/status', async (req, res) => {
    queryOnly(req, [])
    const hash = torrentHash(req.params.hash)
    if (!hash) throw fail(400, 'Choose a valid torrent.')
    res.json({ command: await importCommand(hash) })
  })
  router.post('/queue/torrents/:hash/import', async (req, res) => {
    const hash = torrentHash(req.params.hash)
    const { fileIds } = strictBody(req, ['fileIds'])
    if (!hash || !Array.isArray(fileIds) || !fileIds.length || fileIds.length > (tv ? 200 : 1) ||
      !fileIds.every(id => typeof id === 'string' && /^[\w-]{43}$/.test(id)) || new Set(fileIds).size !== fileIds.length) {
      throw fail(400, 'Choose valid files to import.')
    }
    if (changingTorrents.has(hash)) throw fail(409, 'An action is already in progress for this torrent.')
    changingTorrents.add(hash)
    try {
      const previous = await importCommand(hash)
      if (importing(previous?.status)) return res.json({ command: previous })
      const files = await importCandidates(hash)
      const selected = fileIds.map(id => files.get(id))
      if (selected.some(file => !file || file.row.reasons.length)) throw fail(409, 'The selected files changed or are no longer eligible. Reload the list and check the import reasons.')
      const payload = selected.map(file => file.payload)
      if (tv) {
        const episodes = payload.flatMap(file => file.episodeIds)
        if (new Set(episodes).size !== episodes.length) throw fail(400, 'Choose only one file for each episode.')
      }
      const result = await upstream('command', 'POST', { name: 'ManualImport', importMode: 'copy', files: payload })
      if (!positive(result?.id) || typeof result.status !== 'string') throw fail(502, `${name} did not return an import command. Check its queue before submitting again.`)
      const command = fields(result, ['id', 'status'])
      importCommands.delete(hash)
      if (importCommands.size >= 512) importCommands.delete(importCommands.keys().next().value)
      importCommands.set(hash, { ...command, time: Date.now() })
      router.clearCache()
      res.status(202).json({ command })
    } finally {
      changingTorrents.delete(hash)
    }
  })
  router.delete('/queue/torrents/:hash', async (req, res) => {
    const hash = torrentHash(req.params.hash)
    const { action } = strictBody(req, ['action'])
    if (!hash || !['remove', 'block-and-search'].includes(action)) throw fail(400, 'Choose a torrent and a valid queue action.')
    if (changingTorrents.has(hash)) throw fail(409, 'An action is already in progress for this torrent.')
    changingTorrents.add(hash)
    try {
      if (importing((await importCommand(hash))?.status)) throw fail(409, 'Wait for the import to finish before removing this torrent.')
      const { matches } = await queuedTorrents(hash)
      const match = matches.get(hash)
      if (!match) throw fail(409, `This torrent is no longer in the ${name} queue.`)
      const retry = action === 'block-and-search'
      if (retry) {
        // Servarr needs a grab in history to blocklist a tracked release.
        const history = await upstream(`history?page=1&pageSize=1&eventType=1&downloadId=${match.downloadId}`)
        if (!Array.isArray(history?.records)) throw fail(502, `${name} returned invalid download history.`)
        if (!history.records.some(item => torrentHash(item?.downloadId) === hash && item.eventType === 'grabbed')) {
          throw fail(409, `${name} has no grab history for this torrent. Choose a removal option to delete it.`)
        }
      }
      const flags = new URLSearchParams({ removeFromClient: true, blocklist: retry, skipRedownload: !retry, changeCategory: false })
      await upstream(`queue/${match.id}?${flags}`, 'DELETE')
      res.json({ success: true })
    } finally {
      router.clearCache()
      changingTorrents.delete(hash)
    }
  })
  router.get('/missing', async (req, res) => {
    queryOnly(req, ['page'])
    const result = await upstream(`wanted/missing?page=${pageNumber(req)}&pageSize=24&monitored=true${tv ? '&includeSeries=true&sortKey=airDateUtc&sortDirection=descending' : '&sortKey=title&sortDirection=ascending'}`)
    res.json({ ...fields(result, ['totalRecords', 'page', 'pageSize']), records: result.records.map(tv ? cleanEpisode : cleanTitle) })
  })
  router.get('/calendar', async (req, res) => {
    queryOnly(req, ['start', 'end'])
    const start = new Date(req.query.start), end = new Date(req.query.end)
    if (!Number.isFinite(+start) || !Number.isFinite(+end) || end <= start || end - start > 32 * 86400000) throw fail(400, 'Choose a calendar range of up to 32 days.')
    const result = await upstream(`calendar?start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(end.toISOString())}${tv ? '&includeSeries=true' : ''}`)
    res.json(result.map(tv ? cleanEpisode : cleanTitle))
  })
  router.get('/options', async (req, res) => { queryOnly(req, []); res.json(await options()) })
  router.get('/lookup', async (req, res) => {
    queryOnly(req, ['term'])
    const term = req.query.term?.trim()
    if (!term || term.length < 2 || term.length > 200) throw fail(400, 'Enter a title with 2–200 characters.')
    const [result, existing] = await Promise.all([upstream(`${entity}/lookup?term=${encodeURIComponent(term)}`), library()])
    res.json(result.slice(0, 40).map(item => ({ ...cleanTitle(item), existingId: existing.find(entry => entry[externalKey] === item[externalKey])?.id })))
  })
  router.get('/episodes', async (req, res) => {
    queryOnly(req, ['seriesId'])
    const id = Number(req.query.seriesId)
    if (!tv || !positive(id)) throw fail(400, 'Choose a valid series.')
    res.json((await upstream(`episode?seriesId=${id}`)).map(cleanEpisode))
  })
  router.get('/cover/:id', async (req, res) => {
    queryOnly(req, [])
    const id = Number(req.params.id)
    if (!positive(id) || !base || !apiKey) return res.sendStatus(404)
    try {
      const response = await fetcher(`${base.replace(/\/+$/, '')}/api/v3/mediacover/${id}/poster.jpg`, { headers: { 'X-Api-Key': apiKey }, signal: AbortSignal.timeout(10000), redirect: 'error' })
      const type = response.headers.get('content-type') || ''
      if (!response.ok || !/^image\/(jpeg|png|webp)(;|$)/i.test(type) || Number(response.headers.get('content-length')) > 10 * 1024 * 1024) return res.sendStatus(404)
      const bytes = Buffer.from(await response.arrayBuffer())
      if (bytes.length > 10 * 1024 * 1024) return res.sendStatus(404)
      res.set('Content-Type', type).set('Cache-Control', 'private, max-age=3600').send(bytes)
    } catch { res.sendStatus(404) }
  })
  router.put('/monitor', async (req, res) => {
    const data = strictBody(req, ['kind', 'ids', 'monitored'])
    if (!ids(data.ids) || typeof data.monitored !== 'boolean' || !['title', ...(tv ? ['episodes'] : [])].includes(data.kind)) throw fail(400, 'Select up to 25 titles or episodes and a monitoring state.')
    await upstream(data.kind === 'episodes' ? 'episode/monitor' : `${entity}/editor`, 'PUT', { [data.kind === 'episodes' ? 'episodeIds' : tv ? 'seriesIds' : 'movieIds']: data.ids, monitored: data.monitored })
    revision++; cache.clear()
    res.json({ success: true })
  })
  router.post('/search', async (req, res) => {
    const data = strictBody(req, ['kind', 'ids', 'seasonNumber'])
    if (!ids(data.ids) || !['title', ...(tv ? ['episodes', 'season'] : [])].includes(data.kind) || tv && data.kind !== 'episodes' && data.ids.length !== 1
      || (data.kind === 'season' ? !Number.isSafeInteger(data.seasonNumber) || data.seasonNumber < 0 : 'seasonNumber' in data)) throw fail(400, 'Choose specific titles, episodes or a season to search.')
    const result = await upstream('command', 'POST', tv ? data.kind === 'episodes' ? { name: 'EpisodeSearch', episodeIds: data.ids } : { name: data.kind === 'season' ? 'SeasonSearch' : 'SeriesSearch', seriesId: data.ids[0], ...(data.kind === 'season' ? { seasonNumber: data.seasonNumber } : {}) } : { name: 'MoviesSearch', movieIds: data.ids })
    res.json(fields(result, ['id', 'status', 'name']))
  })
  router.post('/releases', async (req, res) => {
    const data = strictBody(req, ['kind', 'id', 'seasonNumber'])
    if (!positive(data.id) || !(tv ? ['episodes', 'season'] : ['title']).includes(data.kind)
      || (data.kind === 'season' ? !Number.isSafeInteger(data.seasonNumber) || data.seasonNumber < 0 : 'seasonNumber' in data)) throw fail(400, 'Choose an episode, season or movie for interactive search.')
    const target = tv ? data.kind === 'episodes' ? { episodeId: data.id } : { seriesId: data.id, seasonNumber: data.seasonNumber } : { movieId: data.id }
    const result = await upstream(`release?${new URLSearchParams(target)}`, 'GET', undefined, 120000)
    if (!Array.isArray(result)) throw fail(502, `${name} returned an invalid release search. Try searching again.`)
    const now = Date.now()
    for (const [token, entry] of releases) if (now - entry.time >= releaseTTL && !entry.busy) releases.delete(token)
    const records = result.slice(0, 1000).map(item => {
      const token = randomUUID()
      const downloadAllowed = item.downloadAllowed === true && typeof item.guid === 'string' && !!item.guid && positive(item.indexerId)
      if (downloadAllowed) releases.set(token, { time: now, guid: item.guid, indexerId: item.indexerId, target, busy: false })
      return { token, ...fields(item, ['title', 'size', 'indexer', 'seeders', 'leechers', 'age', 'publishDate', 'protocol', 'fullSeason', 'seasonNumber', 'episodeNumbers', 'customFormatScore']),
        quality: item.quality?.quality?.name || 'Unknown quality', languages: (item.languages || []).map(language => language.name),
        customFormats: (item.customFormats || []).map(format => format.name), rejected: item.rejected === true || Boolean(item.rejections?.length),
        rejections: (item.rejections || []).map(String), downloadAllowed,
      }
    })
    while (releases.size > 5000) {
      const oldest = [...releases].find(([, entry]) => !entry.busy)
      if (!oldest) break
      releases.delete(oldest[0])
    }
    res.json({ records, totalRecords: result.length, searchedAt: new Date(now).toISOString(), expiresAt: new Date(now + releaseTTL).toISOString() })
  })
  router.post('/grab', async (req, res) => {
    const data = strictBody(req, ['token'])
    if (typeof data.token !== 'string' || !/^[\da-f-]{36}$/i.test(data.token)) throw fail(400, 'Choose a release from an interactive search.')
    const release = releases.get(data.token)
    if (!release || Date.now() - release.time >= releaseTTL) {
      releases.delete(data.token)
      throw fail(409, 'This release search expired. Search again before downloading.')
    }
    if (release.busy) throw fail(409, 'This release is already being sent to the download client. Check the queue before retrying.')
    release.busy = true
    try {
      const { seasonNumber: _season, ...target } = release.target
      await upstream('release', 'POST', { guid: release.guid, indexerId: release.indexerId, ...target })
      releases.delete(data.token)
      revision++; cache.clear()
      res.json({ success: true })
    } catch (error) {
      if (error.status === 404) {
        releases.delete(data.token)
        throw fail(409, `${name} no longer has this release cached. Search again before downloading.`)
      }
      throw error
    } finally { release.busy = false }
  })
  router.post('/add', async (req, res) => {
    const data = strictBody(req, ['externalId', 'qualityProfileId', 'rootFolderId', 'monitor', 'searchOnAdd', ...(tv ? ['seriesType'] : ['minimumAvailability'])])
    if (![data.externalId, data.qualityProfileId, data.rootFolderId].every(positive) || typeof data.searchOnAdd !== 'boolean'
      || !(tv ? ['all', 'future', 'missing', 'none'] : ['movieOnly', 'none']).includes(data.monitor)
      || tv && !['standard', 'daily', 'anime'].includes(data.seriesType)
      || !tv && !['announced', 'inCinemas', 'released'].includes(data.minimumAvailability)) throw fail(400, 'Choose valid library settings for this title.')
    const [settings, existing, lookup] = await Promise.all([options(), library(), upstream(`${entity}/lookup?term=${tv ? 'tvdb' : 'tmdb'}:${data.externalId}`)])
    const folder = settings.folders.find(item => item.id === data.rootFolderId && item.accessible !== false)
    if (!folder || !settings.profiles.some(item => item.id === data.qualityProfileId)) throw fail(400, 'Choose an accessible root folder and an existing quality profile.')
    if (existing.some(item => item[externalKey] === data.externalId)) throw fail(409, 'This title is already in your library. Refresh to open it.')
    const candidate = lookup.find(item => item[externalKey] === data.externalId)
    if (!candidate) throw fail(404, 'This title could not be found. Search again before adding it.')
    const payload = { ...fields(candidate, ['title', 'titleSlug', 'year', 'images', 'seasons', 'tvdbId', 'tmdbId', 'originalLanguage']),
      rootFolderPath: folder.path, qualityProfileId: data.qualityProfileId, monitored: data.monitor !== 'none',
      ...(tv ? { seriesType: data.seriesType, seasonFolder: true, addOptions: { monitor: data.monitor, searchForMissingEpisodes: data.searchOnAdd && data.monitor !== 'none' } }
        : { minimumAvailability: data.minimumAvailability, addOptions: { monitor: 'movieOnly', searchForMovie: data.searchOnAdd && data.monitor !== 'none' } }),
    }
    const result = await upstream(entity, 'POST', payload)
    revision++; cache.clear()
    res.status(201).json(cleanTitle(result))
  })
  router.use((_req, res) => res.status(404).json({ error: 'Unsupported media operation.' }))
  router.use((error, _req, res, next) => {
    void next
    res.status(error.status || 502).json({ error: error.type === 'entity.too.large' ? 'Media request is too large.' : error.type === 'entity.parse.failed' ? 'Invalid JSON request.' : error.status ? error.message : `${name} returned an invalid update. Retry the connection.` })
  })
  return router
}
