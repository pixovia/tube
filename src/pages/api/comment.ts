import type { APIRoute } from 'astro';
import { fetchPAuthProfile, getPTubeEnv } from '../../lib/ptubeServer';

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

async function verifyBearerPAuth(
  request: Request,
  env: ReturnType<typeof getPTubeEnv>
): Promise<{ pauthId: string; userId: string } | null> {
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
    if (!pauthId) return null;
    return { pauthId: String(pauthId), userId: String(user?.id || pauthId) };
  } catch {
    return null;
  }
}

export const POST: APIRoute = async ({ request, locals }) => {
  const env = getPTubeEnv(locals);
  const auth = await verifyBearerPAuth(request, env);
  if (!auth) {
    return jsonRes({ error: 'Unauthorized' }, 401);
  }

  const dbKey = env.supabaseServiceKey || env.supabaseAnonKey;
  if (!env.supabaseUrl || !dbKey) {
    return jsonRes({ error: 'Database not configured' }, 500);
  }

  let body: any = {};
  try {
    body = await request.json();
  } catch {
    return jsonRes({ error: 'Invalid JSON body' }, 400);
  }

  const headers = {
    apikey: dbKey,
    Authorization: `Bearer ${dbKey}`,
    'Content-Type': 'application/json',
  };

  // 1. Like a comment
  if (body?.action === 'like' && body?.commentId) {
    const commentId = String(body.commentId);
    const getRes = await fetch(
      `${env.supabaseUrl}/rest/v1/Comment?id=eq.${encodeURIComponent(commentId)}&select=id,like`,
      { headers }
    );
    const rows: any[] = getRes.ok ? await getRes.json() : [];
    if (!rows.length) {
      return jsonRes({ error: 'Comment not found' }, 404);
    }

    const nextLikes = (Number(rows[0].like) || 0) + 1;
    await fetch(
      `${env.supabaseUrl}/rest/v1/Comment?id=eq.${encodeURIComponent(commentId)}`,
      {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ like: nextLikes }),
      }
    );
    return jsonRes({ like: nextLikes }, 200);
  }

  // 2. Create comment or reply
  const fileId = body?.fileId ? String(body.fileId) : '';
  const content = typeof body?.content === 'string' ? body.content.trim() : '';
  const image = typeof body?.image === 'string' && body.image ? body.image : null;
  const gif = typeof body?.gif === 'string' && body.gif ? body.gif : null;
  const parentCommentId = body?.commentId ? String(body.commentId) : null;

  if (!fileId || (!content && !image && !gif)) {
    return jsonRes({ error: 'File ID and content (text, image, or GIF) are required' }, 400);
  }

  const insertPayload = {
    id: crypto.randomUUID(),
    fileId,
    userId: auth.pauthId,
    content: content || '',
    image,
    gif,
    commentId: parentCommentId,
    like: 0,
  };

  const insertRes = await fetch(`${env.supabaseUrl}/rest/v1/Comment`, {
    method: 'POST',
    headers: {
      ...headers,
      Prefer: 'return=representation',
    },
    body: JSON.stringify(insertPayload),
  });

  if (!insertRes.ok) {
    const errText = await insertRes.text();
    return jsonRes({ error: errText || 'Failed to create comment' }, 500);
  }

  const insertedRows: any[] = await insertRes.json();
  const inserted = insertedRows[0] || insertPayload;
  const profile = await fetchPAuthProfile(env, auth.pauthId);
  const user = profile
    ? {
        id: profile.id,
        name: profile.name || profile.username || 'Pixovia User',
        username: profile.username || '',
        avatar: profile.avatar || profile.image || null,
        isOfficial: Boolean(profile.isOfficial ?? profile.official),
      }
    : null;

  return jsonRes({ comment: { ...inserted, user } }, 201);
};

export const DELETE: APIRoute = async ({ request, url, locals }) => {
  const env = getPTubeEnv(locals);
  const auth = await verifyBearerPAuth(request, env);
  if (!auth) {
    return jsonRes({ error: 'Unauthorized' }, 401);
  }

  const commentId = url.searchParams.get('id');
  if (!commentId) {
    return jsonRes({ error: 'Comment ID is required' }, 400);
  }

  const dbKey = env.supabaseServiceKey || env.supabaseAnonKey;
  if (!env.supabaseUrl || !dbKey) {
    return jsonRes({ error: 'Database not configured' }, 500);
  }

  const headers = {
    apikey: dbKey,
    Authorization: `Bearer ${dbKey}`,
  };

  const getRes = await fetch(
    `${env.supabaseUrl}/rest/v1/Comment?id=eq.${encodeURIComponent(commentId)}&select=id,userId,fileId`,
    { headers }
  );
  const rows: any[] = getRes.ok ? await getRes.json() : [];
  const existing = rows[0];
  if (!existing) {
    return jsonRes({ error: 'Comment not found' }, 404);
  }

  let isVideoAuthor = false;
  if (existing.fileId) {
    const fileRes = await fetch(
      `${env.supabaseUrl}/rest/v1/File?id=eq.${encodeURIComponent(existing.fileId)}&select=id,userId`,
      { headers }
    );
    const fileRows: any[] = fileRes.ok ? await fileRes.json() : [];
    const fileOwnerId = fileRows[0]?.userId;
    if (fileOwnerId && (fileOwnerId === auth.pauthId || fileOwnerId === auth.userId)) {
      isVideoAuthor = true;
    }
  }

  const isCommentOwner = existing.userId === auth.pauthId || existing.userId === auth.userId;
  if (!isCommentOwner && !isVideoAuthor) {
    return jsonRes({ error: 'Forbidden' }, 403);
  }

  await fetch(`${env.supabaseUrl}/rest/v1/Comment?commentId=eq.${encodeURIComponent(commentId)}`, {
    method: 'DELETE',
    headers,
  });
  await fetch(`${env.supabaseUrl}/rest/v1/Comment?id=eq.${encodeURIComponent(commentId)}`, {
    method: 'DELETE',
    headers,
  });

  return jsonRes({ success: true }, 200);
};
