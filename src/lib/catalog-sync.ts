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
  state: 'verified' | 'quote' | 'review' | 'missing' | 'unreachable' | 'unsupported';
  weightPrices?: Record<string, string>; stock?: Stock; amount?: number; currency?: string; link?: string;
};
type Obj = Record<string, unknown>;
const object = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const list = (v: unknown): unknown[] => Array.isArray(v) ? v : [v];
const compact = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const path = (u: URL) => u.origin + u.pathname.replace(/\/$/, '') + u.search;

// Rogue publishes metric labels in the comparison chart and imperial SKUs in JSON-LD.
const weights = [[4,9],[6,13],[8,18],[12,26],[16,35],[18,40],[20,44],[24,53],[28,62],
  [32,70],[36,80],[40,88],[44,97],[48,106],[56,124],[68,150],[80,176],[92,203]];
const weightsUrl = 'https://www.roguefitness.com/rogue-kettlebells';
const benchUrl = 'https://www.roguefitness.com/rogue-adjustable-bench-3-0';

function productNodes(html: string, page: URL, sku: string, specs: Obj, result: Check): Obj[] {
  const groups: Obj[] = [];
  let visible = '', hidden = 0, pageTitle = '', readingPageTitle = false;
  const titleTags = new Set(['h1', 'title']);
  const products: Obj[] = [];
  const meta = new Map<string,string>();
  let conflict = false;
  const primaryPrices: string[] = [];
  const currencies = new Set<string>();
  let heading = '', readingTitle = false;
  let script: string | null = null;
  const parser = new Parser({
    onopentag(name, attrs) {
      if (['script','style','noscript','svg'].includes(name)) hidden++;
      if (titleTags.has(name)) readingPageTitle = true;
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
    ontext(text) {
      if (!hidden) visible += text.trim() + ' ';
      if (readingPageTitle) pageTitle += text;
      if (readingTitle) heading += text;
      if (script !== null) script += text;
    },
    onclosetag(name) {
      if (['script','style','noscript','svg'].includes(name)) hidden--;
      if (titleTags.has(name)) readingPageTitle = false;
      if (name === 'h1') readingTitle = false;
      if (name !== 'script' || script === null) return;
      try {
        for (const root of list(JSON.parse(script))) {
          if (!object(root)) continue;
          for (const node of [root, ...list(root['@graph']), ...list(root.mainEntity)]) {
            if (object(node) && list(node['@type']).includes('ProductGroup')) groups.push(node);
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
  const host = page.hostname;
  const text = visible.replace(/\s+/g,' ');
  const siteOffer = (price: string, priceCurrency: string, availability?: string) =>
    [{ name: pageTitle, url: page.href, offers: { '@type':'Offer', price, priceCurrency, availability } }];
  if ((groups.length || sku) && ['www.concept2.com','www.roguefitness.com'].includes(host)) {
    if (!sku || groups.length !== 1 || products.length) return [];
    const group = groups[0];
    const samePage = (link: unknown) => {
      try {
        const u = new URL(String(link));
        return u.origin === page.origin && u.pathname === page.pathname;
      } catch { return false; }
    };
    if (!samePage(group.url)) return [];
    const all = list(group.hasVariant).filter(object);
    const variants = all.filter(v => v.sku === sku);
    if (variants.length !== 1) return [];
    const variant = variants[0], offers = list(variant.offers);
    const offer = offers[0];
    if (!object(offer) || offers.length !== 1 || offer.priceCurrency !== 'USD' ||
        !samePage(offer.url ?? variant.url) || (offer.sku != null && offer.sku !== sku)) return [];
    if (path(page) === benchUrl && (group.name !== 'Rogue Adjustable Bench 3.0' ||
        sku !== 'RF0959-2035C-MG-TXT-FP' || variant.url !== benchUrl+'?sku='+sku ||
        variant.name !== 'Rogue Adjustable Bench 3.0 - Rogue Red - Black - Premium Foam Pad')) return [];
    if (path(page) === weightsUrl) {
      if (sku !== 'IP0670-9' || group.name !== 'Rogue Kettlebells' || all.length !== weights.length) return [];
      const prices: Record<string,string> = {};
      for (const [kg,lb] of weights) {
        const code = 'IP0670-'+lb;
        const item = all.find(v => v.sku === code);
        if (!item || item.name !== lb+'LB Rogue Kettlebell' || item.url !== weightsUrl+'?sku='+code ||
            !text.includes(kg+'KG / '+lb+'LB')) return [];
        const entries = list(item.offers);
        const entry = entries[0];
        if (entries.length !== 1 || !object(entry) || entry['@type'] !== 'Offer' ||
            entry.priceCurrency !== 'USD' || (entry.sku != null && entry.sku !== code) ||
            (entry.url != null && entry.url !== item.url) || entry.priceValidUntil ||
            !/^\d{1,8}(\.\d{1,2})?$/.test(String(entry.price)) || !(Number(entry.price)>0)) return [];
        const key = kg+' kg · '+lb+' lb';
        const old = parseFloat(String(specs[key]));
        if (old && Math.abs(Number(entry.price)-old) > old*0.3) return [];
        prices[key] = entry.price+' USD';
      }
      result.weightPrices = prices;
    }
    return [{ name:variant.name, sku, url:page.href, offers:{ ...offer, url:page.href } }];
  }
  if (host === 'www.homefitness.com.sg' && page.pathname.startsWith('/pre-owned-equipment/')) {
    const m = text.match(/Availability: (In Stock|Out Of Stock) \$([\d,]+\.\d{2})\b/i);
    if (!m || !html.includes('SGD') || !/pre[- ]owned/i.test(text)) return [];
    return siteOffer(m[2].replaceAll(',',''),'SGD',m[1].toLowerCase()==='in stock'?'InStock':'OutOfStock');
  }
  if (host === 'lightinfitness.com' && sku === 'ZXP-DBPU-1000-GYWT') {
    const matches = [...text.matchAll(/ZXP-DBPU-1000-GYWT 10 pair · 1–10 kg [^€]{1,140}€[\d,.]+ €([\d,]+\.\d{2})\b/g)];
    if (matches.length !== 1 || !/LIF price excl\. VAT/i.test(text)) return [];
    return siteOffer(matches[0][1].replaceAll(',',''),'EUR');
  }
  if (host === 'www.olimpus-shop.com' && sku && currency === 'EUR' && amount && url === page.href &&
      text.includes('In stock SKU '+sku+' ') && html.includes('data-product-sku="'+sku+'"')) {
    return siteOffer(amount, currency, 'InStock');
  }
  if (host === 'myfitnessjunction.co.uk' && sku) {
    if (products.length !== 1 || products[0].url !== page.href) return [];
    const offer = products[0].offers;
    if (!object(offer) || offer.url !== page.href+'?variant='+sku || offer.priceCurrency !== 'GBP') return [];
    // The title and description disagree about the weight range. Do not promise stock.
    return siteOffer(String(offer.price), 'GBP');
  }
  if (!products.length && !amount && url && heading && primaryPrices.length === 1 && currencies.size === 1 && currencies.has('RON')) {
    const stock = text.match(/Disponibilitate: (In stoc|La comanda|Stoc epuizat) Cod produs:/i)?.[1]?.toLowerCase();
    const availability = stock === 'in stoc' ? 'InStock' : stock === 'la comanda' ? 'BackOrder' : stock === 'stoc epuizat' ? 'OutOfStock' : undefined;
    products.push({ name: heading, url, offers: { '@type':'Offer', price: primaryPrices[0], priceCurrency: 'RON', availability } });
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
  const specs = object(row.specs) ? row.specs : {};
  const sku = String(specs['SKU ofertă'] ?? specs['SKU producător'] ?? specs['Referință magazin'] ?? '');
  const result: Check = { state: 'verified' };
  const nodes = productNodes(html, url, sku, specs, result);
  if (!nodes.length && row.price_eur == null && row.listed_price_amount == null &&
      specs['Regim ofertă'] === 'La cerere' && path(url) === path(new URL(row.source_url)) &&
      ['bh.fitness','shuafitness.com','www.dhzfitness.com','www.gosportsart.com','www.impulsehealthtech.com'].includes(url.hostname)) {
    const model = compact(specs.Model);
    const title = compact(html.match(/<title\b[^>]*>([^<]+)<\/title>/i)?.[1]);
    if (model.length >= 4 && title.includes(model) && !/["']price["']\s*:\s*["']?[1-9]|product:price:amount|\d\s*(?:EUR|USD|RON|€|£)|[$€£]\s*\d/i.test(html)) return {state:'quote'};
  }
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
    const signal = AbortSignal.timeout(8500);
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
