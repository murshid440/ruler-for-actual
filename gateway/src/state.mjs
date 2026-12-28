import { DatabaseSync } from 'node:sqlite'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const random = (n=32) => randomBytes(n).toString('base64url')
const digest = text => createHash('sha256').update(text).digest('hex')
export const same = (a,b) => typeof a === 'string' && typeof b === 'string' &&
  timingSafeEqual(Buffer.from(digest(a)), Buffer.from(digest(b)))

/** The gateway DB contains only opaque session hashes, challenges and a public key.
 * Single user, single gateway. Separate demo state to avoid a mode change carrying
 * a session across the authentication boundary. */
export function state(data, demo = false) {
  mkdirSync(data, {recursive:true,mode:0o700})
  const db = new DatabaseSync(join(data, demo ? 'demo-web.sqlite' : 'web.sqlite'))
  db.exec(`
    PRAGMA busy_timeout=3000;
    PRAGMA secure_delete=ON;
    PRAGMA trusted_schema=OFF;
    CREATE TABLE IF NOT EXISTS credential (
      singleton INTEGER PRIMARY KEY CHECK (singleton=1), id TEXT NOT NULL, publicKey BLOB NOT NULL,
      counter INTEGER NOT NULL, owner TEXT NOT NULL, origin TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS enrollment (
      singleton INTEGER PRIMARY KEY CHECK (singleton=1), codeHash TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (
      key TEXT PRIMARY KEY, owner TEXT NOT NULL, origin TEXT NOT NULL, authenticated INTEGER NOT NULL,
      csrf TEXT NOT NULL, expires INTEGER NOT NULL, ceremony TEXT, challenge TEXT, cutoff INTEGER);
  `)
  const run=(sql,...args) => db.prepare(sql).run(...args).changes
  const get=(sql,...args) => db.prepare(sql).get(...args)
  const transaction = fn => {
    db.exec('BEGIN IMMEDIATE')
    try { const value = fn(); db.exec('COMMIT'); return value }
    catch(e) { db.exec('ROLLBACK'); throw e }
  }
  const credential = () => get('SELECT * FROM credential')
  const close = () => db.close()
  const lookup = (id, owner, origin) => id && get('SELECT * FROM sessions WHERE key=? AND owner=? AND origin=? AND expires>?',digest(id),owner,origin,Date.now())
  const end = session => run('DELETE FROM sessions WHERE key=?',session.key)
  const begin = (owner,origin,authenticated) => {
    const id=random(), key=digest(id), csrf=random(), ttl=authenticated ? 30*86400 : 600
    run('DELETE FROM sessions WHERE expires<=?',Date.now())
    run('INSERT INTO sessions(key,owner,origin,authenticated,csrf,expires) VALUES (?,?,?,?,?,?)',
      key,owner,origin,Number(authenticated),csrf,Date.now()+ttl*1000)
    return {id,csrf,ttl}
  }
  const enrol = () => transaction(() => {
    if (credential()) throw Error('An owner passkey already exists. Use the documented recovery procedure.')
    const code=random(18)
    run('INSERT OR REPLACE INTO enrollment VALUES(1,?,?)',digest(code),Date.now()+600_000)
    run('DELETE FROM sessions')
    return code
  })
  const revoke = () => transaction(() => {
    run('DELETE FROM enrollment'); run('DELETE FROM credential'); run('DELETE FROM sessions')
  })
  const challenge = (session, ceremony, challenge, code) => transaction(() => {
    if (ceremony === 'register') {
      if (typeof code !== 'string' || credential() ||
        !run('DELETE FROM enrollment WHERE codeHash=? AND expires>?',digest(code),Date.now())) return false
    }
    if (!run('UPDATE sessions SET ceremony=?, challenge=?, cutoff=? WHERE key=? AND expires>?',
      ceremony,challenge,Date.now()+120_000,session.key,Date.now())) throw Error('Missing session')
    return true
  })
  const take = (session,ceremony) => transaction(() => {
    const match=get('SELECT challenge FROM sessions WHERE key=? AND ceremony=? AND cutoff>? AND expires>?',session.key,ceremony,Date.now(),Date.now())
    run('UPDATE sessions SET ceremony=NULL, challenge=NULL, cutoff=NULL WHERE key=?',session.key)
    return match?.challenge
  })
  const finish = (session, ceremony, cred, newCounter) => transaction(() => {
    if (!lookupExisting(session)) return false
    if (ceremony === 'register') {
      if (credential()) return false
      run('INSERT INTO credential VALUES(1,?,?,?,?,?)',cred.id,cred.publicKey,cred.counter,session.owner,session.origin)
      run('DELETE FROM enrollment')
    } else if (!run('UPDATE credential SET counter=? WHERE id=? AND counter=? AND owner=? AND origin=?',
        newCounter,cred.id,cred.counter,session.owner,session.origin)) return false
    end(session)
    return begin(session.owner,session.origin,true)
  })
  const lookupExisting = session => get('SELECT 1 FROM sessions WHERE key=? AND expires>?',session.key,Date.now())
  return { close, credential, lookup, begin, end, enrol, revoke, challenge, take, finish }
}
