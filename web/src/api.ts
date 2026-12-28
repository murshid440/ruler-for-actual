import type { Status } from './types';
let csrf = '';
export class ApiError extends Error {
  constructor(
    message: string,
    public code: string,
    public status: number,
  ) {
    super(message);
  }
}
async function request<T>(path: string, body?: unknown): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), body === undefined ? 16000 : 45000);
  let response: Response;
  try {
    response = await fetch(path, {
      credentials: 'same-origin',
      mode: 'cors',
      cache: 'no-store',
      redirect: 'error',
      signal: ctrl.signal,
      ...(body === undefined
        ? {}
        : {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-csrf-token': csrf },
            body: JSON.stringify(body),
          }),
    });
  } catch {
    throw new ApiError('No response from Ruler. Check your connection.', 'NETWORK', 0);
  } finally {
    clearTimeout(timer);
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    if (path.startsWith('/api/') && response.status === 401)
      window.dispatchEvent(new Event('sessionexpired'));
    throw new ApiError(
      data?.message ?? data?.error ?? 'Ruler did not return a valid response.',
      data?.code ?? data?.error ?? 'RESPONSE',
      response.status,
    );
  }
  return data;
}
export async function authStatus(): Promise<Status> {
  const data = await request<Status>('/auth/status');
  csrf = data.csrf;
  return data;
}
export async function authenticate(registered: boolean, code: string) {
  const { startAuthentication, startRegistration } = await import('@simplewebauthn/browser');
  const action = registered ? 'login' : 'register';
  const optionsJSON = await request<
    Parameters<typeof startAuthentication>[0]['optionsJSON'] &
      Parameters<typeof startRegistration>[0]['optionsJSON']
  >('/auth/' + action + '/options', registered ? {} : { code });
  const response = registered
    ? await startAuthentication({ optionsJSON })
    : await startRegistration({ optionsJSON });
  return request('/auth/' + action + '/verify', response);
}
export const logout = () => request('/auth/logout', {});
// The last answer for each read, kept in memory so a screen can show it at once and refresh behind it.
const memo = new Map<string, unknown>();
const url = (name: string, query: Record<string, string | number | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== '') p.set(k, String(v));
  return '/api/' + name + (p.size ? '?' + p : '');
};
export const peek = <T>(name: string, query: Record<string, string | number | undefined> = {}) =>
  memo.get(url(name, query)) as T | undefined;
export const get = async <T>(name: string, query: Record<string, string | number | undefined> = {}) => {
  const key = url(name, query);
  const data = await request<T>(key);
  memo.set(key, data);
  return data;
};
export const post = <T>(name: string, body: unknown) => request<T>('/api/' + name, body);
export const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Please try again.');
