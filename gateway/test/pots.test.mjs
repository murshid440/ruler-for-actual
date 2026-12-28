import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomBytes} from 'node:crypto'
import {gateway} from '../src/app.mjs'
import {settings} from '../src/config.mjs'
import {checkPropose,checkId} from '../src/pots.mjs'

const rnd=()=>randomBytes(32).toString('hex')
// A fictional pots service on a unix socket, recording what it is asked.
async function setup(t,reply={}) {
  const dir=mkdtempSync(join(tmpdir(),'ruler-pots-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  writeFileSync(join(dir,'index.html'),'<title>Ruler</title>')
  const sock=join(dir,'pots.sock'), calls=[]
  const svc=createServer((req,res)=>{
    let body=''; req.on('data',c=>body+=c); req.on('end',()=>{
      calls.push([req.method,req.url,JSON.parse(body||'{}')])
      const r=reply[req.url]??{status:200,body:{ok:true}}
      res.statusCode=r.status; res.setHeader('content-type','application/json'); res.end(JSON.stringify(r.body))
    })
  }).listen(sock)
  await once(svc,'listening')
  const ledger=createServer((req,res)=>{res.setHeader('content-type','application/json');res.end(JSON.stringify({ok:true,demo:true}))}).listen(0,'127.0.0.1')
  await once(ledger,'listening')
  const cfg=settings({WEB_MODE:'demo',APP_TOKEN:rnd(),DATA_DIR:dir,WEB_DIST:dir,POTS_SOCKET:sock,
    LEDGER_URL:'http://127.0.0.1:'+ledger.address().port,PUBLIC_ORIGIN:'http://127.0.0.1:3000'})
  const app=await gateway(cfg)
  t.after(async()=>{await app.close();svc.close();ledger.close()})
  const headers={host:cfg.url.host,'x-ruler-user':cfg.owner}
  const status=await app.inject({url:'/auth/status',headers})
  const cookie=status.cookies[0]
  const session={...headers,cookie:cookie.name+'='+cookie.value}
  const post=(url,payload,h={})=>app.inject({url,method:'POST',payload,headers:{...session,'x-csrf-token':status.json().csrf,origin:cfg.url.origin,...h}})
  return {app,headers,session,post,calls,cfg}
}

test('view, propose, commit and undo pass through to the pots service',async t=>{
  const {app,session,post,calls}=await setup(t,{'/view':{status:200,body:{total_saved:1,pots:[]}}})
  const view=await app.inject({url:'/api/pots',headers:session})
  assert.equal(view.statusCode,200); assert.deepEqual(view.json(),{total_saved:1,pots:[]})
  const move={action:'move',from:'Adventure',to:'Adventure',amount:50000,place:'Main',to_place:'Reserve'}
  assert.equal((await post('/api/pots/propose',move)).statusCode,200)
  assert.equal((await post('/api/pots/commit',{id:'abc123'})).statusCode,200)
  assert.equal((await post('/api/pots/undo',{id:'abc123'})).statusCode,200)
  assert.deepEqual(calls.map(([m,u,b])=>[m,u,b]),[['POST','/view',{}],['POST','/propose',move],['POST','/commit',{id:'abc123'}],['POST','/undo',{id:'abc123'}]])
})

test('needs a signed-in session, a CSRF token and the app origin',async t=>{
  const {app,headers,post,calls}=await setup(t)
  assert.equal((await app.inject({url:'/api/pots',headers})).statusCode,401)
  assert.equal((await post('/api/pots/commit',{id:'abc'},{'x-csrf-token':''})).statusCode,403)
  assert.equal((await post('/api/pots/commit',{id:'abc'},{origin:'https://other.test'})).statusCode,403)
  assert.equal(calls.length,0)
})

test('refuses unknown actions, odd ids and extra fields before the service sees them',async t=>{
  const {post,calls}=await setup(t)
  for (const [path,body] of [['propose',{action:'delete_everything'}],['propose',[]],['propose',{action:'add',note:'x'.repeat(5000)}],
    ['commit',{id:'../x'}],['commit',{id:'abc',extra:1}],['undo',{}]])
    assert.equal((await post('/api/pots/'+path,body)).statusCode,400,path)
  assert.equal(calls.length,0)
  assert.throws(()=>checkPropose({action:'nope'}))
  assert.deepEqual(checkId({id:'a-b_1'}),{id:'a-b_1'})
})

test('service errors reach the screen as readable messages; a dead service is a 503',async t=>{
  const s=await setup(t,{'/propose':{status:400,body:{error:'Main holds less than that'}}})
  const bad=await s.post('/api/pots/propose',{action:'add',pot:'Adventure',amount:1,place:'Main'})
  assert.equal(bad.statusCode,400); assert.equal(bad.json().message,'Main holds less than that')
  const dead=await setup(t)
  rmSync(dead.cfg.pots)
  assert.equal((await dead.app.inject({url:'/api/pots',headers:dead.session})).statusCode,503)
})

test('without POTS_SOCKET there are no pots routes, and a bad path is refused',async t=>{
  assert.throws(()=>settings({WEB_MODE:'demo',APP_TOKEN:rnd(),PUBLIC_ORIGIN:'http://127.0.0.1:3000',POTS_SOCKET:'relative/pots.sock'}))
  assert.throws(()=>settings({WEB_MODE:'demo',APP_TOKEN:rnd(),PUBLIC_ORIGIN:'http://127.0.0.1:3000',POTS_SOCKET:'/run/ruler-gw/pots'}))
  assert.equal(settings({WEB_MODE:'demo',APP_TOKEN:rnd(),PUBLIC_ORIGIN:'http://127.0.0.1:3000'}).pots,'')
})
