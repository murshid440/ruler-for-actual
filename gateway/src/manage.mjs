import { state } from './state.mjs'
import { resolve } from 'node:path'
process.umask(0o077)
const db = state(resolve(process.env.DATA_DIR || './data'))
try {
  if (process.argv[2] === 'enrol') {
    console.log('One-time pairing code (10 minutes; used at first passkey prompt):',db.enrol())
  } else if (process.argv[2] === 'revoke' && process.argv[3] === '--confirm-owner-reset') {
    db.revoke()
    console.log('Passkey, sessions and enrollment revoked; no ledger data was touched.')
  } else throw Error('Use enrol, or revoke --confirm-owner-reset for owner recovery.')
} catch(e) {
  console.error(e.message)
  process.exitCode=1
} finally { db.close() }
