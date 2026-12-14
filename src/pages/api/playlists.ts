import type { APIRoute } from 'astro';
import { attachAlbumThumbnails, attachPAuthProfiles, getPTubeEnv } from '../../lib/ptubeServer';

function jsonRes(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export const POST: APIRoute = async ({ request, locals }) => {
  const env = getPTubeEnv(locals);
  const dbKey = env.supabaseServiceKey || env.supabaseAnonKey;
  if (!env.supabaseUrl || !dbKey) {
    return jsonRes({ playlists: [], videos: [] }, 200);
  }

  let body: any = {};
  try {
    body = await request.json();
  } catch {
    return jsonRes({ error: 'Invalid JSON body' }, 400);
  }

  const albumIds: string[] = Array.isArray(body?.ids)
    ? body.ids.map((id: any) => String(id || '').trim()).filter(Boolean)
    : [];
  const videoIds: string[] = Array.isArray(body?.videoIds)
    ? body.videoIds.map((id: any) => String(id || '').trim()).filter(Boolean)
    : [];
  const age = Math.min(18, Math.max(3, parseInt(String(body?.age || '13'), 10) || 13));

  const headers = { apikey: dbKey, Authorization: `Bearer ${dbKey}`, Accept: 'application/json' };

  try {
    let playlists: any[] = [];
    if (albumIds.length > 0) {
      const inAlbums = albumIds.map((id) => `"${id.replace(/"/g, '')}"`).join(',');
      const aRes = await fetch(
        `${env.supabaseUrl}/rest/v1/Album?select=id,name,fileCount,userId,createdAt&id=in.(${encodeURIComponent(inAlbums)})`,
        { headers }
      );
      const rawAlbums: any = aRes.ok ? await aRes.json() : [];
      if (Array.isArray(rawAlbums) && rawAlbums.length > 0) {
        const withThumbs = await attachAlbumThumbnails(env, rawAlbums);
        playlists = await attachPAuthProfiles(env, withThumbs, 'userId');
      }
    }

    let videos: any[] = [];
    if (videoIds.length > 0) {
      const inVideos = videoIds.map((id) => `"${id.replace(/"/g, '')}"`).join(',');
      const fRes = await fetch(
        `${env.supabaseUrl}/rest/v1/File?select=id,title,thumbnail,views,duration,is_shortz,tube,userId,createdAt,age&id=in.(${encodeURIComponent(inVideos)})&age=lte.${age}&tube=eq.true`,
        { headers }
      );
      const rawFiles: any = fRes.ok ? await fRes.json() : [];
      if (Array.isArray(rawFiles) && rawFiles.length > 0) {
        const enriched = await attachPAuthProfiles(env, rawFiles, 'userId');
        const map = new Map(enriched.map((f: any) => [f.id, f]));
        videos = videoIds.map((id) => map.get(id)).filter(Boolean);
      }
    }

    return jsonRes({ playlists, videos }, 200);
  } catch (err: any) {
    return jsonRes({ error: err?.message || 'Failed to load playlists' }, 500);
  }
};
