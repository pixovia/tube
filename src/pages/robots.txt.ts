import type { APIRoute } from 'astro';

export const GET: APIRoute = async ({ url }) => {
  const siteOrigin = url.origin.replace(/\/$/, '');
  const body = `User-agent: *
Allow: /
Allow: /favicon.svg
Allow: /shortz
Allow: /results
Allow: /playlist
Allow: /about
Allow: /privacy
Allow: /terms
Allow: /sitemap
Disallow: /api/
Disallow: /auth/
Disallow: /profile
Disallow: /upload
Disallow: /history
Disallow: /subscriptions

Sitemap: ${siteOrigin}/sitemap.xml
`;

  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
