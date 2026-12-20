export interface SourceStatus {
  source_state?: string | null;
  source_stock?: string | null;
  source_checked_at?: string | null;
}

export default function SourceAvailability({ product, locale, detail = false }: {
  product: SourceStatus; locale: string; detail?: boolean;
}) {
  if (!product.source_checked_at) return null;
  const en = locale === 'en';
  const date = new Date(product.source_checked_at);
  const recent = Date.now() - date.getTime() < 48 * 3600000;
  if (recent && product.source_state === 'quote') return <p className="mt-2 text-sm text-anthracite-300">
    {en ? 'Request a quote and availability from the supplier.' : 'Solicită furnizorului prețul și disponibilitatea.'}
    {detail && <span className="block text-xs">{en ? 'Source checked' : 'Sursă verificată'} · {date.toLocaleString(locale)}</span>}
  </p>;
  const stock = recent && product.source_state === 'verified' ? product.source_stock : null;
  const labels: Record<string, string> = en
    ? { available: 'In stock', unavailable: 'Out of stock', preorder: 'On order' }
    : { available: 'În stoc', unavailable: 'Stoc epuizat', preorder: 'La comandă' };
  return <p className="mt-2 text-sm text-anthracite-300">
    <span className={stock === 'available' ? 'text-green-400' : 'text-gold-400'}>
      {stock && labels[stock] || (en ? 'Confirm availability with supplier' : 'Confirmă stocul cu furnizorul')}
    </span>
    {detail && <span className="block text-xs">
      {product.source_state === 'missing' && (en ? 'Source link unavailable. ' : 'Linkul sursă nu mai este disponibil. ')}
      {en ? 'Last check' : 'Ultima verificare'} · {date.toLocaleString(locale)}
      {(!recent || product.source_state !== 'verified') && (en ? ' · Price unconfirmed' : ' · Preț neconfirmat')}
    </span>}
  </p>;
}
