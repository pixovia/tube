import type { APIRoute } from 'astro';

export const GET: APIRoute = async () => {
  return new Response(null, {
    status: 302,
    headers: {
      Location: 'https://library.pixovia.workers.dev/docs',
    },
  });
};
