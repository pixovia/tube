import type { APIRoute } from 'astro';
import { getPTubeEnv } from '../lib/ptubeServer';

const PER_PAGE = 500;

function escXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export const GET: APIRoute = async ({ params, locals, url }) => {
  const slug = String(params.slug || '');
  const match = slug.match(/^(videos|playlist)(\d+)\.xml$/i);
  if (!match) {
    return new Response('Not Found', { status: 404 });
  }

  const kind = match[1].toLowerCase();
  const page = Math.max(parseInt(match[2], 10) || 1, 1);
  const from = (page - 1) * PER_PAGE;
  const to = from + PER_PAGE - 1;

  const siteOrigin = url.origin.replace(/\/$/, '');
  const env = getPTubeEnv(locals);
  const dbKey = env.supabaseServiceKey || env.supabaseAnonKey;
  const headers = {
    apikey: dbKey,
    Authorization: `Bearer ${dbKey}`,
    Accept: 'application/json',
    Range: `${from}-${to}`,
  };

  if (kind === 'videos') {
    let videos: any[] = [];
    if (env.supabaseUrl && dbKey) {
      try {
        const res = await fetch(
          `${env.supabaseUrl}/rest/v1/File?select=id,title,description,thumbnail,fileType,views,likeCount,dislikeCount,createdAt,is_live,is_shortz,duration&tube=eq.true&age=lte.13&order=createdAt.desc`,
          { headers }
        );
        if (res.ok) {
          const rows = await res.json();
          if (Array.isArray(rows)) videos = rows;
        }
      } catch {}
    }

    const urls = videos
      .map((f: any) => {
        const lastmod = f.createdAt ? new Date(f.createdAt).toISOString() : new Date().toISOString();
        const title = escXml(f.title || 'Untitled Video');
        const likes = Number(f.likeCount || 0);
        const dislikes = Number(f.dislikeCount || 0);
        const views = Number(f.views || 0);
        const totalVotes = likes + dislikes;
        const rating = totalVotes > 0 ? ((likes / totalVotes) * 5).toFixed(1) : '5.0';
        const rawDesc = String(f.description || '').trim();
        const desc = escXml(
          rawDesc
            ? `${rawDesc.slice(0, 180)} | ${views} views, ${likes} likes`
            : `${f.title || 'Video'} on PTube - ${views} views, ${likes} likes`
        );

        const locPath = f.is_shortz
          ? `/shortz/${escXml(f.id)}`
          : `/watch?v=${escXml(f.id)}`;

        let mediaTags = '';
        if (f.thumbnail) {
          const rawThumb = String(f.thumbnail).startsWith('http')
            ? String(f.thumbnail)
            : `${siteOrigin}${String(f.thumbnail).startsWith('/') ? '' : '/'}${String(f.thumbnail)}`;
          const thumb = escXml(rawThumb);

          mediaTags += `\n    <image:image>\n      <image:loc>${thumb}</image:loc>\n      <image:title>${title}</image:title>\n      <image:caption>${desc}</image:caption>\n    </image:image>`;

          const durTag =
            f.duration && Number(f.duration) > 0
              ? `\n      <video:duration>${Math.round(Number(f.duration))}</video:duration>`
              : '';

          mediaTags += `\n    <video:video>\n      <video:thumbnail_loc>${thumb}</video:thumbnail_loc>\n      <video:title>${title}</video:title>\n      <video:description>${desc}</video:description>\n      <video:view_count>${views}</video:view_count>\n      <video:rating>${rating}</video:rating>\n      <video:publication_date>${lastmod}</video:publication_date>${durTag}\n    </video:video>`;
        }

        return `  <url>\n    <loc>${siteOrigin}${locPath}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>${mediaTags}\n  </url>`;
      })
      .join('\n');

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"
        xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">
${urls}
</urlset>`;

    return new Response(xml, {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=1800',
      },
    });
  }

  // playlistN.xml
  let albums: any[] = [];
  if (env.supabaseUrl && dbKey) {
    try {
      const res = await fetch(
        `${env.supabaseUrl}/rest/v1/Album?select=id,createdAt&order=createdAt.desc`,
        { headers }
      );
      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows)) albums = rows;
      }
    } catch {}
  }

  const urls: string[] = [];
  if (page === 1) {
    urls.push(
      `  <url>\n    <loc>${siteOrigin}/playlist</loc>\n    <changefreq>daily</changefreq>\n    <priority>0.8</priority>\n  </url>`
    );
  }

  for (const a of albums) {
    const lastmod = a.createdAt ? new Date(a.createdAt).toISOString() : new Date().toISOString();
    urls.push(
      `  <url>\n    <loc>${siteOrigin}/playlist?list=${escXml(a.id)}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.7</priority>\n  </url>`
    );
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>`;

  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=1800',
    },
  });
};
