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
      headers: { apikey: key, Authorization: `Bearer ${token}` },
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
    return jsonRes({ videos: [] }, 401);
  }

  const dbKey = env.supabaseServiceKey || env.supabaseAnonKey;
  if (!env.supabaseUrl || !dbKey) {
    return jsonRes({ videos: [] }, 500);
  }

  const age = Math.min(18, Math.max(3, parseInt(url.searchParams.get('age') || '13', 10) || 13));
  const headers = { apikey: dbKey, Authorization: `Bearer ${dbKey}`, Accept: 'application/json' };

  try {
    const likeRes = await fetch(
      `${env.supabaseUrl}/rest/v1/Like?select=fileId&userId=eq.${encodeURIComponent(pauthId)}&type=eq.like&order=createdAt.desc&limit=100`,
      { headers }
    );
    const likes: any = likeRes.ok ? await likeRes.json() : [];
    const fileIds: string[] = Array.isArray(likes) ? likes.map((l: any) => l.fileId).filter(Boolean) : [];
    if (!fileIds.length) {
      return jsonRes({ videos: [] }, 200);
    }

    const inFiles = fileIds.map((id) => `"${String(id).replace(/"/g, '')}"`).join(',');
    const fileRes = await fetch(
      `${env.supabaseUrl}/rest/v1/File?select=id,title,thumbnail,views,duration,is_shortz,tube,userId,createdAt,age&id=in.(${encodeURIComponent(inFiles)})&age=lte.${age}&tube=eq.true`,
      { headers }
    );
    const rawFiles: any = fileRes.ok ? await fileRes.json() : [];
    const enriched = Array.isArray(rawFiles) ? await attachPAuthProfiles(env, rawFiles, 'userId') : [];
    const map = new Map(enriched.map((f: any) => [f.id, f]));
    const ordered = fileIds.map((id) => map.get(id)).filter(Boolean);

    return jsonRes({ videos: ordered }, 200);
  } catch {
    return jsonRes({ videos: [] }, 500);
  }
};
