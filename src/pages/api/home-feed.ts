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

export const POST: APIRoute = async ({ request, locals }) => {
  const env = getPTubeEnv(locals);
  const pauthId = await verifyBearerPAuth(request, env);
  if (!pauthId) {
    return jsonRes({ error: 'Sign in required' }, 401);
  }

  const dbKey = env.supabaseServiceKey || env.supabaseAnonKey;
  if (!env.supabaseUrl || !dbKey) {
    return jsonRes({ error: 'Database not configured' }, 500);
  }

  let body: any = {};
  try {
    body = await request.json();
  } catch {}

  const topKeyword = String(body?.topKeyword || '').trim();
  const channels: string[] = Array.isArray(body?.channels)
    ? body.channels.map((c: any) => String(c || '').trim()).filter(Boolean)
    : [];
  const age = Math.min(18, Math.max(3, parseInt(String(body?.age || '13'), 10) || 13));
  const tag = String(body?.tag || 'All').trim();
  const page = Math.max(1, parseInt(String(body?.page || '1'), 10) || 1);
  const offset = (page - 1) * 20;

  const headers = { apikey: dbKey, Authorization: `Bearer ${dbKey}`, Accept: 'application/json' };
  const cols = 'id,title,thumbnail,views,duration,is_shortz,tube,userId,createdAt,age';

  const queryFiles = async (extra: string): Promise<any[]> => {
    try {
      const r = await fetch(
        `${env.supabaseUrl}/rest/v1/File?select=${cols}&tube=eq.true&age=lte.${age}&${extra}`,
        { headers }
      );
      if (!r.ok) return [];
      const rows: any = await r.json();
      return Array.isArray(rows) ? rows : [];
    } catch {
      return [];
    }
  };

  try {
    const kwFilter = topKeyword ? `title=ilike.*${encodeURIComponent(topKeyword)}*&` : '';
    const subFilter =
      channels.length > 0
        ? `userId=in.(${encodeURIComponent(channels.map((id) => `"${id.replace(/"/g, '')}"`).join(','))})&`
        : '';
    const feedOrder = tag === 'Recently uploaded' ? 'createdAt.desc' : 'views.desc,createdAt.desc';

    const [
      kwShorts,
      kwVideos,
      fallbackAll,
      subFiles,
      exploreAll,
    ] = await Promise.all([
      topKeyword ? queryFiles(`${kwFilter}is_shortz=eq.true&order=views.desc,createdAt.desc&limit=2`) : Promise.resolve([]),
      topKeyword ? queryFiles(`${kwFilter}is_shortz=not.is.true&order=views.desc,createdAt.desc&limit=1`) : Promise.resolve([]),
      queryFiles(`order=views.desc,createdAt.desc&limit=30`),
      subFilter ? queryFiles(`${subFilter}order=createdAt.desc&limit=8`) : Promise.resolve([]),
      queryFiles(`order=${feedOrder}&limit=30&offset=${offset}`),
    ]);

    const fallbackShorts = fallbackAll.filter((f) => Boolean(f.is_shortz));
    const fallbackVideos = fallbackAll.filter((f) => !f.is_shortz);
    const exploreVideos = exploreAll.filter((f) => !f.is_shortz).slice(0, 20);
    const exploreShorts = exploreAll.filter((f) => Boolean(f.is_shortz)).slice(0, 10);

    // Build For You: exactly 2 shortz + 1 long video
    const forYouShorts: any[] = [...kwShorts];
    for (const s of fallbackShorts) {
      if (forYouShorts.length >= 2) break;
      if (!forYouShorts.some((x) => x.id === s.id)) forYouShorts.push(s);
    }
    const forYouVideo: any | null = kwVideos[0] || fallbackVideos[0] || null;

    const allToEnrich = [
      ...forYouShorts.slice(0, 2),
      ...(forYouVideo ? [forYouVideo] : []),
      ...subFiles,
      ...exploreVideos,
      ...exploreShorts,
    ];
    const enriched = await attachPAuthProfiles(env, allToEnrich, 'userId');

    let idx = 0;
    const fyShortsCount = Math.min(2, forYouShorts.length);
    const fyShortsOut = enriched.slice(idx, idx + fyShortsCount);
    idx += fyShortsCount;

    const fyVideoOut = forYouVideo ? enriched[idx++] : null;
    const subsOut = enriched.slice(idx, idx + subFiles.length);
    idx += subFiles.length;
    const expVideosOut = enriched.slice(idx, idx + exploreVideos.length);
    idx += exploreVideos.length;
    const expShortsOut = enriched.slice(idx, idx + exploreShorts.length);

    return jsonRes(
      {
        topKeyword,
        forYou: {
          shorts: fyShortsOut,
          video: fyVideoOut,
        },
        subscriptions: subsOut,
        videos: expVideosOut,
        shorts: expShortsOut,
      },
      200
    );
  } catch (err: any) {
    return jsonRes({ error: err?.message || 'Failed to load home feed' }, 500);
  }
};
