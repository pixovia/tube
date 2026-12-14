import type { APIRoute } from 'astro';
import { attachPAuthProfiles, getPTubeEnv } from '../../lib/ptubeServer';

function jsonRes(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function verifyBearerPAuth(
  request: Request,
  env: ReturnType<typeof getPTubeEnv>
): Promise<string | null> {
  const authHeader = request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;

  const key = env.supabaseAnonKey || env.supabaseServiceKey;
  if (!env.supabaseUrl || !key) return null;

  try {
    const res = await fetch(`${env.supabaseUrl}/auth/v1/user`, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) return null;
    const user: any = await res.json();
    const pauthId = user?.user_metadata?.sub || user?.user_metadata?.pauth_id || user?.id;
    return pauthId ? String(pauthId) : null;
  } catch {
    return null;
  }
}

export const GET: APIRoute = async ({ request, url, locals }) => {
  const env = getPTubeEnv(locals);
  const pauthId = await verifyBearerPAuth(request, env);
  if (!pauthId) {
    return jsonRes({ error: 'Unauthorized' }, 401);
  }

  const fileId = url.searchParams.get('id');
  if (!fileId) {
    return jsonRes({ error: 'File ID is required' }, 400);
  }

  const dbKey = env.supabaseServiceKey || env.supabaseAnonKey;
  if (!env.supabaseUrl || !dbKey) {
    return jsonRes({ error: 'Database not configured' }, 500);
  }

  try {
    const res = await fetch(
      `${env.supabaseUrl}/rest/v1/Comment?fileId=eq.${encodeURIComponent(fileId)}&order=created_at.asc&limit=200`,
      {
        headers: {
          apikey: dbKey,
          Authorization: `Bearer ${dbKey}`,
        },
      }
    );
    if (!res.ok) {
      return jsonRes({ error: 'Failed to load comments' }, 500);
    }
    const rows: any[] = await res.json();
    const enriched = await attachPAuthProfiles(env, Array.isArray(rows) ? rows : [], 'userId');
    const withUsers = enriched.map((row: any) => {
      const u = row.User || row.user || null;
      return {
        ...row,
        user: u
          ? {
              id: u.id,
              name: u.name || u.username || 'Pixovia User',
              username: u.username || '',
              avatar: u.avatar || u.image || null,
              isOfficial: Boolean(u.isOfficial ?? u.official),
            }
          : null,
      };
    });
    return jsonRes({ comments: withUsers }, 200);
  } catch (err: any) {
    return jsonRes({ error: err?.message || 'Failed to load comments' }, 500);
  }
};
