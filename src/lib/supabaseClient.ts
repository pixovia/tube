import { createClient as createSupabaseClient } from '@supabase/supabase-js';

function getCookieDomainAttr(): string {
  if (typeof window === 'undefined') return '';
  const host = window.location.hostname.toLowerCase();
  if (host.endsWith('.pixovia.workers.dev') || host === 'pixovia.workers.dev') {
    return '; domain=.pixovia.workers.dev; Secure';
  }
  if (window.location.protocol === 'https:') {
    return '; Secure';
  }
  return '';
}

function getRawCookie(name: string): string | null {
  const encodedName = encodeURIComponent(name) + '=';
  for (let cookie of document.cookie.split(';')) {
    cookie = cookie.trim();
    if (cookie.startsWith(encodedName)) {
      return decodeURIComponent(cookie.substring(encodedName.length));
    }
  }
  return null;
}

function setRawCookie(name: string, value: string): void {
  const maxAge = 60 * 60 * 24 * 365;
  const domainAttr = getCookieDomainAttr();
  document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(value)}; path=/; max-age=${maxAge}; SameSite=Lax${domainAttr}`;
}

function deleteRawCookie(name: string): void {
  const domainAttr = getCookieDomainAttr();
  document.cookie = `${encodeURIComponent(name)}=; path=/; max-age=0; SameSite=Lax${domainAttr}`;
  if (domainAttr) {
    document.cookie = `${encodeURIComponent(name)}=; path=/; max-age=0; SameSite=Lax`;
  }
}

export const cookieStorage = {
  getItem: (key: string): string | null => {
    if (typeof document === 'undefined') return null;
    let value = '';
    let i = 0;
    while (true) {
      const chunk = getRawCookie(`${key}.${i}`);
      if (chunk === null) break;
      value += chunk;
      i++;
    }
    return value || getRawCookie(key);
  },
  setItem: (key: string, value: string): void => {
    if (typeof document === 'undefined') return;
    cookieStorage.removeItem(key);
    const CHUNK_SIZE = 3000;
    if (value.length > CHUNK_SIZE) {
      let offset = 0;
      let i = 0;
      while (offset < value.length) {
        setRawCookie(`${key}.${i}`, value.slice(offset, offset + CHUNK_SIZE));
        offset += CHUNK_SIZE;
        i++;
      }
    } else {
      setRawCookie(key, value);
    }
  },
  removeItem: (key: string): void => {
    if (typeof document === 'undefined') return;
    let i = 0;
    while (true) {
      const chunkName = `${key}.${i}`;
      if (getRawCookie(chunkName) === null) break;
      deleteRawCookie(chunkName);
      i++;
    }
    deleteRawCookie(key);
  },
};

let client: ReturnType<typeof createSupabaseClient> | null = null;

export function getPTubeAuthClient() {
  if (client) return client;
  const env = typeof window !== 'undefined' ? ((window as any).__PTUBE_ENV__ || {}) : {};
  const url = env.supabaseUrl || 'https://lqcyfkccpjogspkshlwd.supabase.co';
  const key = env.supabaseAnonKey || '';
  if (!url || !key) return null;

  client = createSupabaseClient(url, key, {
    auth: {
      storageKey: 'LIBRARY_AUTH_TOKEN',
      storage: cookieStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  return client;
}

export async function signInWithPAuth() {
  const sb = getPTubeAuthClient();
  if (!sb) return;
  try {
    sessionStorage.setItem('auth_redirect_next', window.location.pathname + window.location.search);
  } catch {}
  await sb.auth.signInWithOAuth({
    provider: 'custom:pauth' as any,
    options: {
      redirectTo: `${window.location.origin}/auth/callback`,
      scopes: 'openid email profile',
      queryParams: {
        platform: 'ptube',
      },
    },
  });
}
