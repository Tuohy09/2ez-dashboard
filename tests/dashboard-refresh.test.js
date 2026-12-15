import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createDashboardRefresh } from '../dashboard-refresh.js'
import { createWidgetProxy } from '../widget-proxy.js'
import { createArrProxy } from '../arr-proxy.js'
import { refreshDashboard } from '../src/ui/refreshDashboard.js'

async function serve(t, app) {
  const server = app.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections() }))
  return `http://127.0.0.1:${server.address().port}`
}
async function assets(t) {
  const dist = await mkdtemp(path.join(tmpdir(), '2ez-refresh-'))
  t.after(() => rm(dist, {recursive: true, force: true}))
  await mkdir(path.join(dist, 'assets')); await mkdir(path.join(dist, 'fonts'))
  await Promise.all(['index.html','favicon.svg','apple-touch-icon.png','site.webmanifest','assets/app.js','assets/lazy.js','assets/app.css','fonts/body.ttf','.env','assets/app.js.map'].map(file => writeFile(path.join(dist,file),'fixture')))
  return dist
}

test('refresh requires a same-origin POST and returns only static assets without clearing sessions', async t => {
  let clears = 0
  const app = express(); app.use('/dashboard-api', createDashboardRefresh({dist:await assets(t),caches:[()=>clears++]}))
  const base = await serve(t,app), url = base+'/dashboard-api/refresh'
  for (const headers of [{}, {Origin:'https://evil.test','X-2ez-refresh':'1'}, {Origin:base}, {Origin:base,'X-2ez-refresh':'1','Sec-Fetch-Site':'cross-site'}]) {
    assert.equal((await fetch(url,{method:'POST',headers})).status,403)
  }
  assert.equal((await fetch(url)).status,404); assert.equal(clears,0)
  const response=await fetch(url,{method:'POST',headers:{Origin:base,'X-2ez-refresh':'1'}})
  assert.equal(response.status,200); assert.equal(clears,1)
  assert.equal(response.headers.get('Clear-Site-Data'),'"cache"')
  assert.equal(response.headers.get('Cache-Control'),'no-store'); assert.equal(response.headers.get('Set-Cookie'),null)
  assert.deepEqual((await response.json()).assets.sort(),['/apple-touch-icon.png','/assets/app.css','/assets/app.js','/assets/lazy.js','/favicon.svg','/fonts/body.ttf','/site.webmanifest'])
})

test('refresh invalidates real widget and media-library caches before the next reads', async t => {
  let widgetReads=0, libraryReads=0, metricClears=0
  const widgets=createWidgetProxy({env:{JELLYFIN_API_KEY:'test'},fetcher:async()=>Response.json({revision:++widgetReads})})
  const media=createArrProxy({service:'sonarr',base:'http://sonarr.test',apiKey:'test',fetcher:async()=>Response.json([{id:1,title:`Revision ${++libraryReads}`}])})
  const app=express(); app.use('/widget-api',widgets); app.use('/arr-api',media)
  app.use('/dashboard-api',createDashboardRefresh({dist:await assets(t),caches:[widgets.clearCache,media.clearCache,()=>metricClears++]}))
  const base=await serve(t,app)
  const read=async()=>{await fetch(base+'/widget-api/jellyfin/sessions');await fetch(base+'/arr-api/library')}
  await read(); await read(); assert.equal(widgetReads,1); assert.equal(libraryReads,1)
  await fetch(base+'/dashboard-api/refresh',{method:'POST',headers:{Origin:base,'X-2ez-refresh':'1'}})
  await read(); assert.equal(widgetReads,2); assert.equal(libraryReads,2); assert.equal(metricClears,1)
})

test('an old in-flight widget request cannot repopulate a refreshed cache', async t => {
  const started=Promise.withResolvers(), release=Promise.withResolvers(); let calls=0
  const router=createWidgetProxy({env:{JELLYFIN_API_KEY:'test'},fetcher:async()=>{
    const revision=++calls
    if (revision===1) {started.resolve();await release.promise}
    return Response.json({revision})
  }})
  const app=express(); app.use(router); const base=await serve(t,app)
  const old=fetch(base+'/jellyfin/sessions'); await started.promise
  router.clearCache()
  assert.deepEqual(await (await fetch(base+'/jellyfin/sessions')).json(),{revision:2})
  release.resolve(); await old
  assert.deepEqual(await (await fetch(base+'/jellyfin/sessions')).json(),{revision:2}); assert.equal(calls,2)
})

test('client refresh replaces dashboard caches, coalesces clicks and preserves the current URL', async () => {
  const calls=[], deleted=[], navigations=[]
  const fetcher=async(url,options)=>{calls.push({url,options});return url==='/dashboard-api/refresh'?Response.json({ok:true,assets:['/assets/app.js','/assets/lazy.js','/fonts/body.ttf']}):new Response('fresh')}
  const deps={fetcher,cacheStorage:{keys:async()=>['2ez-dashboard-old','jellyfin-images','2ez-player'],delete:async key=>deleted.push(key)},location:{pathname:'/',search:'?view=custom',reload:()=>navigations.push('reload')},history:{replaceState:(_a,_b,url)=>navigations.push(url)}}
  const first=refreshDashboard('docker',deps), second=refreshDashboard('docker',deps)
  assert.equal(first,second);await first
  assert.deepEqual(deleted,['2ez-dashboard-old']);assert.deepEqual(navigations,['/?view=custom#docker','reload'])
  assert.equal(calls[0].options.method,'POST');assert.equal(calls[0].options.cache,'no-store')
  assert.deepEqual(calls.slice(1).map(call=>call.url).sort(),['/?view=custom','/assets/app.js','/assets/lazy.js','/fonts/body.ttf'])
  assert.ok(calls.slice(1).every(call=>call.options.cache==='reload'))
})

test('asset failures leave the page open and allow retry; untrusted asset URLs are rejected', async () => {
  let fail=true,reloads=0
  const deps={cacheStorage:undefined,location:{pathname:'/',search:'',reload:()=>reloads++},history:{replaceState(){}},fetcher:async url=>url==='/dashboard-api/refresh'?Response.json({ok:true,assets:['/assets/app.js']}):new Response('asset',{status:fail?503:200})}
  await assert.rejects(refreshDashboard('home',deps),/latest assets/);assert.equal(reloads,0)
  fail=false;await refreshDashboard('home',deps);assert.equal(reloads,1)
  deps.fetcher=async()=>Response.json({ok:true,assets:['https://evil.test/asset.js']})
  await assert.rejects(refreshDashboard('home',deps),/latest assets/);assert.equal(reloads,1)
})
