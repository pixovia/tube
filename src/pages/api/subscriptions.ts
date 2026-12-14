import type { APIRoute } from 'astro';
import { getPTubeEnv } from '../../lib/ptubeServer';

function jsonRes(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export const POST: APIRoute = async ({ request, locals }) => {
  const env = getPTubeEnv(locals);
  const dbKey = env.supabaseServiceKey || env.supabaseAnonKey;
  const pauthKey = env.pauthServiceKey || env.pauthAnonKey;

  let body: any = {};
  try {
    body = await request.json();
  } catch {
    return jsonRes({ error: 'Invalid JSON body' }, 400);
  }

  const rawChannels: string[] = Array.isArray(body?.channels)
    ? body.channels.map((c: any) => String(c || '').trim()).filter(Boolean)
    : [];
  const age = Math.min(18, Math.max(3, parseInt(String(body?.age || '13'), 10) || 13));

  if (rawChannels.length === 0) {
    return jsonRes({ users: [], latestVideos: [], latestShorts: [] }, 200);
  }

  try {
    // Resolve channel profiles from PAuth view1 by id (and fallback by name for any legacy entries)
    const userMap: Record<string, any> = {};
    if (env.pauthUrl && pauthKey) {
      const inList = rawChannels.map((id) => `"${id.replace(/"/g, '')}"`).join(',');
      const pRes = await fetch(
        `${env.pauthUrl}/rest/v1/view1?select=id,name,username,avatar,official&id=in.(${encodeURIComponent(inList)})`,
        {
          headers: {
            apikey: pauthKey,
            Authorization: `Bearer ${pauthKey}`,
            Accept: 'application/json',
          },
        }
      );
      if (pRes.ok) {
        const profiles: any[] = await pRes.json();
        if (Array.isArray(profiles)) {
          for (const p of profiles) {
            userMap[p.id] = {
              id: p.id,
              name: p.name || p.username || 'Pixovia User',
              username: p.username || '',
              image: p.avatar || null,
              isOfficial: Boolean(p.official),
            };
          }
        }
      }
    }

    const resolvedIds = Object.keys(userMap);
    const queryIds = resolvedIds.length > 0 ? resolvedIds : rawChannels;

    let files: any[] = [];
    if (env.supabaseUrl && dbKey && queryIds.length > 0) {
      const idList = queryIds.map((id) => `"${id.replace(/"/g, '')}"`).join(',');
      const fRes = await fetch(
        `${env.supabaseUrl}/rest/v1/File?select=id,title,thumbnail,views,duration,is_shortz,tube,userId,createdAt,age&userId=in.(${encodeURIComponent(idList)})&tube=eq.true&age=lte.${age}&order=createdAt.desc&limit=80`,
        {
          headers: {
            apikey: dbKey,
            Authorization: `Bearer ${dbKey}`,
            Accept: 'application/json',
          },
        }
      );
      if (fRes.ok) {
        const rows: any[] = await fRes.json();
        if (Array.isArray(rows)) files = rows;
      }
    }

    const attachUser = (f: any) => ({
      ...f,
      User: f.userId ? userMap[f.userId] || { id: f.userId, name: 'Pixovia User', image: null } : null,
    });

    const enriched = files.map(attachUser);
    const latestVideos = enriched.filter((f) => !f.is_shortz);
    const latestShorts = enriched.filter((f) => Boolean(f.is_shortz));

    const users = rawChannels
      .map((id) => userMap[id] || { id, name: id, username: '', image: null, isOfficial: false })
      .filter(Boolean);

    return jsonRes({ users, latestVideos, latestShorts }, 200);
  } catch (err: any) {
    return jsonRes({ error: err?.message || 'Failed to load subscriptions' }, 500);
  }
};
