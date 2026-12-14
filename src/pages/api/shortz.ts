import type { APIRoute } from 'astro';
import { attachPAuthProfiles, getPTubeEnv } from '../../lib/ptubeServer';

function jsonRes(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export const GET: APIRoute = async ({ url, locals }) => {
  const env = getPTubeEnv(locals);
  const dbKey = env.supabaseServiceKey || env.supabaseAnonKey;
  if (!env.supabaseUrl || !dbKey) {
    return jsonRes({ shorts: [] }, 200);
  }

  const targetId = url.searchParams.get('id')?.trim() || '';
  const age = Math.min(18, Math.max(3, parseInt(url.searchParams.get('age') || '13', 10) || 13));
  const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
  const limit = 10;
  const offset = (page - 1) * limit;

  const headers = { apikey: dbKey, Authorization: `Bearer ${dbKey}`, Accept: 'application/json' };
  const cols = 'id,title,description,url,thumbnail,views,duration,is_shortz,tube,userId,createdAt,age,likeCount,dislikeCount';

  try {
    let targetItem: any = null;
    if (targetId && page === 1) {
      const tRes = await fetch(
        `${env.supabaseUrl}/rest/v1/File?select=${cols}&id=eq.${encodeURIComponent(targetId)}&limit=1`,
        { headers }
      );
      const tRows: any = tRes.ok ? await tRes.json() : [];
      if (Array.isArray(tRows) && tRows[0]) {
        if (!tRows[0].is_shortz) {
          return jsonRes({ redirect: `/watch?v=${encodeURIComponent(tRows[0].id)}` }, 200);
        }
        targetItem = tRows[0];
      }
    }

    const sRes = await fetch(
      `${env.supabaseUrl}/rest/v1/File?select=${cols}&is_shortz=eq.true&tube=eq.true&age=lte.${age}&order=createdAt.desc&limit=${limit}&offset=${offset}`,
      { headers }
    );
    const sRows: any = sRes.ok ? await sRes.json() : [];
    const list: any[] = Array.isArray(sRows) ? sRows : [];

    const combined: any[] = [];
    if (targetItem) combined.push(targetItem);
    for (const s of list) {
      if (!combined.some((x) => x.id === s.id)) combined.push(s);
    }

    const enriched = await attachPAuthProfiles(env, combined, 'userId');
    return jsonRes({ shorts: enriched }, 200);
  } catch {
    return jsonRes({ shorts: [] }, 200);
  }
};
