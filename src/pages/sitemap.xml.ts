import type { APIRoute } from 'astro';
import { getPTubeEnv } from '../lib/ptubeServer';

const PER_PAGE = 500;

async function getTableCount(
  supabaseUrl: string,
  dbKey: string,
  table: string,
  filter = ''
): Promise<number> {
  if (!supabaseUrl || !dbKey) return 0;
  try {
    const query = filter ? `?select=id&${filter}` : '?select=id';
    const res = await fetch(`${supabaseUrl}/rest/v1/${table}${query}`, {
      method: 'HEAD',
      headers: {
        apikey: dbKey,
        Authorization: `Bearer ${dbKey}`,
        Prefer: 'count=exact',
        Range: '0-0',
      },
    });
    const cr = res.headers.get('content-range') || '';
    const total = parseInt(cr.split('/')[1] || '0', 10);
    return Number.isFinite(total) && total > 0 ? total : 0;
  } catch {
    return 0;
  }
}

export const GET: APIRoute = async ({ locals, url }) => {
  const siteOrigin = url.origin.replace(/\/$/, '');
  const env = getPTubeEnv(locals);
  const dbKey = env.supabaseServiceKey || env.supabaseAnonKey;

  const [videosCount, playlistsCount] = await Promise.all([
    getTableCount(env.supabaseUrl, dbKey, 'File', 'tube=eq.true&age=lte.13'),
    getTableCount(env.supabaseUrl, dbKey, 'Album'),
  ]);

  const videoPages = Math.max(Math.ceil(videosCount / PER_PAGE), 1);
  const playlistPages = Math.max(Math.ceil(playlistsCount / PER_PAGE), 1);

  const nowIso = new Date().toISOString();
  const sitemaps: string[] = [
    `  <sitemap>\n    <loc>${siteOrigin}/sitemap-main.xml</loc>\n    <lastmod>${nowIso}</lastmod>\n  </sitemap>`,
  ];

  for (let i = 1; i <= videoPages; i++) {
    sitemaps.push(
      `  <sitemap>\n    <loc>${siteOrigin}/videos${i}.xml</loc>\n    <lastmod>${nowIso}</lastmod>\n  </sitemap>`
    );
  }

  for (let i = 1; i <= playlistPages; i++) {
    sitemaps.push(
      `  <sitemap>\n    <loc>${siteOrigin}/playlist${i}.xml</loc>\n    <lastmod>${nowIso}</lastmod>\n  </sitemap>`
    );
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemaps.join('\n')}
</sitemapindex>`;

  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=1800',
    },
  });
};
