import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomBytes} from 'node:crypto'
import {gunzipSync} from 'node:zlib'
import {gateway} from '../src/app.mjs'
import {settings} from '../src/config.mjs'
import {state} from '../src/state.mjs'
const rnd=()=>randomBytes(32).toString('hex')
const base={WEB_MODE:'actual',PUBLIC_ORIGIN:'https://budget.example.test',RULER_OWNER:'sample-user',APP_TOKEN:rnd()}
function dir(t) {
  const path=mkdtempSync(join(tmpdir(),'ruler-gateway-'))
  t.after(()=>rmSync(path,{recursive:true,force:true}))
  return path
}
async function make(t,mode='actual',isDemo=mode==='demo') {
  const path=dir(t)
  writeFileSync(join(path,'index.html'),'<title>Ruler</title>')
  writeFileSync(join(path,'sw.js'),'//'.repeat(500))
  const calls=[]
  const stub=createServer((req,res)=>{
    res.setHeader('Content-Type','application/json')
    if (req.url==='/healthz') return res.end(JSON.stringify({ok:true,demo:isDemo}))
    calls.push([req.method,req.url,req.headers])
    res.end(JSON.stringify({sample:true}))
  }).listen(0,'127.0.0.1')
  await once(stub,'listening')
  const cfg=settings({...base,WEB_MODE:mode,DATA_DIR:path,WEB_DIST:path,LEDGER_URL:'http://127.0.0.1:'+stub.address().port,
    PUBLIC_ORIGIN:mode==='demo'?'http://127.0.0.1:3000':base.PUBLIC_ORIGIN})
  const app=await gateway(cfg)
  t.after(async()=>{await app.close();stub.close()})
  const headers={host:cfg.url.host,'x-ruler-user':cfg.owner}
  const get=(url,h=headers)=>app.inject({url,headers:h})
  const status=await get('/auth/status')
  assert.equal(status.statusCode,200)
  const cookie=status.cookies[0]
  const session={...headers,cookie:cookie.name+'='+cookie.value}
  const post=(url,payload,h={})=>app.inject({url,method:'POST',payload,headers:{
    ...session,'x-csrf-token':status.json().csrf,origin:cfg.url.origin,...h}})
  return {cfg,app,get,post,headers,status,cookie,session,calls}
}
test('Unconfigured, mixed-credential and non-private environments fail closed',()=>{
  for(const overrides of [{WEB_MODE:''},{WEB_MODE:'demo'},{HOST:'0.0.0.0'},{RULER_OWNER:''},
    {PUBLIC_ORIGIN:'http://budget.example.test'},{APP_TOKEN:'short'},{PROPOSAL_TOKEN:rnd()},
    {LEDGER_URL:'https://example.org'},{PUBLIC_ORIGIN:'https://app.test/other'}])
    assert.throws(()=>settings({...base,...overrides}))
})
test('Private shell requires owner identity; login requires passkey; status never cached', async t=>{
  const {get,cookie,calls,headers,status,session,post}=await make(t)
  assert.equal((await get('/',{host:headers.host})).statusCode,403)
  assert.equal((await get('/',{...headers,'x-ruler-user':'different-user'})).statusCode,403)
  assert.equal((await get('/')).statusCode,200)
  assert.match(status.headers['content-security-policy'],/frame-ancestors 'none'/)
  assert.match(status.headers['content-security-policy'],/script-src 'self';/)
  assert.equal(status.headers['cache-control'],'no-store')
  assert.deepEqual([cookie.name,cookie.secure,cookie.httpOnly,cookie.sameSite],['__Host-ruler',true,true,'Strict'])
  assert.equal(status.json().authenticated,false)
  assert.equal((await get('/api/bootstrap',session)).statusCode,401)
  assert.equal((await post('/api/commit',{})).statusCode,401)
  assert.equal((await post('/auth/register/options',{code:'expired'})).statusCode,403)
  assert.equal(calls.length,0)
})
test('Pairing uses a single one-time code and a user-verified ceremony',async t=>{
  const {cfg,post,session,get}=await make(t)
  const auth=state(cfg.data)
  try {
    const code=auth.enrol()
    // Pairing code generation invalidates pre-existing challenges and sessions.
    assert.equal((await post('/auth/register/options',{code})).statusCode,401)
    const s=await get('/auth/status',session)
    const h={cookie:s.cookies[0].name+'='+s.cookies[0].value,'x-csrf-token':s.json().csrf}
    const options=await post('/auth/register/options',{code},h)
    assert.equal(options.statusCode,200)
    assert.equal(options.json().rp.id,cfg.url.hostname)
    assert.equal(options.json().authenticatorSelection.userVerification,'required')
    assert.equal((await post('/auth/register/options',{code},h)).statusCode,403)
    assert.equal(auth.credential(),undefined)
  } finally {auth.close()}
})
test('Demo is separate, app scope is fixed, browser gets no private headers',async t=>{
  const {get,session,post,calls,cfg,status}=await make(t,'demo')
  assert.equal(status.json().demo,true)
  assert.equal(status.json().authenticated,true)
  const read=await get('/api/budgets?month=2026-12',session)
  assert.equal(read.statusCode,200)
  assert.equal(read.headers['cache-control'],'no-store')
  assert.equal((await post('/api/propose',{amount:123})).statusCode,200)
  assert.equal(calls[0][2].authorization,'Bearer '+cfg.token)
  assert.equal(calls[0][2].cookie,undefined)
  assert.equal(calls[0][2]['x-ruler-user'],undefined)
  assert.equal(calls[1][2]['x-csrf-token'],undefined)
  assert.deepEqual(calls.map(([method,url])=>[method,url]),[['GET','/api/budgets?month=2026-12'],['POST','/api/propose']])
  assert.equal((await post('/api/propose',{}, {'x-csrf-token':''})).statusCode,403)
  assert.equal((await post('/api/propose',{}, {origin:'https://other.test'})).statusCode,403)
  for (const path of ['/api/proposal/summary','/api/export','/api/delete','/api/confirm','/api/query','/api/commit'])
    assert.equal((await get(path,session)).statusCode,404)
  for (const path of ['/api/proposal/propose','/api/confirm','/api/delete','/api/export','/api/accounts'])
    assert.equal((await post(path,{})).statusCode,404)
  assert.equal(calls.length,2)
  assert.equal((await post('/auth/logout',{})).statusCode,200)
  assert.equal((await get('/api/bootstrap',session)).statusCode,401)
})
test('A demo gateway does not request data from an actual-mode ledger',async t=>{
  const {get,session,calls}=await make(t,'demo',false)
  assert.equal((await get('/api/overview',session)).statusCode,503)
  assert.equal(calls.length,0)
})

test('Compress only public shell assets, not financial responses',async t=>{
  const {get,session}=await make(t,'demo')
  const headers={...session,'accept-encoding':'gzip, br'}
  const file=await get('/sw.js',headers)
  assert.equal(file.headers['content-encoding'],'gzip')
  assert.equal(file.headers.vary,'Accept-Encoding')
  assert.equal(gunzipSync(file.rawPayload).toString(),'//'.repeat(500))
  const api=await get('/api/bootstrap',headers)
  assert.equal(api.headers['content-encoding'],undefined)
  assert.equal(api.headers['cache-control'],'no-store')
})
test('REPORTS_SOURCE=kit is read only, actual mode only, and still needs a signed-in session',async t=>{
  assert.equal(settings({...base,REPORTS_SOURCE:'kit',SUMMARY_SOCKET:'/run/ruler-gw/proposal.sock'}).reports,'kit')
  assert.throws(()=>settings({...base,REPORTS_SOURCE:'kit'}))
  assert.equal(settings(base).reports,'ledger')
  assert.throws(()=>settings({...base,REPORTS_SOURCE:'other'}))
  assert.throws(()=>settings({...base,WEB_MODE:'demo',PUBLIC_ORIGIN:'http://127.0.0.1:3000',REPORTS_SOURCE:'kit'}))
  const path=dir(t)
  writeFileSync(join(path,'index.html'),'<title>Ruler</title>')
  const cfg=settings({...base,REPORTS_SOURCE:'kit',SUMMARY_SOCKET:'/run/ruler-gw/proposal.sock',DATA_DIR:path,WEB_DIST:path})
  const app=await gateway(cfg)
  t.after(()=>app.close())
  const res=await app.inject({url:'/api/reports?period=month',headers:{host:cfg.url.host,'x-ruler-user':cfg.owner}})
  assert.equal(res.statusCode,401)
  assert.equal((await app.inject({method:'POST',url:'/api/reports',headers:{host:cfg.url.host,'x-ruler-user':cfg.owner}})).statusCode,404)
})
