import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export function settings(env) {
  if (!['demo','actual'].includes(env.WEB_MODE)) throw Error('Set WEB_MODE to actual or demo.')
  const demo = env.WEB_MODE === 'demo'
  const port = Number(env.PORT || '3000')
  const host = env.HOST || '127.0.0.1'
  if (!Number.isInteger(port) || port < 1 || port > 65535 ||
      !(host === '127.0.0.1' || (host === '0.0.0.0' && env.IN_PRIVATE_CONTAINER === '1'))) {
    throw Error('Use a loopback listener or a private container address.')
  }
  const url = new URL(env.PUBLIC_ORIGIN || (demo ? 'http://127.0.0.1:' + port : 'invalid:'))
  const owner = demo ? 'demo' : env.RULER_OWNER
  if (!owner || !/^[!-~]{1,254}$/.test(owner) || owner.includes(',')) throw Error('Set a single RULER_OWNER login.')
  if (url.origin !== (env.PUBLIC_ORIGIN || url.origin) ||
      (demo ? !['127.0.0.1','localhost'].includes(url.hostname) || url.protocol !== 'http:'
      : url.protocol !== 'https:' || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(url.hostname))) {
    throw Error('Set a bare HTTPS origin (demo: loopback HTTP only); omit the trailing slash.')
  }
  const ledger = new URL(env.LEDGER_URL || 'http://127.0.0.1:3001')
  if (!(ledger.origin === (env.LEDGER_URL || ledger.origin) && ledger.protocol === 'http:' &&
    (ledger.hostname === '127.0.0.1' || (env.IN_PRIVATE_CONTAINER === '1' && ledger.hostname === 'ledger')))) {
    throw Error('LEDGER_URL must be a private ledger origin.')
  }
  if (!/^[A-Za-z0-9_-]{32,256}$/.test(env.APP_TOKEN || '')) throw Error('Set a fresh, high-entropy APP_TOKEN.')
  if (['CONFIRM_TOKEN','PROPOSAL_TOKEN','ACTUAL_PASSWORD','ACTUAL_API_KEY','ACTUAL_ENCRYPTION_PASSWORD'].some(k => env[k])) {
    throw Error('Do not place ledger secrets in the web gateway environment.')
  }
  const reports = env.REPORTS_SOURCE || 'ledger'
  if (!['ledger','kit'].includes(reports) || (reports === 'kit' && demo)) throw Error('REPORTS_SOURCE is ledger, or kit in actual mode only.')
  const summary = env.SUMMARY_SOCKET || ''
  if (reports === 'kit' && !/^\/[\w./-]{1,200}\.sock$/.test(summary)) throw Error('REPORTS_SOURCE=kit needs SUMMARY_SOCKET, an absolute path ending in .sock.')
  const sock = (name) => {
    const v = env[name] || ''
    if (v && !/^\/[\w./-]{1,200}\.sock$/.test(v)) throw Error(name + ' must be an absolute path ending in .sock.')
    return v
  }
  const appSocket = sock('APP_SOCKET'), importSocket = sock('IMPORT_SOCKET')
  if ((appSocket || importSocket) && !(reports === 'kit' && appSocket && importSocket)) throw Error('APP_SOCKET and IMPORT_SOCKET are used together, with REPORTS_SOURCE=kit.')
  const hashes = (env.WIDGET_TOKEN_HASHES || '').split(',').map(x => x.trim()).filter(Boolean)
  if (hashes.some(h => !/^[a-f0-9]{64}$/.test(h))) throw Error('WIDGET_TOKEN_HASHES are comma separated sha256 hex values.')
  if (hashes.length && !(appSocket && env.QUICK_ACCOUNT)) throw Error('Widget tokens need the write sockets and QUICK_ACCOUNT.')
  const pots = env.POTS_SOCKET || ''
  if (pots && !/^\/[\w./-]{1,200}\.sock$/.test(pots)) throw Error('POTS_SOCKET must be an absolute path ending in .sock.')
  return {
    demo, reports, summary, app: appSocket, import: importSocket, widgetHashes: hashes, quickAccount: env.QUICK_ACCOUNT || '', pots, gift: (env.GIFT_ACCOUNTS || '').split(',').map(x => x.trim()).filter(Boolean), url, ledger, owner, port, host,
    data: resolve(env.DATA_DIR || './data'),
    web: resolve(env.WEB_DIST || fileURLToPath(new URL('../../web/dist', import.meta.url))),
    token: env.APP_TOKEN
  }
}
