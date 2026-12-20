import { createClient } from '@supabase/supabase-js';
import { getSessionUser } from '@/lib/session-server';
import { localizedJson } from '@/lib/json-response';
import { supplierWebsite } from '@/lib/supplier-contact';
import type { Database } from '@/types/database.generated';

export async function PUT(request: Request) {
  const session = await getSessionUser();
  if (!session) return localizedJson({ error: 'Neautorizat' }, { status: 401 });
  if (session.role !== 'supplier') return localizedJson({ error: 'Acces interzis.' }, { status: 403 });

  const body = await request.json().catch(() => null);
  const input = body?.catalogUrl;
  const catalogUrl = typeof input === 'string' ? supplierWebsite(input) : null;
  if (input !== null && (!catalogUrl?.startsWith('https://') || catalogUrl.length > 2048 || !/^https:\/\//i.test(input.trim()))) {
    return localizedJson({ error: 'Link HTTPS invalid.' }, { status: 400 });
  }
  const db = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const { data, error } = await db.from('supplier_profiles')
    .update({ catalog_url: catalogUrl })
    .eq('user_id', session.userId)
    .eq('status', 'approved')
    .in('business_type', ['equipment', 'both'])
    .select('catalog_url').maybeSingle();
  if (error) return localizedJson({ error: 'Eroare la salvare.' }, { status: 500 });
  if (!data) return localizedJson({ error: 'Acces interzis.' }, { status: 403 });
  return localizedJson({ catalogUrl: data.catalog_url });
}
