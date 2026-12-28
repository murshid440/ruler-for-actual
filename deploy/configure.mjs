import {randomBytes} from 'node:crypto'
import {chmodSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {resolve, join} from 'node:path'
import {fileURLToPath} from 'node:url'

const profile=process.argv[2]
if(!['demo','actual'].includes(profile)){
  console.error('Usage: node deploy/configure.mjs demo|actual')
  process.exit(1)
}
process.umask(0o077)
const root=fileURLToPath(new URL('../',import.meta.url))
const demo=profile==='demo'
const config=demo?'{}\n':readFileSync(join(root,'ledger/config.example.json'),'utf8')
JSON.parse(config)
const dir=resolve(root,'private',profile)
mkdirSync(join(root,'private'),{recursive:true,mode:0o700})
try { mkdirSync(dir,{mode:0o700}) }
catch(e){
  if(e.code!=='EEXIST') throw e
  console.error('Settings already exist. Nothing changed. Edit private/'+profile+' instead.')
  process.exit(1)
}
// The private parent is 0700. The read-only configuration subdirectory is
// also accessible to the unprivileged ledger UID inside its bind mount.
const settings=join(dir,'config')
mkdirSync(settings)
chmodSync(settings,0o755)
writeFileSync(join(settings,'ledger.json'),config,{flag:'wx'})
chmodSync(join(settings,'ledger.json'),0o644)
const token=()=>randomBytes(32).toString('hex')
const shared='APP_TOKEN='+token()+'\n'
const gateway=shared+(demo?'PUBLIC_ORIGIN=http://127.0.0.1:3000\n':
  'PUBLIC_ORIGIN=https://budget.example.invalid\nRULER_OWNER=replace-owner\n')
const ledger=shared+'PROPOSAL_TOKEN='+token()+'\nCONFIRM_TOKEN='+token()+'\n'+(demo?'':
  'ACTUAL_SERVER_URL=\nACTUAL_SYNC_ID=\nACTUAL_API_KEY=\nACTUAL_PASSWORD=\nACTUAL_ENCRYPTION_PASSWORD=\n')
writeFileSync(join(dir,'gateway.env'),gateway,{flag:'wx',mode:0o600})
writeFileSync(join(dir,'ledger.env'),ledger,{flag:'wx',mode:0o600})
console.log(demo ? 'Local sample settings created. Run RULER_PROFILE=demo docker compose up -d --build --wait from the project root.' :
  'Created private/actual. Edit its two .env files and config/ledger.json before starting. See docs/setup.md.')
