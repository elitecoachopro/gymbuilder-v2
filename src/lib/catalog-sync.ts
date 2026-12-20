import { Parser } from 'htmlparser2';

const hosts = new Set([
  'www.dhzfitness.com', 'shuafitness.com', 'www.impulsehealthtech.com', 'www.gosportsart.com',
  'www.roguefitness.com', 'bh.fitness', 'www.concept2.com', 'fitlife.ro', 'www.insportline.ro',
  'www.sportist.ro', 'gymsolutions-romania.com', 'www.homefitness.com.sg', 'johnpeterfitness.es',
  'lightinfitness.com', 'www.olimpus-shop.com', 'myfitnessjunction.co.uk',
]);
export type Source = {
  source_url: string; name: string; specs?: unknown;
  listed_price_amount?: number | null; listed_price_currency?: string | null; price_eur?: number | null;
};
type Stock = 'available' | 'unavailable' | 'preorder';
export type Check = {
  state: 'verified' | 'review' | 'missing' | 'unreachable' | 'unsupported';
  stock?: Stock; amount?: number; currency?: string; link?: string;
};
type Obj = Record<string, unknown>;
const object = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const list = (v: unknown): unknown[] => Array.isArray(v) ? v : [v];
const compact = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const path = (u: URL) => u.origin + u.pathname.replace(/\/$/, '') + u.search;

function productNodes(html: string, page: URL) {
  const products: Obj[] = [];
  const meta = new Map<string,string>();
  let conflict = false;
  const primaryPrices: string[] = [];
  const currencies = new Set<string>();
  let heading = '', readingTitle = false;
  let script: string | null = null;
  const parser = new Parser({
    onopentag(name, attrs) {
      if (page.hostname === 'www.sportist.ro') {
        if (name === 'h1' && attrs.itemprop === 'name') readingTitle = true;
        if (attrs.itemprop === 'price' && /^product-price-\d+$/.test(attrs.id)) primaryPrices.push(attrs.content);
        if (attrs.itemprop === 'priceCurrency') currencies.add(attrs.content);
      }
      if (name === 'meta' && attrs.property && attrs.content) {
        const key = attrs.property.toLowerCase();
        if (key.startsWith('product:') || ['og:url','og:title'].includes(key)) {
          if (meta.has(key) && meta.get(key) !== attrs.content) conflict = true;
          meta.set(key, attrs.content);
        }
      }
      if (name === 'script' && attrs.type?.toLowerCase() === 'application/ld+json') script = '';
    },
    ontext(text) { if (readingTitle) heading += text; if (script !== null) script += text; },
    onclosetag(name) {
      if (name === 'h1') readingTitle = false;
      if (name !== 'script' || script === null) return;
      try {
        for (const root of list(JSON.parse(script))) {
          if (!object(root)) continue;
          for (const node of [root, ...list(root['@graph']), ...list(root.mainEntity)]) {
            if (object(node) && list(node['@type']).includes('Product')) products.push(node);
          }
        }
      } catch { /* malformed structured data is not a price */ }
      script = null;
    },
  });
  parser.end(html);
  const amount = meta.get('product:price:amount');
  const currency = meta.get('product:price:currency');
  const url = meta.get('og:url');
  if (conflict) return [];
  if (!products.length && !amount && url && heading && primaryPrices.length === 1 && currencies.size === 1 && currencies.has('RON')) {
    products.push({ name: heading, url, offers: { '@type':'Offer', price: primaryPrices[0], priceCurrency: 'RON' } });
  }
  if (!products.length && amount && currency && url && meta.get('og:title')) {
    const status = meta.get('product:availability')?.toLowerCase();
    const availability = status === 'in stock' ? 'InStock' : status === 'out of stock' ? 'OutOfStock' : null;
    products.push({ name: meta.get('og:title'), url, offers: { '@type':'Offer', price:amount, priceCurrency:currency, availability } });
  }
  const offers = list(products[0]?.offers);
  const offer = offers[0];
  if (products.length === 1 && offers.length === 1 && object(offer)) {
    if ((amount && Number(amount) !== Number(offer.price)) || (currency && currency !== offer.priceCurrency)) return [];
    // The English and Spanish WooCommerce slugs describe the same item only when both sources agree.
    if (url && amount && currency && typeof offer.url === 'string' &&
        url.startsWith('https://johnpeterfitness.es/en/product/') &&
        url.replace('/en/product/', '/en/producto/') === offer.url && products[0].url === offer.url &&
        meta.get('product:retailer_item_id') === String(products[0].sku)) {
      products[0].url = offer.url = url;
    }
  }
  return products;
}

export function inspectOffer(row: Source, html: string, url: URL, permanent: boolean): Check {
  const nodes = productNodes(html, url);
  const review: Check = { state: 'review' };
  if (nodes.length !== 1) return review;
  const product = nodes[0];
  const model = compact(object(row.specs) ? row.specs.Model : '');
  const title = compact(product.name);
  const exact = title.length >= 6 && title === compact(row.name);
  const modelMatch = model.length >= 4 && [product.name, product.sku, product.mpn, product.model]
    .some(field => typeof field === 'string' && compact(field).includes(model));
  const moved = path(url) !== path(new URL(row.source_url));
  if (!exact && !modelMatch && (moved || model.length >= 4 || !title)) return review;
  const offers = list(product.offers);
  const offer = offers[0];
  if (offers.length !== 1 || !object(offer) || !list(offer['@type']).includes('Offer')) return review;
  if (!exact && !modelMatch && !offer.url && !product.url) return review;
  for (const link of [product.url, offer.url]) {
    if (link == null) continue;
    try {
      if (typeof link !== 'string' || path(new URL(link, url)) !== path(url)) return review;
    } catch { return review; }
  }
  if (offer.priceValidUntil && !(Date.parse(String(offer.priceValidUntil).slice(0,10) + 'T23:59:59Z') >= Date.now())) return review;
  if (offer.price == null && (row.listed_price_amount ?? row.price_eur) != null) return review;
  const result: Check = { state: 'verified' };
  if (moved && permanent) result.link = url.href;
  const availability = String(offer.availability).split('/').pop();
  if (availability === 'InStock') result.stock = 'available';
  if (['OutOfStock','SoldOut','Discontinued'].includes(availability ?? '')) result.stock = 'unavailable';
  if (['PreOrder','BackOrder'].includes(availability ?? '')) result.stock = 'preorder';
  const previous = row.listed_price_amount ?? row.price_eur;
  const currency = String(offer.priceCurrency ?? '').toUpperCase();
  const amount = Number(offer.price);
  if (offer.price != null) {
    if (!/^\d{1,8}(\.\d{1,2})?$/.test(String(offer.price)) || !(amount > 0) ||
        !/^[A-Z]{3}$/.test(currency) || !Intl.supportedValuesOf('currency').includes(currency) ||
        (row.listed_price_currency && row.listed_price_currency !== currency) ||
        (row.price_eur != null && currency !== 'EUR') ||
        (previous && Math.abs(amount - previous) > previous * 0.3)) return review;
    result.amount = amount;
    result.currency = currency;
  }
  return result.stock || result.amount ? result : review;
}

export async function checkSource(row: Source, request = fetch): Promise<Check> {
  try {
    let url = new URL(row.source_url);
    const origin = url.origin;
    const signal = AbortSignal.timeout(6000);
    let permanent = true;
    for (let hop = 0; hop <= 3; hop++) {
      if (url.protocol !== 'https:' || url.port || url.username || url.password ||
          !hosts.has(url.hostname) || origin !== url.origin || url.pathname === '/') return { state: 'unsupported' };
      const response = await request(url, { signal, redirect: 'manual', cache: 'no-store',
        headers: { Accept: 'text/html', 'User-Agent': 'GymBuilderCatalog/1.0 (+https://www.gymbuilder.app)' } });
      if (response.status !== 200 || !response.headers.get('content-type')?.includes('text/html')) {
        await response.body?.cancel();
        const location = response.headers.get('location');
        if (location && [301,302,303,307,308].includes(response.status)) {
          permanent &&= [301,308].includes(response.status);
          url = new URL(location, url);
          continue;
        }
        return { state: [404,410].includes(response.status) ? 'missing' : 'unreachable' };
      }
      const reader = response.body?.getReader();
      if (!reader) break;
      const decoder = new TextDecoder();
      let html = '', size = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 4000000) { await reader.cancel(); return { state: 'review' }; }
        html += decoder.decode(value, { stream: true });
      }
      return inspectOffer(row, html + decoder.decode(), url, permanent);
    }
  } catch { return { state: 'unreachable' }; }
  return { state: 'review' };
}
