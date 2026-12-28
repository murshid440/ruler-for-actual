// Single-user installation. Drafts alone are persisted here, never responses,
// credentials or account balances. A non-extractable key reduces accidental
// disclosure at rest; it cannot protect against malicious same-origin script.
import { post } from './api';
import type { Draft } from './types';
const storeName = 'ruler-drafts';
type Local = { iv: Uint8Array<ArrayBuffer>; bytes: ArrayBuffer };
function dbOpen(): Promise<IDBDatabase> {
  return new Promise((ok, fail) => {
    const r = indexedDB.open(storeName, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('keys');
      r.result.createObjectStore('drafts');
    };
    r.onerror = () => fail(r.error);
    r.onsuccess = () => ok(r.result);
  });
}
function operation<T>(
  db: IDBDatabase,
  table: string,
  fn: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise((ok, fail) => {
    const tx = db.transaction(table, 'readwrite');
    const req = fn(tx.objectStore(table));
    tx.oncomplete = () => ok(req.result);
    tx.onabort = () => fail(tx.error);
  });
}
async function keyFor(db: IDBDatabase) {
  const current = () => operation<CryptoKey | undefined>(db, 'keys', (s) => s.get('key'));
  let key = await current();
  if (key) return key;
  const fresh = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
  try {
    await operation(db, 'keys', (s) => s.add(fresh, 'key'));
    return fresh;
  } catch (e) {
    key = await current();
    if (!key) throw e;
    return key;
  }
}
export async function hold(draft: Draft) {
  const db = await dbOpen();
  try {
    const key = await keyFor(db);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const bytes = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      new TextEncoder().encode(JSON.stringify(draft)),
    );
    await operation(db, 'drafts', (s) => s.add({ iv, bytes }, crypto.randomUUID()));
  } finally {
    db.close();
  }
}
export async function localCount() {
  const db = await dbOpen();
  try {
    return await operation(db, 'drafts', (s) => s.count());
  } finally {
    db.close();
  }
}
export async function uploadDrafts() {
  const db = await dbOpen();
  try {
    const ids = await operation(db, 'drafts', (s) => s.getAllKeys());
    if (!ids.length) return;
    const key = await keyFor(db);
    for (const id of ids) {
      const record = await operation<Local | undefined>(db, 'drafts', (s) => s.get(id));
      if (!record) continue;
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: record.iv }, key, record.bytes);
      await post('drafts', JSON.parse(new TextDecoder().decode(plain)));
      await operation(db, 'drafts', (s) => s.delete(id));
    }
  } finally {
    db.close();
  }
}
