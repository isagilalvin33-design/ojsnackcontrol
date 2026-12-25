import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const DEFAULT_SUPABASE_URL = 'https://ykljyavzmesxsevgtzuc.supabase.co';
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_SHjHcHEdO0k8xuUoHLvXDA_wbHYyhfo';

export function getSupabaseCredentials(): { url: string; anonKey: string; isConfigured: boolean } {
  const url = (import.meta.env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL).trim();
  const anonKey = (
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    import.meta.env.VITE_SUPABASE_ANON_KEY ||
    DEFAULT_SUPABASE_PUBLISHABLE_KEY
  ).trim();

  return {
    url,
    anonKey,
    isConfigured: url.startsWith('https://') && Boolean(anonKey),
  };
}

let cachedClient: SupabaseClient | null = null;
let lastClientKey = '';

export function getSupabaseClient(): SupabaseClient | null {
  const { url, anonKey, isConfigured } = getSupabaseCredentials();
  if (!isConfigured) return null;

  const clientKey = `${url}:${anonKey}`;
  if (cachedClient && lastClientKey === clientKey) return cachedClient;

  try {
    cachedClient = createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
    lastClientKey = clientKey;
    return cachedClient;
  } catch (error) {
    console.error('Failed to initialize Supabase client:', error);
    return null;
  }
}

export async function testSupabaseConnection(
  url: string,
  publishableKey: string
): Promise<{ ok: boolean; message: string }> {
  try {
    const response = await fetch(`${url.trim().replace(/\/+$/, '')}/auth/v1/health`, {
      headers: { apikey: publishableKey.trim() },
    });
    if (!response.ok) {
      return { ok: false, message: `Supabase returned HTTP ${response.status} while checking Auth.` };
    }
    return {
      ok: true,
      message: 'Supabase Auth is reachable. Sign in with an active, verified staff account to verify database access.',
    };
  } catch (error) {
    if (error instanceof TypeError && error.message.toLowerCase().includes('fetch')) {
      return {
        ok: false,
        message: 'Could not reach Supabase. Check the project URL and network connection.',
      };
    }
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'Connection failed. Verify the project URL and publishable key.',
    };
  }
}
