import Fastify from 'fastify'
import cookie from '@fastify/cookie'
import rateLimit from '@fastify/rate-limit'
import { readFileSync, readdirSync } from 'node:fs'
import { join, extname } from 'node:path'
import { gzipSync } from 'node:zlib'
import { generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse } from '@simplewebauthn/server'
import { state, same } from './state.mjs'
import { buildReport, buildHistory, kitLoader } from './reports.mjs'
import { registerPots } from './pots.mjs'
import { screens } from './screens.mjs'
import { writes as writeSide } from './writes.mjs'
import { createHash, timingSafeEqual } from 'node:crypto'
import { call } from './pots.mjs'

const policy = [
  "default-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
  "script-src 'self'", "style-src 'self'", "style-src-attr 'unsafe-inline'", "worker-src 'self'",
  "manifest-src 'self'", "img-src 'self'", "connect-src 'self'", "font-src 'self'"
].join('; ')
const mime = {
  '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
  '.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json','.woff2':'font/woff2',
  '.ico':'image/x-icon','.webp':'image/webp','.woff':'font/woff'
}
const reads = ['bootstrap','overview','transactions','transactions/:id','search','budgets','categories/:id',
  'reports','history','income','bills','subscriptions','accounts','inbox','recap','drafts']
const writes = ['propose','commit','undo','edit','inbox/:id/confirm','rules','budget','drafts','drafts/:id/resume','capture']

function fail(reply,status,message) {
  return reply.code(status).send({error:message,message})
}

// Register individual files, not a static directory endpoint. Neither config nor
// source maps can become downloadable. The service worker sees only app assets.
function registerShell(app,root) {
  const register = (route, path) => {
    const type = mime[extname(path)]
    if (!type) return
    const bytes = readFileSync(path)
    // Only the immutable release artefacts, never secrets or financial JSON.
    const gzip=bytes.length>512 && /^(?:text|application)|^image\/svg/.test(type) ? gzipSync(bytes,{level:9}) : null
    app.get(route,async (req,reply) => {
      const compressed=gzip && (req.headers['accept-encoding']||'').split(',').some(c=>c.trim()==='gzip')
      if(gzip) reply.header('Vary','Accept-Encoding')
      if(compressed) reply.header('Content-Encoding','gzip')
      const immutable = route.startsWith('/assets/')
      return reply.header('Cache-Control',immutable ? 'private, max-age=31536000, immutable' : 'no-cache')
        .type(type).send(compressed?gzip:bytes)
    })
  }
  register('/',join(root,'index.html'))
  for (const e of readdirSync(root,{withFileTypes:true})) {
    if (e.isFile() && /^(index\.html|sw\.js|[a-zA-Z0-9_-]+\.(?:png|svg|webmanifest|ico))$/.test(e.name))
      register('/'+e.name,join(root,e.name))
    if (e.name==='assets' && e.isDirectory()) {
      for (const file of readdirSync(join(root,'assets'),{withFileTypes:true})) {
        if (file.isFile() && /^[\w.-]+$/.test(file.name) && !file.name.startsWith('.'))
          register('/assets/'+file.name,join(root,'assets',file.name))
      }
    }
  }
}

export async function gateway(cfg) {
  const {owner,demo,url} = cfg
  const app=Fastify({logger:false,trustProxy:false,exposeHeadRoutes:false,bodyLimit:64*1024,
    requestTimeout:15_000,connectionTimeout:60_000,keepAliveTimeout:5000,routerOptions:{maxParamLength:200}})
  const db=state(cfg.data,demo)
  const origin=url.origin, rpID=url.hostname, name=demo ? 'ruler-demo' : '__Host-ruler'
  const cookieAttrs={httpOnly:true,secure:!demo,sameSite:'strict',path:'/'}
  const setSession=(reply,s) => reply.setCookie(name,s.id,{...cookieAttrs,maxAge:s.ttl})
  const authLimit={ config:{ rateLimit:{max:12,timeWindow:'1 minute'} } }
  await app.register(cookie)
  await app.register(rateLimit,{max:480,timeWindow:'1 minute'})
  app.addHook('onClose',async()=>db.close())
  app.addHook('onSend',async(req,reply,payload)=>{
    if(!reply.hasHeader('cache-control')) reply.header('Cache-Control','no-store')
    reply.headers({
      'Content-Security-Policy':policy,'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
      'Referrer-Policy':'no-referrer','Cross-Origin-Opener-Policy':'same-origin',
      'Cross-Origin-Resource-Policy':'same-origin',
      'Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=(), publickey-credentials-get=(self), publickey-credentials-create=(self)'
    })
    if (!demo) reply.header('Strict-Transport-Security','max-age=31536000')
    return payload
  })
  app.setErrorHandler((e,req,reply)=>{
    const status=e.statusCode>=400 && e.statusCode<500 ? e.statusCode : 500
    return fail(reply,status,status===429 ? 'Wait a minute and try again.' :
      status===500 ? 'Service unavailable.' : 'Invalid request.')
  })
  app.setNotFoundHandler((req,reply)=>fail(reply,404,'Not found.'))
  app.decorateRequest('session',null)
  app.addHook('onRequest',async(req,reply)=>{
    const h=req.headers
    if (h.host !== url.host || (!demo && h['x-ruler-user']!==owner) ||
        (h.origin && h.origin!==origin) || h['sec-fetch-site']==='cross-site')
      return fail(reply,403,'Private access only.')
    const route=req.routeOptions.url || ''
    if (!route.startsWith('/api/') && !route.startsWith('/auth/')) return
    if (route==='/api/quick-entry') return
    req.session=db.lookup(req.cookies[name],owner,origin)
    if (!req.session && req.routeOptions.url!=='/auth/status')
      return fail(reply,401,'Open Ruler and sign in.')
    if (req.method==='POST' && (h.origin!==origin ||
        !same(req.session?.csrf,h['x-csrf-token']) ||
        !/^application\/json(?:\s*;|$)/i.test(h['content-type']||'')))
      return fail(reply,403,'Reopen Ruler and try again.')
  })

  registerShell(app,cfg.web)
  app.get('/auth/status',async(req,reply)=>{
    let s=req.session
    if (!s) {
      const next=db.begin(owner,origin,demo)
      setSession(reply,next)
      s={authenticated:demo,csrf:next.csrf}
    }
    return {authenticated:!!s.authenticated,registered:demo||!!db.credential(),demo,csrf:s.csrf}
  })
  app.post('/auth/logout',async(req,reply)=>{
    db.end(req.session)
    reply.clearCookie(name,cookieAttrs)
    return {authenticated:false}
  })

  if (!demo) for (const action of ['register','login']) {
    const register=action==='register'
    app.post('/auth/'+action+'/options',authLimit,async(req,reply)=>{
      const cred=db.credential()
      if (req.session.authenticated || (register ? !!cred : !cred || cred.owner!==owner || cred.origin!==origin))
        return fail(reply,403,'Passkey action not available.')
      const options = register ? await generateRegistrationOptions({
        rpID, rpName:'Ruler', userName:owner, userDisplayName:'Ruler',
        attestationType:'none', timeout:110000,
        authenticatorSelection:{residentKey:'required',userVerification:'required'}
      }) : await generateAuthenticationOptions({
        rpID,userVerification:'required',timeout:110000,allowCredentials:[{id:cred.id}]
      })
      if (!db.challenge(req.session,action,options.challenge,req.body?.code))
        return fail(reply,403,'Pairing code expired or incorrect. Generate a new code on your server.')
      return options
    })
    app.post('/auth/'+action+'/verify',authLimit,async(req,reply)=>{
      const s=req.session
      const reject=()=>fail(reply,401,'Could not verify passkey. Please try again.')
      const expectedChallenge=db.take(s,action)
      if (!expectedChallenge || s.authenticated) return reject()
      const args={expectedChallenge,expectedOrigin:origin,expectedRPID:rpID,response:req.body,requireUserVerification:true}
      let credential, counter
      try {
        if (register) {
          const result=await verifyRegistrationResponse({...args,requireUserPresence:true})
          if (!result.verified) return reject()
          credential=result.registrationInfo.credential
        } else {
          credential=db.credential()
          if (!credential || req.body?.id!==credential.id || credential.origin!==origin || credential.owner!==owner)
            return reject()
          const result=await verifyAuthenticationResponse({...args,credential})
          if (!result.verified) return reject()
          counter=result.authenticationInfo.newCounter
        }
      } catch { return reject() }
      const next=db.finish(s,action,credential,counter)
      if (!next) return reject()
      setSession(reply,next)
      return {authenticated:true,csrf:next.csrf}
    })
  }

  // Bind each method to one canonical path. Never forward caller cookies, proxy
  // headers, arbitrary route strings, redirects, responses with HTTP secrets,
  // or any scope other than the app's.
  // Savings pots: only when the pots socket is configured. Otherwise these routes do not exist.
  if (cfg.pots) registerPots(app,{socket:cfg.pots,authed:(req)=>!!req.session?.authenticated,fail})
  // Reports come from the monthly summary socket when REPORTS_SOURCE=kit (read only).
  const viaKit=cfg.reports==='kit'
  if (viaKit) {
    const load=kitLoader(cfg.summary)
    app.get('/api/reports',async(req,reply)=>{
      if (!req.session?.authenticated) return fail(reply,401,'Sign in with your passkey.')
      const {period,date}=req.query||{}
      const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/London'})
      try { return await buildReport({period:period||'month',date:date||undefined,today,load}) }
      catch(e) {
        if (e?.status===400) return fail(reply,400,e.message)
        return fail(reply,503,'Ledger unavailable. Try again shortly.')
      }
    })
    app.get('/api/history',async(req,reply)=>{
      if (!req.session?.authenticated) return fail(reply,401,'Sign in with your passkey.')
      const {end,count}=req.query||{}
      const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/London'})
      try { return await buildHistory({end:end||undefined,count:count===undefined?12:Number(count),today,load}) }
      catch(e) {
        if (e?.status===400) return fail(reply,400,e.message)
        return fail(reply,503,'Ledger unavailable. Try again shortly.')
      }
    })
    // The main screens, read only, from the same summary. Everything else says it is not live yet.
    const todayOf=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/London'})
    const canWrite=Boolean(cfg.app&&cfg.import)
    const sockets={proposal:cfg.summary,app:cfg.app,import:cfg.import}
    let rowOf
    const w=canWrite?writeSide({sockets,todayOf,load,rowOf:(e)=>rowOf(e),keepFile:join(cfg.data,'widget-pending.json')}):null
    const rulesOf=()=>w.rules()
    const view=()=>{
      const v=screens({load,today:todayOf(),giftAccounts:cfg.gift,writable:canWrite,rules:canWrite?rulesOf:null,extra:canWrite?()=>w.waiting():null})
      rowOf=v.rowOf
      return v
    }
    const read=(path,fn)=>app.get('/api/'+path,async(req,reply)=>{
      if (!req.session?.authenticated) return fail(reply,401,'Sign in with your passkey.')
      try { return await fn(view(),req.query||{}) }
      catch(e) {
        if (e?.status===400) return fail(reply,400,e.message)
        return fail(reply,503,'Ledger unavailable. Try again shortly.')
      }
    })
    read('bootstrap',(v)=>v.bootstrap())
    read('overview',(v,q)=>v.overview(q.month||undefined))
    read('budgets',(v,q)=>v.budgets(q.month||undefined))
    read('transactions',(v,q)=>v.transactions(q,false))
    read('search',(v,q)=>v.transactions(q,true))
    read('recap',(v,q)=>v.recap(q.month||undefined))
    read('bills',(v,q)=>v.bills(q.month||undefined))
    read('subscriptions',(v)=>v.subscriptions())
    read('income',(v,q)=>v.income(q.month||undefined))
    app.get('/api/categories/:id',async(req,reply)=>{
      if (!req.session?.authenticated) return fail(reply,401,'Sign in with your passkey.')
      if (!/^[\w &'./-]{1,60}$/.test(req.params.id)) return fail(reply,400,'Invalid category.')
      try { return await view().category(req.params.id,(req.query||{}).month||undefined) }
      catch(e) {
        if (e?.status===400||e?.status===404) return fail(reply,e.status,e.message)
        return fail(reply,503,'Ledger unavailable. Try again shortly.')
      }
    })
    app.get('/api/drafts',async(req,reply)=>req.session?.authenticated?{items:[]}:fail(reply,401,'Sign in with your passkey.'))
    if (canWrite) {
      const run=(path,fn)=>app.post('/api/'+path,async(req,reply)=>{
        if (!req.session?.authenticated) return fail(reply,401,'Sign in with your passkey.')
        view()
        try { const out=await fn(req.body||{},req.params); load.invalidate?.(); return out }
        catch(e) {
          load.invalidate?.()
          if (e?.status) return reply.code(e.status).send({error:e.code||'error',code:e.code||'error',message:e.message})
          return fail(reply,503,'Ledger unavailable. Nothing was saved. Check Activity before retrying.')
        }
      })
      run('propose',(b)=>w.propose(b))
      run('commit',(b)=>w.commit(b))
      run('undo',(b)=>w.undo(b))
      run('edit',(b)=>w.edit(b))
      run('rules',(b)=>w.learn(b.merchant,b.categoryId))
      run('budget',(b)=>w.budget(b))
      run('inbox/:id/confirm',(b,p)=>{ if(!/^[\w-]{1,100}$/.test(p.id)) throw Object.assign(new Error('Invalid ID.'),{status:400,code:'invalid'}); return w.confirmInbox(p.id,b) })
      app.get('/api/inbox',async(req,reply)=>{
        if (!req.session?.authenticated) return fail(reply,401,'Sign in with your passkey.')
        try { return {items:await view().inbox()} } catch { return fail(reply,503,'Ledger unavailable. Try again shortly.') }
      })
      // Widgets: one bearer token per device, proposal only. The person confirms it in the app's Review list.
      app.post('/api/quick-entry',async(req,reply)=>{
        const given=createHash('sha256').update((req.headers.authorization||'').replace(/^Bearer /,'')).digest()
        const ok=cfg.widgetHashes.some(h=>timingSafeEqual(Buffer.from(h,'hex'),given))
        if (!ok) return fail(reply,401,'Unknown device token.')
        const b=req.body||{}
        if (!Number.isInteger(b.amount_minor)||b.amount_minor<1||b.amount_minor>10_000_000||(b.currency&&b.currency!=='GBP')||typeof b.category!=='string'||!b.category||b.category.length>60)
          return fail(reply,400,'Send amount_minor (whole pence), category, and GBP.')
        view()
        try { return reply.code(201).send(await w.widgetPropose({kind:'expense',amount:b.amount_minor,date:todayOf(),merchant:String(b.note||b.category).slice(0,120),accountId:cfg.quickAccount,categoryId:b.category})) }
        catch(e) { return e?.status?reply.code(e.status).send({error:e.code,message:e.message}):fail(reply,503,'Ledger unavailable. Nothing was proposed.') }
      })
    }
  }
  const live=new Set(viaKit?['reports','history','bootstrap','overview','budgets','transactions','search','recap','bills','subscriptions','income','categories/:id','drafts',...(cfg.app?['inbox']:[])]:[])
  const notLive=(req,reply)=>req.session?.authenticated
    ? reply.code(404).send({error:'not-live',code:'not-live',message:'This part of Ruler is not live yet.'})
    : fail(reply,401,'Sign in with your passkey.')
  if (viaKit) {
    for (const path of reads) if (!live.has(path)) app.get('/api/'+path,notLive)
    const liveWrites=cfg.app?['propose','commit','undo','edit','rules','budget','inbox/:id/confirm']:[]
    for (const path of writes) if (!liveWrites.includes(path)) app.post('/api/'+path,notLive)
  }
  for (const [method,paths] of [['GET',viaKit?[]:reads],['POST',viaKit?[]:writes]]) {
    for (const path of paths) {
      app.route({method,url:'/api/'+path,handler:async(req,reply)=>{
        if (!req.session?.authenticated) return fail(reply,401,'Sign in with your passkey.')
        const id=req.params.id
        if (path.includes(':id') && !/^[a-zA-Z0-9_-]{1,100}$/.test(id))
          return fail(reply,400,'Invalid ID.')
        const dest=new URL('/api/'+path.replace(':id',encodeURIComponent(id)),cfg.ledger)
        dest.search=new URLSearchParams(req.url.split('?').slice(1).join('?')).toString()
        const headers={authorization:'Bearer '+cfg.token,accept:'application/json','x-ruler-mode':demo?'demo':'actual'}
        if(method==='POST') headers['content-type']='application/json'
        if(typeof req.headers['if-none-match']==='string') headers['if-none-match']=req.headers['if-none-match']
        try {
          const check=await fetch(new URL('/healthz',cfg.ledger),{redirect:'error',signal:AbortSignal.timeout(2000)})
          const health=await check.json()
          if (!check.ok || health.ok!==true || health.demo!==demo) return fail(reply,503,'Check ledger mode and availability.')
          const response=await fetch(dest,{method,headers,redirect:'error',signal:AbortSignal.timeout(45_000),
            body:method==='POST' ? JSON.stringify(req.body) : undefined})
          if(response.headers.has('etag')) reply.header('ETag',response.headers.get('etag'))
          if (response.status===304) return reply.code(304).send()
          if (response.status>=500 || response.status===401) {
            await response.body?.cancel()
            return fail(reply,502,'Ledger could not confirm this action. Check activity before retrying.')
          }
          const data=await response.json()
          if(response.status===403 && data?.code==='mode') return fail(reply,503,'Check ledger mode and availability.')
          return reply.code(response.status).send(data)
        } catch {
          return fail(reply,503,'Ledger unavailable. Check activity before retrying any payment.')
        }
      }})
    }
  }
  await app.ready()
  return app
}
