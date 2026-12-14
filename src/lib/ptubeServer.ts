export interface PTubeEnv {
  apiUrl: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceKey: string;
  pauthUrl: string;
  pauthAnonKey: string;
  pauthServiceKey: string;
  learnLecturesUrl: string;
  learnLecturesAnonKey: string;
  youtubeApiKey: string;
}

function readEnv(locals: unknown, key: string): string {
  const runtimeEnv =
    ((locals as { runtime?: { env?: Record<string, string | undefined> } })?.runtime?.env) || {};
  const metaEnv = (import.meta.env || {}) as Record<string, string | undefined>;
  const procEnv =
    typeof process !== 'undefined' && process.env
      ? (process.env as Record<string, string | undefined>)
      : {};
  return (runtimeEnv[key] || procEnv[key] || metaEnv[key] || '').trim();
}

export function getPTubeEnv(locals?: unknown): PTubeEnv {
  return {
    apiUrl: (
      readEnv(locals, 'PTUBE_API_URL') ||
      readEnv(locals, 'PUBLIC_API_URL') ||
      readEnv(locals, 'VITE_API_URL') ||
      'https://ptube-api.pixovia.workers.dev'
    ).replace(/\/$/, ''),
    supabaseUrl: (
      readEnv(locals, 'PUBLIC_SUPABASE_URL') ||
      readEnv(locals, 'SUPABASE_URL') ||
      readEnv(locals, 'VITE_SUPABASE_URL') ||
      'https://lqcyfkccpjogspkshlwd.supabase.co'
    ).replace(/\/$/, ''),
    supabaseAnonKey:
      readEnv(locals, 'PUBLIC_SUPABASE_ANON_KEY') ||
      readEnv(locals, 'SUPABASE_ANON_KEY') ||
      readEnv(locals, 'VITE_SUPABASE_ANON_KEY') ||
      '',
    supabaseServiceKey: readEnv(locals, 'SUPABASE_SERVICE_ROLE_KEY'),
    pauthUrl: (
      readEnv(locals, 'PUBLIC_PAUTH_SUPABASE_URL') ||
      readEnv(locals, 'PAUTH_SUPABASE_URL') ||
      'https://zwgfahwpnpdnvhcymrmf.supabase.co'
    ).replace(/\/$/, ''),
    pauthAnonKey:
      readEnv(locals, 'PUBLIC_PAUTH_SUPABASE_ANON_KEY') ||
      readEnv(locals, 'PAUTH_SUPABASE_ANON_KEY'),
    pauthServiceKey: readEnv(locals, 'PAUTH_SUPABASE_SERVICE_ROLE_KEY'),
    learnLecturesUrl: readEnv(locals, 'LEARN_LECTURES_SUPABASE_URL').replace(/\/$/, ''),
    learnLecturesAnonKey: readEnv(locals, 'LEARN_LECTURES_SUPABASE_ANON_KEY'),
    youtubeApiKey: readEnv(locals, 'YT_API') || readEnv(locals, 'YOUTUBE_API_KEY'),
  };
}

export interface SearchSourcesConfig {
  youtube: boolean;
  tmdb: boolean;
  learn: boolean;
}

export function getSearchSourcesFromRequest(request: Request): SearchSourcesConfig {
  const cookieHeader = request.headers.get('cookie') || '';
  const match = cookieHeader.match(/(?:^|;\s*)ptube_search_sources=([^;]*)/);
  if (!match) return { youtube: true, tmdb: true, learn: true };
  const active = new Set(decodeURIComponent(match[1]).split(',').map((s) => s.trim()).filter(Boolean));
  return {
    youtube: active.has('youtube'),
    tmdb: active.has('tmdb'),
    learn: active.has('learn'),
  };
}

export function getAgeFromRequest(request: Request): number {
  const headerAge = request.headers.get('x-user-age');
  if (headerAge) {
    const parsed = parseInt(headerAge, 10);
    if ([3, 9, 13, 15, 18].includes(parsed)) return parsed;
  }
  const cookieHeader = request.headers.get('cookie') || '';
  const match = cookieHeader.match(/(?:^|;\s*)ptube_user_age=(\d+)/);
  if (match) {
    const parsed = parseInt(match[1], 10);
    if ([3, 9, 13, 15, 18].includes(parsed)) return parsed;
  }
  return 13;
}

export function timeAgo(dateStr?: string | null): string {
  if (!dateStr) return '';
  try {
    const days = Math.floor((Date.now() - new Date(dateStr).getTime()) / 86400000);
    if (days <= 0) return 'Today';
    if (days === 1) return '1 day ago';
    if (days < 30) return `${days} days ago`;
    const m = Math.floor(days / 30);
    if (m < 12) return m === 1 ? '1 month ago' : `${m} months ago`;
    const y = Math.floor(m / 12);
    return y === 1 ? '1 year ago' : `${y} years ago`;
  } catch {
    return '';
  }
}

export function formatCount(num?: number | null): string {
  if (!num) return '0';
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(num);
}

export function fmtDur(seconds?: number | string | null): string {
  if (seconds === undefined || seconds === null || seconds === '') return '';
  if (typeof seconds === 'string') {
    const trimmed = seconds.trim();
    if (!trimmed) return '';
    if (/^\d{1,3}:\d{2}(?::\d{2})?$/.test(trimmed)) return trimmed;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed <= 0) return '';
    seconds = parsed;
  }
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return '';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export async function fetchFeedServer(
  env: PTubeEnv,
  { age = 13, page = 1, filter = 'All' }: { age?: number; page?: number; filter?: string }
): Promise<{ videos: any[]; shorts: any[]; lives: any[] }> {
  try {
    const res = await fetch(`${env.apiUrl}/api/videos/feed`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-User-Age': String(age),
      },
      body: JSON.stringify({ age, page, history: [], filter }),
    });
    if (!res.ok) return { videos: [], shorts: [], lives: [] };
    const data: any = await res.json();
    return {
      videos: Array.isArray(data.videos) ? data.videos : [],
      shorts: Array.isArray(data.shorts) ? data.shorts : [],
      lives: Array.isArray(data.lives) ? data.lives : [],
    };
  } catch {
    return { videos: [], shorts: [], lives: [] };
  }
}

export interface ServerItem {
  key: string;
  name: string;
  url: string;
  embed: boolean;
  gh: boolean;
  external: boolean;
  category: 'direct' | 'gh' | 'embed' | 'external';
}

export function parseServersFromUrlField(rawUrl: any): ServerItem[] {
  const result: ServerItem[] = [];
  if (!rawUrl) return result;
  let obj: any = rawUrl;
  if (typeof rawUrl === 'string') {
    try {
      obj = JSON.parse(rawUrl);
    } catch {
      if (rawUrl.trim()) {
        return [
          {
            key: '1',
            name: 'Direct Server',
            url: rawUrl.trim(),
            embed: false,
            gh: false,
            external: false,
            category: 'direct',
          },
        ];
      }
      return [];
    }
  }
  if (typeof obj === 'object' && obj !== null) {
    for (const [key, val] of Object.entries(obj)) {
      const entry = val as any;
      if (!entry) continue;
      const entryUrl = typeof entry === 'string' ? entry : entry.url || '';
      if (!entryUrl && !entry.gh) continue;
      const embed = entry.embed === '1' || entry.embed === 1 || entry.embed === true;
      const gh = entry.gh === '1' || entry.gh === 1 || entry.gh === true;
      const external = entry.external === '1' || entry.external === 1 || entry.external === true;
      const category: 'direct' | 'gh' | 'embed' | 'external' = gh
        ? 'gh'
        : embed
        ? 'embed'
        : external
        ? 'external'
        : 'direct';
      result.push({
        key,
        name: entry.name || `Server ${key}`,
        url: entryUrl,
        embed,
        gh,
        external,
        category,
      });
    }
  }
  return result;
}

export async function fetchVideoServer(
  env: PTubeEnv,
  id: string,
  age = 13,
  listId = ''
): Promise<{
  video: any | null;
  related: any[];
  albums: any[];
  albumFiles: any[];
  playlistTitle: string;
}> {
  const libKey = env.supabaseServiceKey || env.supabaseAnonKey;
  if (!env.supabaseUrl || !libKey || !id) {
    return { video: null, related: [], albums: [], albumFiles: [], playlistTitle: '' };
  }

  const headers = { apikey: libKey, Authorization: `Bearer ${libKey}`, Accept: 'application/json' };

  try {
    const [fileRes, relRes, albumLinkRes] = await Promise.all([
      fetch(
        `${env.supabaseUrl}/rest/v1/File?select=id,title,description,fileType,fileSize,url,thumbnail,createdAt,views,likeCount,dislikeCount,duration,is_live,is_shortz,tube,age,userId,tags:Tag(name)&id=eq.${encodeURIComponent(id)}&limit=1`,
        { headers }
      ),
      fetch(
        `${env.supabaseUrl}/rest/v1/File?select=id,title,thumbnail,createdAt,views,duration,is_live,is_shortz,userId&age=lte.${age}&tube=eq.true&is_shortz=eq.false&id=neq.${encodeURIComponent(id)}&order=views.desc,createdAt.desc&limit=15`,
        { headers }
      ),
      fetch(
        `${env.supabaseUrl}/rest/v1/_AlbumToFile?select=A&B=eq.${encodeURIComponent(id)}`,
        { headers }
      ),
    ]);

    const fileRows: any = fileRes.ok ? await fileRes.json() : [];
    const rawVideo = Array.isArray(fileRows) ? fileRows[0] || null : null;
    if (!rawVideo) {
      return { video: null, related: [], albums: [], albumFiles: [], playlistTitle: '' };
    }

    const relRows: any = relRes.ok ? await relRes.json() : [];
    const rawRelated = Array.isArray(relRows) ? relRows : [];

    const albumLinks: any = albumLinkRes.ok ? await albumLinkRes.json() : [];
    const linkedAlbumIds = Array.isArray(albumLinks) ? albumLinks.map((l: any) => l.A).filter(Boolean) : [];

    let albums: any[] = [];
    if (linkedAlbumIds.length > 0) {
      const inList = linkedAlbumIds.map((aid: string) => `"${String(aid).replace(/"/g, '')}"`).join(',');
      const aRes = await fetch(
        `${env.supabaseUrl}/rest/v1/Album?select=id,name,fileCount&id=in.(${encodeURIComponent(inList)})`,
        { headers }
      ).catch(() => null);
      if (aRes?.ok) {
        const aData: any = await aRes.json();
        if (Array.isArray(aData)) albums = aData;
      }
    }

    const targetAlbumId = listId || albums[0]?.id || '';
    let rawAlbumFiles: any[] = [];
    let playlistTitle = albums[0]?.name || '';

    if (targetAlbumId) {
      const [afRes, alInfoRes] = await Promise.all([
        fetch(
          `${env.supabaseUrl}/rest/v1/File?select=id,title,thumbnail,views,duration,is_shortz,tube,userId,filterAlbum:_AlbumToFile!inner(A)&filterAlbum.A=eq.${encodeURIComponent(targetAlbumId)}&age=lte.${age}&tube=eq.true&limit=20`,
          { headers }
        ).catch(() => null),
        listId
          ? fetch(
              `${env.supabaseUrl}/rest/v1/Album?select=id,name&id=eq.${encodeURIComponent(targetAlbumId)}&limit=1`,
              { headers }
            ).catch(() => null)
          : Promise.resolve(null),
      ]);
      if (afRes?.ok) {
        const afData: any = await afRes.json();
        if (Array.isArray(afData)) rawAlbumFiles = afData;
      }
      if (alInfoRes?.ok) {
        const alRows: any = await alInfoRes.json();
        if (Array.isArray(alRows) && alRows[0]?.name) playlistTitle = alRows[0].name;
      }
    }

    const allItems = [rawVideo, ...rawRelated, ...rawAlbumFiles];
    const enriched = await attachPAuthProfiles(env, allItems, 'userId');

    return {
      video: enriched[0],
      related: enriched.slice(1, 1 + rawRelated.length),
      albums,
      albumFiles: enriched.slice(1 + rawRelated.length),
      playlistTitle,
    };
  } catch {
    return { video: null, related: [], albums: [], albumFiles: [], playlistTitle: '' };
  }
}

export interface PTubeSearchOptions {
  query: string;
  age?: number;
  filter?: string;
  duration?: string;
  date?: string;
  sort?: string;
  sources?: SearchSourcesConfig;
}

const TMDB_API_KEYS = [
  '8476a7ab80ad76f0936744df0430e67c',
  'aa8db17cefbe569dc21a8809090b7b93',
];

function normalizeLearnBaseTitle(title: string): { base: string; isPart: boolean } {
  const raw = String(title || '').trim();
  const stripped = raw
    .replace(/\b(part|pt|lecture|lec|ep|episode|session|class|ch|chapter)\s*[-:#]?\s*\d+\b/gi, '')
    .replace(/[\(\[\s#\-:]+\d+[\)\]]?\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  const isPart = stripped.length > 0 && stripped !== raw.toLowerCase();
  return { base: stripped || raw.toLowerCase(), isPart };
}

export async function fetchSearchServer(
  env: PTubeEnv,
  opts: PTubeSearchOptions | string,
  legacyAge = 13,
  legacyFilter = 'all'
): Promise<{
  videos: any[];
  channels: any[];
  albums: any[];
  tmdbItems: any[];
  learnItems: any[];
  youtubeItems: any[];
}> {
  const params: PTubeSearchOptions =
    typeof opts === 'string'
      ? { query: opts, age: legacyAge, filter: legacyFilter }
      : opts;

  const q = (params.query || '').trim();
  if (!q) {
    return { videos: [], channels: [], albums: [], tmdbItems: [], learnItems: [], youtubeItems: [] };
  }

  const age = params.age ?? 13;
  const filter = (params.filter || 'all').toLowerCase();
  const duration = (params.duration || 'any').toLowerCase();
  const date = (params.date || 'any').toLowerCase();
  const sort = (params.sort || 'relevance').toLowerCase();
  const sources: SearchSourcesConfig = params.sources || { youtube: true, tmdb: true, learn: true };
  const includeExternal = filter === 'all' || filter === 'recent' || filter === 'videos';

  const libKey = env.supabaseServiceKey || env.supabaseAnonKey;
  const pauthKey = env.pauthServiceKey || env.pauthAnonKey;

  if (!env.supabaseUrl || !libKey) {
    return { videos: [], channels: [], albums: [], tmdbItems: [], learnItems: [], youtubeItems: [] };
  }

  const encodedQ = encodeURIComponent(q);
  const needVideos = filter !== 'albums' && filter !== 'users';
  const needChannels = filter === 'all' || filter === 'recent' || filter === 'users';
  const needAlbums = filter === 'all' || filter === 'recent' || filter === 'albums';

  // 1. Query File table (only needed columns)
  const filePromise = (async () => {
    if (!needVideos) return [];
    const parts: string[] = [
      'select=id,title,description,fileType,thumbnail,createdAt,views,duration,is_live,is_shortz,tube,age,userId',
      `age=lte.${age}`,
      `and=(or(tube.eq.true,is_shortz.eq.true,is_live.eq.true),or(title.ilike.*${encodedQ}*,description.ilike.*${encodedQ}*))`,
    ];

    if (filter === 'shorts') parts.push('is_shortz=eq.true');
    else if (filter === 'videos') parts.push('is_shortz=not.is.true');
    else if (filter === 'live') parts.push('is_live=eq.true');

    if (duration === 'short') parts.push('duration=lt.180');
    else if (duration === 'medium') {
      parts.push('duration=gte.180');
      parts.push('duration=lte.1200');
    } else if (duration === 'long') parts.push('duration=gt.1200');

    const nowMs = Date.now();
    if (date === 'today') parts.push(`createdAt=gte.${encodeURIComponent(new Date(nowMs - 86400_000).toISOString())}`);
    else if (date === 'week') parts.push(`createdAt=gte.${encodeURIComponent(new Date(nowMs - 7 * 86400_000).toISOString())}`);
    else if (date === 'month') parts.push(`createdAt=gte.${encodeURIComponent(new Date(nowMs - 30 * 86400_000).toISOString())}`);
    else if (date === 'year') parts.push(`createdAt=gte.${encodeURIComponent(new Date(nowMs - 365 * 86400_000).toISOString())}`);

    if (sort === 'popularity') parts.push('order=views.desc,createdAt.desc');
    else parts.push('order=createdAt.desc');

    parts.push('limit=60');

    try {
      const res = await fetch(`${env.supabaseUrl}/rest/v1/File?${parts.join('&')}`, {
        headers: { apikey: libKey, Authorization: `Bearer ${libKey}`, Accept: 'application/json' },
      });
      if (!res.ok) return [];
      const rows: any = await res.json();
      return Array.isArray(rows) ? rows : [];
    } catch {
      return [];
    }
  })();

  // 2. Query Album table (only needed columns)
  const albumPromise = (async () => {
    if (!needAlbums) return [];
    try {
      const res = await fetch(
        `${env.supabaseUrl}/rest/v1/Album?select=id,name,fileCount,userId&name=ilike.*${encodedQ}*&order=createdAt.desc&limit=15`,
        { headers: { apikey: libKey, Authorization: `Bearer ${libKey}`, Accept: 'application/json' } }
      );
      if (!res.ok) return [];
      const rows: any = await res.json();
      return Array.isArray(rows) ? rows : [];
    } catch {
      return [];
    }
  })();

  // 3. Query PAuth view1 for matching channels
  const channelPromise = (async () => {
    if (!needChannels || !env.pauthUrl || !pauthKey) return [];
    try {
      const res = await fetch(
        `${env.pauthUrl}/rest/v1/view1?select=id,name,username,avatar,official&or=(name.ilike.*${encodedQ}*,username.ilike.*${encodedQ}*)&limit=15`,
        { headers: { apikey: pauthKey, Authorization: `Bearer ${pauthKey}`, Accept: 'application/json' } }
      );
      if (!res.ok) return [];
      const rows: any = await res.json();
      if (!Array.isArray(rows)) return [];
      return rows.map((p: any) => ({
        id: p.id,
        name: p.name || p.username || 'Pixovia User',
        username: p.username || '',
        image: p.avatar || null,
        isOfficial: Boolean(p.official),
      }));
    } catch {
      return [];
    }
  })();

  // 4. TMDB Search (top 4 ranked movies/TV, good diversity without flooding)
  const tmdbPromise = (async () => {
    if (!includeExternal || !sources.tmdb) return [];
    const lower = q.toLowerCase();
    for (const key of TMDB_API_KEYS) {
      try {
        const res = await fetch(
          `https://api.themoviedb.org/3/search/multi?api_key=${key}&query=${encodeURIComponent(q)}&include_adult=${age >= 18 ? 'true' : 'false'}&page=1`,
          { headers: { Accept: 'application/json' } }
        );
        if (!res.ok) continue;
        const data: any = await res.json();
        const rows: any[] = Array.isArray(data?.results) ? data.results : [];
        return rows
          .filter((r) => (r.media_type === 'movie' || r.media_type === 'tv') && (r.title || r.name))
          .map((r) => {
            const title = r.title || r.name;
            const tl = String(title).toLowerCase();
            const titleBoost = tl === lower ? 40 : tl.startsWith(lower) ? 25 : tl.includes(lower) ? 12 : 0;
            const popScore = Math.log10((Number(r.popularity) || 1) + 1) * 10;
            const rateScore = (Number(r.vote_average) || 0) * 2.5;
            return {
              kind: 'tmdb',
              id: r.id,
              title,
              mediaType: r.media_type,
              overview: r.overview || '',
              poster: r.poster_path ? `https://image.tmdb.org/t/p/w342${r.poster_path}` : null,
              year: (r.release_date || r.first_air_date || '').slice(0, 4),
              rating: Number(r.vote_average || 0).toFixed(1),
              url:
                r.media_type === 'tv'
                  ? `/watch?tv=${r.id}&s=1&e=1`
                  : `/watch?m=${r.id}`,
              _score: 72 + titleBoost + popScore + rateScore,
            };
          })
          .sort((a, b) => b._score - a._score)
          .slice(0, 8);
      } catch {}
    }
    return [];
  })();

  // 5. Learn Lectures Search (anti-flood: deduplicate/penalize Part 1/Part 2 series)
  const learnPromise = (async () => {
    if (!includeExternal || !sources.learn || !env.learnLecturesUrl || !env.learnLecturesAnonKey) return [];
    const lower = q.toLowerCase();
    try {
      const res = await fetch(
        `${env.learnLecturesUrl}/rest/v1/lectures?select=id,title,thumbnail,duration,created_at&title=ilike.*${encodedQ}*&limit=20`,
        {
          headers: {
            apikey: env.learnLecturesAnonKey,
            Authorization: `Bearer ${env.learnLecturesAnonKey}`,
            Accept: 'application/json',
          },
        }
      );
      if (!res.ok) return [];
      const rows: any[] = await res.json();
      if (!Array.isArray(rows)) return [];

      const baseCounts: Record<string, number> = {};
      const scored: any[] = [];
      for (const r of rows) {
        const title = String(r.title || '').trim();
        if (!title) continue;
        const { base, isPart } = normalizeLearnBaseTitle(title);
        const seen = baseCounts[base] || 0;
        if (seen >= 2) continue; // cap repetitive part-1/part-2 lectures per topic
        baseCounts[base] = seen + 1;

        const tl = title.toLowerCase();
        const titleBoost = tl === lower ? 28 : tl.startsWith(lower) ? 18 : tl.includes(lower) ? 10 : 0;
        const partPenalty = (isPart ? 22 : 0) + seen * 14;
        scored.push({
          kind: 'learn',
          id: r.id,
          title,
          thumbnail: r.thumbnail || null,
          duration: Number(r.duration || 0),
          createdAt: r.created_at || null,
          url: `/watch?l=${encodeURIComponent(r.id)}`,
          _score: 54 + titleBoost - partPenalty,
        });
      }
      return scored.sort((a, b) => b._score - a._score).slice(0, 8);
    } catch {
      return [];
    }
  })();

  // 6. YouTube Long Videos + Live Streams Search (capped so YouTube doesn't dominate)
  const youtubePromise = (async () => {
    if (!includeExternal || !sources.youtube || !env.youtubeApiKey) return [];
    const lower = q.toLowerCase();
    const mapYtItem = (it: any, forceLive = false) => {
      const sn = it.snippet || {};
      const title = sn.title || 'YouTube Video';
      const tl = title.toLowerCase();
      const isLive = forceLive || sn.liveBroadcastContent === 'live';
      const titleBoost = tl === lower ? 25 : tl.startsWith(lower) ? 16 : tl.includes(lower) ? 8 : 0;
      return {
        kind: 'youtube',
        id: it.id.videoId,
        title,
        channelTitle: sn.channelTitle || 'YouTube',
        channelId: sn.channelId || '',
        isLive,
        thumbnail: sn.thumbnails?.high?.url || sn.thumbnails?.medium?.url || null,
        publishedAt: sn.publishedAt || null,
        url: `/watch?yt=${encodeURIComponent(it.id.videoId)}`,
        _score: (isLive ? 64 : 58) + titleBoost,
      };
    };

    try {
      const [medRes, liveRes] = await Promise.all([
        fetch(
          `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoDuration=medium&maxResults=16&q=${encodeURIComponent(q)}&key=${encodeURIComponent(env.youtubeApiKey)}`,
          { headers: { Accept: 'application/json' } }
        ),
        fetch(
          `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&eventType=live&maxResults=4&q=${encodeURIComponent(q)}&key=${encodeURIComponent(env.youtubeApiKey)}`,
          { headers: { Accept: 'application/json' } }
        ),
      ]);

      const medData: any = medRes.ok ? await medRes.json() : {};
      const liveData: any = liveRes.ok ? await liveRes.json() : {};
      const medItems: any[] = Array.isArray(medData?.items) ? medData.items : [];
      const liveItems: any[] = Array.isArray(liveData?.items) ? liveData.items : [];

      const out: any[] = [];
      const seenIds = new Set<string>();

      for (const it of liveItems) {
        const vid = it?.id?.videoId;
        if (!vid || seenIds.has(vid)) continue;
        seenIds.add(vid);
        out.push(mapYtItem(it, true));
        if (out.length >= 3) break;
      }

      for (const it of medItems) {
        const vid = it?.id?.videoId;
        const t = String(it?.snippet?.title || '').toLowerCase();
        if (!vid || seenIds.has(vid) || t.includes('#short')) continue;
        seenIds.add(vid);
        out.push(mapYtItem(it, false));
        if (out.length >= 18) break;
      }

      // Fetch durations from videos endpoint in 1 batch call
      if (out.length > 0) {
        try {
          const idsParam = out.map((x) => x.id).join(',');
          const dRes = await fetch(
            `https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${encodeURIComponent(idsParam)}&key=${encodeURIComponent(env.youtubeApiKey)}`,
            { headers: { Accept: 'application/json' } }
          );
          if (dRes.ok) {
            const dData: any = await dRes.json();
            const durMap: Record<string, number> = {};
            for (const v of dData?.items || []) {
              const iso = String(v?.contentDetails?.duration || '');
              const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
              if (m) {
                const sec = (parseInt(m[1] || '0', 10) * 3600) + (parseInt(m[2] || '0', 10) * 60) + parseInt(m[3] || '0', 10);
                if (sec > 0) durMap[v.id] = sec;
              }
            }
            for (const item of out) {
              if (!item.isLive && durMap[item.id]) {
                item.duration = durMap[item.id];
              }
            }
          }
        } catch {}
      }

      return out;
    } catch {
      return [];
    }
  })();

  const [rawVideos, rawAlbumsWithNoThumb, channels, tmdbItems, learnItems, youtubeItems] = await Promise.all([
    filePromise,
    albumPromise,
    channelPromise,
    tmdbPromise,
    learnPromise,
    youtubePromise,
  ]);
  const rawAlbums = await attachAlbumThumbnails(env, rawAlbumsWithNoThumb);

  // Attach PAuth profiles to videos and albums in a single batched query
  const combined = [...rawVideos, ...rawAlbums];
  const enriched = await attachPAuthProfiles(env, combined, 'userId');
  const videos = enriched.slice(0, rawVideos.length);
  const albums = enriched.slice(rawVideos.length);

  // Rank videos using ptube-old scoring unless explicitly sorted by popularity or recent
  const lowerQ = q.toLowerCase();
  const now = Date.now();
  if (sort === 'popularity') {
    videos.sort((a, b) => (b.views || 0) - (a.views || 0));
  } else if (filter === 'recent') {
    videos.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  } else {
    const scoreVideo = (v: any) => {
      const titleLower = (v.title || '').toLowerCase();
      const titleBoost = titleLower === lowerQ ? 40 : titleLower.startsWith(lowerQ) ? 25 : titleLower.includes(lowerQ) ? 15 : 0;
      const recency = Math.max(0, 1 - (now - new Date(v.createdAt || 0).getTime()) / (365 * 24 * 3600 * 1000));
      const viewsScore = Math.log10((v.views || 0) + 1) * 5;
      const base = v.is_shortz ? 80 : 68;
      return base + titleBoost + recency * 20 + viewsScore;
    };
    videos.forEach((v) => { v._score = scoreVideo(v); });
    videos.sort((a, b) => (b._score || 0) - (a._score || 0));
  }

  return { videos, channels, albums, tmdbItems, learnItems, youtubeItems };
}

export async function fetchExternalWatchServer(
  env: PTubeEnv,
  opts: { yt?: string; l?: string; m?: string; tv?: string; s?: number; e?: number }
): Promise<{
  mode: 'youtube' | 'learn' | 'movie' | 'tv' | null;
  item: any | null;
  servers: Array<{ name: string; url: string; category: 'embed' | 'direct' }>;
  seasons?: any[];
  episodes?: any[];
  seasonNum?: number;
  episodeNum?: number;
  topicTitle?: string;
  topicLectures?: any[];
  attachments?: Array<{ title: string; url: string }>;
}> {
  if (opts.yt) {
    const ytId = opts.yt.trim();
    let item: any = {
      id: ytId,
      title: 'YouTube Video',
      channelTitle: 'YouTube',
      channelId: '',
      channelUrl: '',
      channelAvatar: '',
      description: '',
      views: 0,
      createdAt: null,
      thumbnail: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
    };
    if (env.youtubeApiKey) {
      try {
        const res = await fetch(
          `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${encodeURIComponent(ytId)}&key=${encodeURIComponent(env.youtubeApiKey)}`
        );
        if (res.ok) {
          const d: any = await res.json();
          const v = d?.items?.[0];
          if (v) {
            const chId = v.snippet?.channelId || '';
            let chAvatar = '';
            if (chId) {
              try {
                const cRes = await fetch(
                  `https://www.googleapis.com/youtube/v3/channels?part=snippet&id=${encodeURIComponent(chId)}&key=${encodeURIComponent(env.youtubeApiKey)}`
                );
                if (cRes.ok) {
                  const cData: any = await cRes.json();
                  const chThumb = cData?.items?.[0]?.snippet?.thumbnails;
                  chAvatar = chThumb?.medium?.url || chThumb?.default?.url || '';
                }
              } catch {}
            }
            item = {
              id: ytId,
              title: v.snippet?.title || item.title,
              channelTitle: v.snippet?.channelTitle || 'YouTube',
              channelId: chId,
              channelUrl: chId ? `https://www.youtube.com/channel/${encodeURIComponent(chId)}` : '',
              channelAvatar: chAvatar,
              description: v.snippet?.description || '',
              views: Number(v.statistics?.viewCount || 0),
              createdAt: v.snippet?.publishedAt || null,
              thumbnail:
                v.snippet?.thumbnails?.maxres?.url ||
                v.snippet?.thumbnails?.high?.url ||
                item.thumbnail,
            };
          }
        }
      } catch {}
    } else {
      try {
        const res = await fetch(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${ytId}`)}&format=json`
        );
        if (res.ok) {
          const d: any = await res.json();
          item.title = d?.title || item.title;
          item.channelTitle = d?.author_name || item.channelTitle;
          item.channelUrl = d?.author_url || '';
        }
      } catch {}
    }
    return {
      mode: 'youtube',
      item,
      servers: [
        {
          name: 'YouTube',
          url: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(ytId)}?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3`,
          category: 'embed',
        },
      ],
    };
  }

  if (opts.l) {
    const lecId = opts.l.trim();
    let item: any = null;
    if (env.learnLecturesUrl && env.learnLecturesAnonKey) {
      try {
        const res = await fetch(
          `${env.learnLecturesUrl}/rest/v1/lectures?select=*&id=eq.${encodeURIComponent(lecId)}&limit=1`,
          {
            headers: {
              apikey: env.learnLecturesAnonKey,
              Authorization: `Bearer ${env.learnLecturesAnonKey}`,
              Accept: 'application/json',
            },
          }
        );
        if (res.ok) {
          const rows: any = await res.json();
          if (Array.isArray(rows) && rows[0]) item = rows[0];
        }
      } catch {}
    }
    if (!item) return { mode: 'learn', item: null, servers: [] };

    const learnUrl = `https://learn.pixovia.workers.dev/study/1000/lecture/${encodeURIComponent(item.id)}`;
    const rawSource = item.videourl ?? item.video_url ?? item.url ?? item.plp_url ?? item.servers ?? '';
    const parsedServers = parseServersFromUrlField(rawSource);
    const nonWorkerServers = parsedServers
      .filter((s) => s.url && !String(s.url).toLowerCase().includes('pixovia.workers.dev'))
      .map((s) => {
        const u = String(s.url || '').trim();
        const ytMatch = u.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/i);
        if (ytMatch) {
          return {
            ...s,
            name: s.name || 'YouTube',
            url: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(ytMatch[1])}?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3`,
            category: 'embed' as const,
          };
        }
        return s;
      });
    const requiresLearningSite = nonWorkerServers.length === 0;

    // Parse notes_url attachments
    const attachments: Array<{ title: string; url: string }> = [];
    const rawNotes = item.notes_url;
    if (rawNotes) {
      let parsedNotes: any = rawNotes;
      if (typeof rawNotes === 'string' && (rawNotes.trim().startsWith('[') || rawNotes.trim().startsWith('{'))) {
        try { parsedNotes = JSON.parse(rawNotes); } catch {}
      }
      const list = Array.isArray(parsedNotes)
        ? parsedNotes
        : typeof parsedNotes === 'object' && parsedNotes !== null
          ? Object.values(parsedNotes)
          : [parsedNotes];
      list.forEach((entry: any, idx: number) => {
        if (typeof entry === 'string' && entry.trim()) {
          attachments.push({ title: `Attachment ${idx + 1}`, url: entry.trim() });
        } else if (entry && typeof entry === 'object') {
          const u = String(entry.url || entry.link || entry.href || '').trim();
          if (u) attachments.push({ title: String(entry.title || entry.name || `Attachment ${idx + 1}`), url: u });
        }
      });
    }

    // Fetch topic title & sibling lectures from topics/lectures tables
    let topicTitle = '';
    let topicLectures: any[] = [];
    const topicIds: number[] = Array.isArray(item.topic_id)
      ? item.topic_id.map((x: any) => Number(x)).filter((n: number) => !isNaN(n) && n > 0)
      : item.topic_id
        ? [Number(item.topic_id)].filter((n: number) => !isNaN(n) && n > 0)
        : [];
    const firstTopicId = topicIds[0];
    if (firstTopicId && env.learnLecturesUrl && env.learnLecturesAnonKey) {
      const lHeaders = {
        apikey: env.learnLecturesAnonKey,
        Authorization: `Bearer ${env.learnLecturesAnonKey}`,
        Accept: 'application/json',
      };
      try {
        const [tRes, sibRes] = await Promise.all([
          fetch(`${env.learnLecturesUrl}/rest/v1/topics?select=id,title&id=eq.${firstTopicId}&limit=1`, { headers: lHeaders }),
          fetch(
            `${env.learnLecturesUrl}/rest/v1/lectures?select=id,title,thumbnail,duration,order_index&topic_id=cs.%7B${firstTopicId}%7D&order=order_index.asc&limit=50`,
            { headers: lHeaders }
          ),
        ]);
        const tRows: any = tRes.ok ? await tRes.json() : [];
        if (Array.isArray(tRows) && tRows[0]?.title) topicTitle = tRows[0].title;
        let sibs: any = sibRes.ok ? await sibRes.json() : [];
        if (!Array.isArray(sibs) || sibs.length === 0) {
          const sibScalarRes = await fetch(
            `${env.learnLecturesUrl}/rest/v1/lectures?select=id,title,thumbnail,duration,order_index&topic_id=eq.${firstTopicId}&order=order_index.asc&limit=50`,
            { headers: lHeaders }
          );
          sibs = sibScalarRes.ok ? await sibScalarRes.json() : [];
        }
        if (Array.isArray(sibs)) topicLectures = sibs;
      } catch {}
    }

    return {
      mode: 'learn',
      item: {
        id: item.id,
        title: item.title || 'Learn Lecture',
        description: item.description || '',
        thumbnail: item.thumbnail || null,
        createdAt: item.created_at || null,
        duration: item.duration || 0,
        requiresLearningSite,
        learnUrl,
      },
      topicId: firstTopicId || null,
      topicTitle: topicTitle || 'Topic Lectures',
      topicLectures,
      attachments,
      servers: !requiresLearningSite
        ? nonWorkerServers.map((s) => ({
            name: s.name || 'Pixovia Learn',
            url: s.url,
            category: s.category === 'embed' ? 'embed' : 'direct',
          }))
        : [],
    };
  }

  if (opts.m) {
    const tmdbId = opts.m.trim();
    let details: any = null;
    for (const key of TMDB_API_KEYS) {
      try {
        const res = await fetch(
          `https://api.themoviedb.org/3/movie/${encodeURIComponent(tmdbId)}?api_key=${key}`,
          { headers: { Accept: 'application/json' } }
        );
        if (res.ok) {
          details = await res.json();
          break;
        }
      } catch {}
    }
    if (!details) return { mode: 'movie', item: null, servers: [] };
    return {
      mode: 'movie',
      item: {
        id: tmdbId,
        title: details.title || details.original_title || 'Movie',
        description: details.overview || '',
        thumbnail: details.backdrop_path
          ? `https://image.tmdb.org/t/p/w1280${details.backdrop_path}`
          : details.poster_path
            ? `https://image.tmdb.org/t/p/w780${details.poster_path}`
            : null,
        createdAt: details.release_date || null,
        rating: details.vote_average ? Number(details.vote_average).toFixed(1) : null,
        genres: Array.isArray(details.genres) ? details.genres.map((g: any) => g.name) : [],
      },
      servers: [
        { name: 'Cinemaos', url: `https://cinemaos.tech/player/${tmdbId}`, category: 'embed' },
        { name: 'eazyfastv2', url: `https://eazyfastplay.pages.dev/v2/?id=${tmdbId}&type=movie`, category: 'embed' },
        { name: 'eazyfast', url: `https://eazyfastplay.pages.dev/?id=${tmdbId}&type=movie`, category: 'embed' },
        { name: 'VidFast', url: `https://vidfast.pro/movie/${tmdbId}`, category: 'embed' },
        { name: '111Movies', url: `https://111movies.com/movie/${tmdbId}`, category: 'embed' },
        { name: 'Smashy', url: `https://player.smashystream.com/movie/${tmdbId}?autoplay=true`, category: 'embed' },
        { name: 'VidCore', url: `https://vidcore.io/movie/${tmdbId}?theme=242938&autoPlay=false&autoNext=true&poster=true&title=true&chromecast=true&watchParty=false&sub=en`, category: 'embed' },
        { name: 'CineSrc', url: `https://cinesrc.st/embed/movie/${tmdbId}`, category: 'embed' },
        { name: 'MovieNerds', url: `https://movienerds.site/watch/movie/${tmdbId}`, category: 'embed' },
        { name: 'AveroTV', url: `https://averotv.top/player.html?type=movie&id=${tmdbId}`, category: 'embed' },
      ],
    };
  }

  if (opts.tv) {
    const externalId = opts.tv.trim();
    const season = Math.max(1, opts.s || 1);
    const episode = Math.max(1, opts.e || 1);
    let details: any = null;
    let seasonData: any = null;
    for (const key of TMDB_API_KEYS) {
      try {
        const [tvRes, sRes] = await Promise.all([
          fetch(`https://api.themoviedb.org/3/tv/${encodeURIComponent(externalId)}?api_key=${key}`),
          fetch(`https://api.themoviedb.org/3/tv/${encodeURIComponent(externalId)}/season/${season}?api_key=${key}`),
        ]);
        if (tvRes.ok) {
          details = await tvRes.json();
          if (sRes.ok) seasonData = await sRes.json();
          break;
        }
      } catch {}
    }
    if (!details) return { mode: 'tv', item: null, servers: [] };
    const seasons = Array.isArray(details.seasons)
      ? details.seasons.filter((x: any) => x.season_number > 0)
      : [];
    const episodes = Array.isArray(seasonData?.episodes) ? seasonData.episodes : [];
    const curEp = episodes.find((ep: any) => Number(ep.episode_number) === episode);

    return {
      mode: 'tv',
      item: {
        id: externalId,
        title: `${details.name || 'TV Show'} • S${season} E${episode}${curEp?.name ? ` - ${curEp.name}` : ''}`,
        showTitle: details.name || 'TV Show',
        description: curEp?.overview || details.overview || '',
        thumbnail: curEp?.still_path
          ? `https://image.tmdb.org/t/p/w780${curEp.still_path}`
          : details.backdrop_path
            ? `https://image.tmdb.org/t/p/w1280${details.backdrop_path}`
            : null,
        createdAt: curEp?.air_date || details.first_air_date || null,
        rating: details.vote_average ? Number(details.vote_average).toFixed(1) : null,
        genres: Array.isArray(details.genres) ? details.genres.map((g: any) => g.name) : [],
      },
      seasons,
      episodes,
      seasonNum: season,
      episodeNum: episode,
      servers: [
        { name: 'Cinemaos', url: `https://cinemaos.tech/player/${externalId}/${season}/${episode}`, category: 'embed' },
        { name: 'eazyfastv2', url: `https://eazyfastplay.pages.dev/v2/?id=${externalId}&type=tv&s=${season}&e=${episode}`, category: 'embed' },
        { name: 'eazyfast', url: `https://eazyfastplay.pages.dev/?id=${externalId}&type=tv&s=${season}&e=${episode}`, category: 'embed' },
        { name: 'VidFast', url: `https://vidfast.pro/tv/${externalId}/${season}/${episode}`, category: 'embed' },
        { name: '111Movies', url: `https://111movies.com/tv/${externalId}/${season}/${episode}`, category: 'embed' },
        { name: 'Smashy', url: `https://player.smashystream.com/tv/${externalId}?s=${season}&e=${episode}`, category: 'embed' },
        { name: 'VidCore', url: `https://vidcore.io/tv/${externalId}/${season}/${episode}?theme=242938&autoPlay=false&autoNext=true&poster=true&title=true&chromecast=true&watchParty=false&sub=en`, category: 'embed' },
        { name: 'CineSrc', url: `https://cinesrc.st/embed/tv/${externalId}?s=${season}&e=${episode}`, category: 'embed' },
        { name: 'MovieNerds', url: `https://movienerds.site/watch/tv/${externalId}?s=${season}&e=${episode}`, category: 'embed' },
        { name: 'AveroTV', url: `https://averotv.top/player.html?type=tv&id=${externalId}&season=${season}&episode=${episode}`, category: 'embed' },
      ],
    };
  }

  return { mode: null, item: null, servers: [] };
}

export async function fetchHashtagServer(
  env: PTubeEnv,
  name: string,
  age = 13
): Promise<{ videos: any[]; shorts: any[] }> {
  try {
    const res = await fetch(
      `${env.apiUrl}/api/videos/hashtag/${encodeURIComponent(name)}?age=${age}`,
      { headers: { 'X-User-Age': String(age) } }
    );
    if (!res.ok) return { videos: [], shorts: [] };
    const data: any = await res.json();
    return {
      videos: Array.isArray(data.videos) ? data.videos : [],
      shorts: Array.isArray(data.shorts) ? data.shorts : [],
    };
  } catch {
    return { videos: [], shorts: [] };
  }
}

export async function fetchPAuthProfile(env: PTubeEnv, userId: string): Promise<any | null> {
  const key = env.pauthServiceKey || env.pauthAnonKey;
  if (!env.pauthUrl || !key || !userId) return null;
  try {
    const res = await fetch(
      `${env.pauthUrl}/rest/v1/view1?select=id,name,username,avatar,official&id=eq.${encodeURIComponent(userId)}&limit=1`,
      {
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          Accept: 'application/json',
        },
      }
    );
    if (!res.ok) return null;
    const rows: any = await res.json();
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row) return null;
    return {
      id: row.id,
      name: row.name || row.username || 'Pixovia User',
      username: row.username || '',
      image: row.avatar || null,
      isOfficial: Boolean(row.official),
    };
  } catch {
    return null;
  }
}

export async function attachPAuthProfiles(env: PTubeEnv, items: any[], userIdField = 'userId'): Promise<any[]> {
  if (!items || items.length === 0) return [];
  const key = env.pauthServiceKey || env.pauthAnonKey;
  if (!env.pauthUrl || !key) return items;

  const userIds = Array.from(new Set(items.map((i) => i[userIdField]).filter(Boolean)));
  const userMap: Record<string, any> = {};

  if (userIds.length > 0) {
    try {
      const inList = userIds.map((id) => `"${String(id).replace(/"/g, '')}"`).join(',');
      const res = await fetch(
        `${env.pauthUrl}/rest/v1/view1?select=id,name,username,avatar,official&id=in.(${encodeURIComponent(inList)})`,
        {
          headers: {
            apikey: key,
            Authorization: `Bearer ${key}`,
            Accept: 'application/json',
          },
        }
      );
      if (res.ok) {
        const profiles: any = await res.json();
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
    } catch {}
  }

  return items.map((item) => ({
    ...item,
    User: item[userIdField] ? userMap[item[userIdField]] || null : null,
  }));
}

export async function fetchPlaylistServer(
  env: PTubeEnv,
  listId: string,
  age = 13
): Promise<{ playlist: any | null; videos: any[] }> {
  const dbKey = env.supabaseServiceKey || env.supabaseAnonKey;
  if (!env.supabaseUrl || !dbKey || !listId) {
    return { playlist: null, videos: [] };
  }

  const headers = { apikey: dbKey, Authorization: `Bearer ${dbKey}`, Accept: 'application/json' };
  try {
    const [albumRes, filesRes] = await Promise.all([
      fetch(
        `${env.supabaseUrl}/rest/v1/Album?select=*&id=eq.${encodeURIComponent(listId)}&limit=1`,
        { headers }
      ),
      fetch(
        `${env.supabaseUrl}/rest/v1/File?select=id,title,thumbnail,views,duration,is_shortz,tube,userId,createdAt,age,filterAlbum:_AlbumToFile!inner(A)&filterAlbum.A=eq.${encodeURIComponent(listId)}&age=lte.${age}&tube=eq.true&order=createdAt.asc&limit=100`,
        { headers }
      ),
    ]);

    const albumRows: any = albumRes.ok ? await albumRes.json() : [];
    const rawAlbum = Array.isArray(albumRows) ? albumRows[0] : null;
    if (!rawAlbum) return { playlist: null, videos: [] };

    const rawFiles: any = filesRes.ok ? await filesRes.json() : [];
    const fileList: any[] = Array.isArray(rawFiles) ? rawFiles : [];

    const enriched = await attachPAuthProfiles(env, [rawAlbum, ...fileList], 'userId');
    return {
      playlist: enriched[0],
      videos: enriched.slice(1),
    };
  } catch {
    return { playlist: null, videos: [] };
  }
}

export async function attachAlbumThumbnails(env: PTubeEnv, albums: any[]): Promise<any[]> {
  if (!albums || albums.length === 0) return [];
  const dbKey = env.supabaseServiceKey || env.supabaseAnonKey;
  if (!env.supabaseUrl || !dbKey) return albums;

  const headers = { apikey: dbKey, Authorization: `Bearer ${dbKey}`, Accept: 'application/json' };
  try {
    const albumIds = albums.map((a) => a.id).filter(Boolean);
    if (!albumIds.length) return albums;
    const inAlbums = albumIds.map((id) => `"${String(id).replace(/"/g, '')}"`).join(',');
    const linkRes = await fetch(
      `${env.supabaseUrl}/rest/v1/_AlbumToFile?select=A,B&A=in.(${encodeURIComponent(inAlbums)})&limit=200`,
      { headers }
    );
    if (!linkRes.ok) return albums;
    const links: any[] = await linkRes.json();
    if (!Array.isArray(links) || !links.length) return albums;

    const albumFirstFile: Record<string, string> = {};
    for (const row of links) {
      if (row.A && row.B && !albumFirstFile[row.A]) {
        albumFirstFile[row.A] = row.B;
      }
    }
    const fileIds = Array.from(new Set(Object.values(albumFirstFile)));
    if (!fileIds.length) return albums;

    const inFiles = fileIds.map((id) => `"${String(id).replace(/"/g, '')}"`).join(',');
    const fileRes = await fetch(
      `${env.supabaseUrl}/rest/v1/File?select=id,thumbnail&id=in.(${encodeURIComponent(inFiles)})`,
      { headers }
    );
    if (!fileRes.ok) return albums;
    const files: any[] = await fileRes.json();
    const thumbByFileId: Record<string, string | null> = {};
    if (Array.isArray(files)) {
      for (const f of files) {
        if (f.id && f.thumbnail) thumbByFileId[f.id] = f.thumbnail;
      }
    }

    return albums.map((a) => {
      const fid = albumFirstFile[a.id];
      return {
        ...a,
        thumbnail: a.thumbnail || (fid ? thumbByFileId[fid] || null : null),
      };
    });
  } catch {
    return albums;
  }
}

export async function fetchUserChannelServer(
  env: PTubeEnv,
  userId: string,
  age = 13,
  sort: 'latest' | 'popular' | 'oldest' = 'latest'
): Promise<{ channel: any | null; videos: any[]; shorts: any[]; playlists: any[] }> {
  const dbKey = env.supabaseServiceKey || env.supabaseAnonKey;
  const orderParam =
    sort === 'popular'
      ? 'views.desc.nullslast'
      : sort === 'oldest'
        ? 'createdAt.asc'
        : 'createdAt.desc';

  const [pauthProfile, filesRes, playlistsRes] = await Promise.all([
    fetchPAuthProfile(env, userId),
    env.supabaseUrl && dbKey
      ? fetch(
          `${env.supabaseUrl}/rest/v1/File?select=id,title,thumbnail,views,duration,is_shortz,tube,userId,createdAt,age&userId=eq.${encodeURIComponent(userId)}&tube=eq.true&age=lte.${age}&order=${orderParam}&limit=100`,
          { headers: { apikey: dbKey, Authorization: `Bearer ${dbKey}`, Accept: 'application/json' } }
        )
          .then((r) => (r.ok ? r.json() : []))
          .catch(() => [])
      : Promise.resolve([]),
    env.supabaseUrl && dbKey
      ? fetch(
          `${env.supabaseUrl}/rest/v1/Album?select=id,name,fileCount,userId,createdAt&userId=eq.${encodeURIComponent(userId)}&order=createdAt.desc&limit=50`,
          { headers: { apikey: dbKey, Authorization: `Bearer ${dbKey}`, Accept: 'application/json' } }
        )
          .then((r) => (r.ok ? r.json() : []))
          .catch(() => [])
      : Promise.resolve([]),
  ]);

  const rawFiles: any[] = Array.isArray(filesRes) ? filesRes : [];
  const rawPlaylists: any[] = Array.isArray(playlistsRes) ? playlistsRes : [];

  const channel = pauthProfile
    ? {
        id: pauthProfile.id || userId,
        name: pauthProfile.name || pauthProfile.username || 'Pixovia User',
        username: pauthProfile.username || '',
        image: pauthProfile.image || null,
        bio: pauthProfile.bio || '',
        isOfficial: Boolean(pauthProfile.isOfficial),
      }
    : rawFiles.length > 0 || rawPlaylists.length > 0
      ? {
          id: userId,
          name: 'Pixovia User',
          username: '',
          image: null,
          bio: '',
          isOfficial: false,
        }
      : null;

  const playlistsWithThumbs = await attachAlbumThumbnails(env, rawPlaylists);
  const attachUser = (item: any) => ({ ...item, User: channel });
  const videos = rawFiles.filter((f) => !f.is_shortz).map(attachUser);
  const shorts = rawFiles.filter((f) => Boolean(f.is_shortz)).map(attachUser);
  const playlists = playlistsWithThumbs.map(attachUser);

  return {
    channel,
    videos,
    shorts,
    playlists,
  };
}
