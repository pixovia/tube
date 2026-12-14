export interface SubscribedChannelMeta {
  name?: string;
  image?: string | null;
}

interface PTubePrefs {
  subscribedChannels?: string[];
  subscribedChannelMeta?: Record<string, SubscribedChannelMeta>;
  [key: string]: any;
}

function readPrefs(): PTubePrefs {
  try {
    const raw = localStorage.getItem('ptube_user_prefs');
    return raw ? JSON.parse(raw) || {} : {};
  } catch {
    return {};
  }
}

function writePrefs(prefs: PTubePrefs): void {
  try {
    localStorage.setItem('ptube_user_prefs', JSON.stringify(prefs));
    window.dispatchEvent(new CustomEvent('ptube-subs-updated'));
  } catch {}
}

export function getSubscribedChannelIds(): string[] {
  const prefs = readPrefs();
  return Array.isArray(prefs.subscribedChannels) ? prefs.subscribedChannels.filter(Boolean) : [];
}

export function getSubscribedChannelMeta(id: string): SubscribedChannelMeta {
  const prefs = readPrefs();
  return (prefs.subscribedChannelMeta && prefs.subscribedChannelMeta[id]) || {};
}

export function isChannelSubscribed(channelId: string, legacyName?: string): boolean {
  const subs = getSubscribedChannelIds();
  if (channelId && subs.includes(channelId)) return true;
  if (legacyName && subs.includes(legacyName)) return true;
  return false;
}

export function toggleChannelSubscription(
  channelId: string,
  channelName?: string,
  channelImage?: string | null
): boolean {
  const targetId = String(channelId || channelName || '').trim();
  if (!targetId) return false;

  const prefs = readPrefs();
  let subs = Array.isArray(prefs.subscribedChannels) ? [...prefs.subscribedChannels] : [];
  const meta: Record<string, SubscribedChannelMeta> = prefs.subscribedChannelMeta || {};

  const wasSubscribed =
    subs.includes(targetId) || Boolean(channelName && subs.includes(channelName));

  if (wasSubscribed) {
    subs = subs.filter((s) => s !== targetId && s !== channelName);
  } else {
    subs.push(targetId);
    if (channelName || channelImage) {
      meta[targetId] = {
        name: channelName || meta[targetId]?.name,
        image: channelImage ?? meta[targetId]?.image ?? null,
      };
    }
  }

  prefs.subscribedChannels = Array.from(new Set(subs));
  prefs.subscribedChannelMeta = meta;
  writePrefs(prefs);
  return !wasSubscribed;
}
