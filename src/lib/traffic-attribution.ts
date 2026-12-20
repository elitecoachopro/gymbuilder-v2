export const trafficSources = ['direct', 'facebook', 'instagram', 'google', 'bing', 'email', 'tiktok', 'linkedin', 'campaign', 'referral', 'unknown'] as const;
export type TrafficSource = typeof trafficSources[number];

const aliases = new Map<string, TrafficSource>([
  ['fb','facebook'], ['facebook','facebook'], ['facebookads','facebook'], ['facebook.com','facebook'],
  ['ig','instagram'], ['instagram','instagram'], ['instagramads','instagram'], ['instagram.com','instagram'],
  ['tt','tiktok'], ['tik tok','tiktok'], ['tiktok','tiktok'], ['tiktokads','tiktok'], ['tiktok.com','tiktok'],
  ['google','google'], ['googleads','google'], ['google.com','google'], ['google.ro','google'], ['adwords','google'],
  ['bing','bing'], ['email','email'], ['newsletter','email'], ['linkedin','linkedin'],
]);

function referringPlatform(referrer: string, origin: string): TrafficSource {
  try {
    const url = new URL(referrer);
    if (url.origin === origin) return 'direct';
    const host = url.hostname.toLowerCase().replace(/\.$/, '');
    if (url.protocol === 'android-app:') {
      if (host === 'com.instagram.android') return 'instagram';
      if (host === 'com.facebook.katana') return 'facebook';
      if (host === 'com.zhiliaoapp.musically') return 'tiktok';
      if (host === 'com.google.android.googlequicksearchbox') return 'google';
      return 'referral';
    }
    if (!['https:', 'http:'].includes(url.protocol)) return 'referral';
    for (const [domain, category] of [
      ['facebook.com', 'facebook'], ['fb.com', 'facebook'], ['instagram.com', 'instagram'],
      ['bing.com', 'bing'], ['tiktok.com', 'tiktok'], ['linkedin.com', 'linkedin'],
      ['googleadservices.com', 'google'], ['google.com', 'google'],
    ] as const) {
      if (host === domain || host.endsWith('.' + domain)) return category;
    }
    if (/^(?:www\.|images\.|news\.)?google\.(?:[a-z]{2}|(?:co|com)\.[a-z]{2})$/.test(host)) return 'google';
    return 'referral';
  } catch { return 'direct'; }
}

export function trafficSource(search: string, referrer: string, origin: string): TrafficSource {
  const params = new URLSearchParams();
  new URLSearchParams(search).forEach((value, key) => params.set(key.toLowerCase(), value.trim().toLowerCase()));
  const source = params.get('utm_source');
  const tagged = source && aliases.get(source.replace(/[-_]/g, ''));
  if (tagged) return tagged;
  const referred = referringPlatform(referrer, origin);
  if (params.get('ttclid')) return 'tiktok';
  if (['gclid','gbraid','wbraid'].some(key => params.get(key))) return 'google';
  // Instagram can also send fbclid. Prefer a specific Meta platform over a shared click ID.
  if (params.get('igshid') || params.get('igsh') || referred === 'instagram') return 'instagram';
  if (params.get('fbclid') || referred === 'facebook') return 'facebook';
  if (referred !== 'direct' && referred !== 'referral') return referred;
  return source ? 'campaign' : referred;
}

export function trafficSession(storage: Pick<Storage, 'getItem' | 'setItem'>, incoming: TrafficSource, entry: boolean) {
  const previous = storage.getItem('gb_analytics_source') as TrafficSource | null;
  let session = storage.getItem('gb_session_id');
  const newEntry = entry && incoming !== 'direct' && incoming !== previous;
  if (!session || !previous || !trafficSources.includes(previous) || newEntry) {
    session = crypto.randomUUID();
    storage.setItem('gb_session_id', session);
    storage.setItem('gb_analytics_source', incoming);
    return { session, source: incoming };
  }
  return { session, source: previous };
}

export function trafficContact(href: string): 'phone' | 'whatsapp' | null {
  if (/^tel:\+?[\d\s()-]+$/i.test(href)) return 'phone';
  try {
    const url = new URL(href);
    if (!['https:', 'http:'].includes(url.protocol)) return null;
    if (url.hostname === 'wa.me' || url.hostname === 'whatsapp.com' || url.hostname.endsWith('.whatsapp.com')) return 'whatsapp';
  } catch {}
  return null;
}
