const STORAGE_KEY = 'ptube_watch_keywords';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'this', 'that', 'you', 'are', 'was',
  'have', 'has', 'not', 'but', 'all', 'can', 'out', 'new', 'one', 'two',
  'mp4', 'mkv', 'avi', 'mov', 'webm', 'm3u8', 'aac', 'x264', 'h264', 'h265',
  'hevc', '720p', '1080p', '480p', '360p', '2160p', '4k', 'hdrip', 'hdtc',
  'web', 'dl', 'full', 'video', 'watch', 'official', 'part', 'episode',
]);

interface KeywordEntry {
  count: number;
  likedScore: number;
  lastAt: number;
}

function readKeywords(): Record<string, KeywordEntry> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) || {} : {};
  } catch {
    return {};
  }
}

function writeKeywords(map: Record<string, KeywordEntry>): void {
  try {
    const entries = Object.entries(map)
      .sort((a, b) => {
        const sa = (a[1].count || 0) + (a[1].likedScore || 0) * 2;
        const sb = (b[1].count || 0) + (b[1].likedScore || 0) * 2;
        return sb - sa || (b[1].lastAt || 0) - (a[1].lastAt || 0);
      })
      .slice(0, 40);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {}
}

export function extractKeywords(text: string): string[] {
  const tokens = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w) && !/^\d+$/.test(w));
  return Array.from(new Set(tokens)).slice(0, 8);
}

export function recordWatchKeywords(title: string, liked = false): void {
  const words = extractKeywords(title);
  if (!words.length) return;
  const map = readKeywords();
  const now = Date.now();
  for (const w of words) {
    const cur = map[w] || { count: 0, likedScore: 0, lastAt: now };
    map[w] = {
      count: cur.count + (liked ? 0 : 1),
      likedScore: cur.likedScore + (liked ? 1 : 0),
      lastAt: now,
    };
  }
  writeKeywords(map);
}

export function getTopWatchKeywords(limit = 5): string[] {
  const map = readKeywords();
  return Object.entries(map)
    .sort((a, b) => {
      const sa = (a[1].count || 0) + (a[1].likedScore || 0) * 2;
      const sb = (b[1].count || 0) + (b[1].likedScore || 0) * 2;
      return sb - sa || (b[1].lastAt || 0) - (a[1].lastAt || 0);
    })
    .slice(0, limit)
    .map(([k]) => k);
}

export function getTopWatchKeyword(): string {
  return getTopWatchKeywords(1)[0] || '';
}
