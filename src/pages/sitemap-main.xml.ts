import type { APIRoute } from 'astro';

export const GET: APIRoute = async ({ url }) => {
  const siteOrigin = url.origin.replace(/\/$/, '');

  const entries: Array<{ loc: string; changefreq: string; priority: string }> = [
    { loc: `${siteOrigin}/`, changefreq: 'hourly', priority: '1.0' },
    { loc: `${siteOrigin}/shortz`, changefreq: 'hourly', priority: '0.9' },
    { loc: `${siteOrigin}/results`, changefreq: 'daily', priority: '0.8' },
    { loc: `${siteOrigin}/playlist`, changefreq: 'daily', priority: '0.8' },
    { loc: `${siteOrigin}/about`, changefreq: 'monthly', priority: '0.5' },
    { loc: `${siteOrigin}/privacy`, changefreq: 'monthly', priority: '0.4' },
    { loc: `${siteOrigin}/terms`, changefreq: 'monthly', priority: '0.4' },
    { loc: `${siteOrigin}/sitemap`, changefreq: 'weekly', priority: '0.5' },
  ];

  const urlsXml = entries
    .map(
      (e) =>
        `  <url>\n    <loc>${e.loc}</loc>\n    <changefreq>${e.changefreq}</changefreq>\n    <priority>${e.priority}</priority>\n  </url>`
    )
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlsXml}
</urlset>`;

  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=1800',
    },
  });
};
