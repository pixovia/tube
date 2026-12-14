import type { APIRoute } from 'astro';
import { getPTubeEnv } from '../../lib/ptubeServer';

function generateCuid(): string {
  const ts = Date.now().toString(36);
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  return `c${ts}${rand}`;
}

function jsonRes(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function verifyBearerPAuth(request: Request, env: ReturnType<typeof getPTubeEnv>): Promise<string | null> {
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
    return jsonRes({ error: 'Please sign in to like or dislike videos.' }, 401);
  }

  const fileId = url.searchParams.get('id')?.trim();
  if (!fileId) return jsonRes({ error: 'Missing file id' }, 400);

  const libKey = env.supabaseServiceKey || env.supabaseAnonKey;
  const res = await fetch(
    `${env.supabaseUrl}/rest/v1/Like?select=type&fileId=eq.${encodeURIComponent(fileId)}&userId=eq.${encodeURIComponent(pauthId)}&limit=1`,
    { headers: { apikey: libKey, Authorization: `Bearer ${libKey}`, Accept: 'application/json' } }
  );
  const rows: any = res.ok ? await res.json() : [];
  return jsonRes({ action: rows[0]?.type || 'none' }, 200);
};

export const POST: APIRoute = async ({ request, locals }) => {
  const env = getPTubeEnv(locals);
  const pauthId = await verifyBearerPAuth(request, env);
  if (!pauthId) {
    return jsonRes({ error: 'Please sign in to like or dislike videos.' }, 401);
  }

  try {
    const body: any = await request.json();
    const fileId = String(body?.fileId || '').trim();
    const action = String(body?.action || 'none').trim();
    if (!fileId || !['like', 'dislike', 'none'].includes(action)) {
      return jsonRes({ error: 'Invalid fileId or action' }, 400);
    }

    const libKey = env.supabaseServiceKey || env.supabaseAnonKey;
    const headers = {
      apikey: libKey,
      Authorization: `Bearer ${libKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };

    const exRes = await fetch(
      `${env.supabaseUrl}/rest/v1/Like?select=id,type&fileId=eq.${encodeURIComponent(fileId)}&userId=eq.${encodeURIComponent(pauthId)}&limit=1`,
      { headers }
    );
    const exRows: any = exRes.ok ? await exRes.json() : [];
    const existing = exRows[0] || null;

    if (action === 'none') {
      if (existing) {
        const delRes = await fetch(`${env.supabaseUrl}/rest/v1/Like?id=eq.${encodeURIComponent(existing.id)}`, {
          method: 'DELETE',
          headers,
        });
        if (!delRes.ok) {
          return jsonRes({ error: 'Failed to remove vote' }, 500);
        }
      }
    } else if (existing) {
      const patchRes = await fetch(`${env.supabaseUrl}/rest/v1/Like?id=eq.${encodeURIComponent(existing.id)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ type: action }),
      });
      if (!patchRes.ok) {
        return jsonRes({ error: 'Failed to update vote' }, 500);
      }
    } else {
      const postRes = await fetch(`${env.supabaseUrl}/rest/v1/Like`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          id: generateCuid(),
          fileId,
          userId: pauthId,
          type: action,
          createdAt: new Date().toISOString(),
        }),
      });
      if (!postRes.ok) {
        const errText = await postRes.text();
        return jsonRes({ error: errText || 'Failed to save vote' }, 500);
      }
    }

    const allVotesRes = await fetch(
      `${env.supabaseUrl}/rest/v1/Like?select=type&fileId=eq.${encodeURIComponent(fileId)}`,
      { headers }
    );
    const allVotes: any[] = allVotesRes.ok ? await allVotesRes.json() : [];
    const likeCount = Array.isArray(allVotes) ? allVotes.filter((v) => v.type === 'like').length : 0;
    const dislikeCount = Array.isArray(allVotes) ? allVotes.filter((v) => v.type === 'dislike').length : 0;

    await fetch(`${env.supabaseUrl}/rest/v1/File?id=eq.${encodeURIComponent(fileId)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ likeCount, dislikeCount }),
    });

    return jsonRes({ action, likeCount, dislikeCount }, 200);
  } catch (err: any) {
    return jsonRes({ error: err?.message || 'Failed to update vote' }, 500);
  }
};
