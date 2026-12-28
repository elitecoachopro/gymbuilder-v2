import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database.generated';
import { checkSource } from '@/lib/catalog-sync';

export const preferredRegion = 'fra1';
export const maxDuration = 60;
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== 'Bearer ' + secret) {
    return new Response(null, { status: 401 });
  }
  const db = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const deadline = Date.now() + 47000;
  const cutoff = new Date(Date.now() - 20 * 3600000).toISOString();
  const { data, error } = await db.from('products')
    .select('id,name,specs,source_url,source_checked_at,price_eur,listed_price_amount,listed_price_currency,supplier_profiles!inner(user_id,status)')
    .is('supplier_profiles.user_id', null).eq('supplier_profiles.status','approved')
    .in('status',['active','featured']).not('source_url','is',null)
    .or('source_checked_at.is.null,source_checked_at.lt.' + cutoff)
    .order('source_checked_at',{ nullsFirst: true }).order('id').limit(200);
  if (error) return Response.json({ error: error.code }, { status: 500 });
  const stats = { pending: data.length, verified: 0, quote: 0, review: 0, missing: 0, unreachable: 0, unsupported: 0, failed: 0, skipped: 0 };
  // Serialize requests per domain while unrelated suppliers run concurrently.
  const unreachableByHost = new Map<string, number>();
  const groups = new Map<string, typeof data>();
  for (const row of data) {
    const host = URL.canParse(row.source_url ?? '') ? new URL(row.source_url!).host : '';
    if (!groups.has(host)) groups.set(host, []);
    groups.get(host)!.push(row);
  }
  const queue = [...groups.values()].sort((a,b) => b.length - a.length);
  async function worker() {
    while (queue.length && Date.now() < deadline) {
      const group = queue.shift()!;
      const row = group.shift()!;

      if (!row.source_url) continue;
      const observation = await checkSource({ ...row, source_url: row.source_url });
      if (observation.state === 'unreachable') {
        const host = URL.canParse(row.source_url) ? new URL(row.source_url).hostname : 'invalid';
        unreachableByHost.set(host, (unreachableByHost.get(host) ?? 0) + 1);
      }
      if (group.length) queue.push(group);
      const result = await db.rpc('apply_catalog_check', { snapshot: row, observation });
      stats.pending--;
      if (result.error) stats.failed++;
      else if (!result.data) stats.skipped++;
      else stats[observation.state]++;
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker));
  console.info('Catalog sync', {
    ...stats, region: process.env.VERCEL_REGION ?? 'local',
    unreachableByHost: Object.fromEntries(unreachableByHost),
  });
  return Response.json(stats, { status: stats.failed ? 500 : 200 });
}
