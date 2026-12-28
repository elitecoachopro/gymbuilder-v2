import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkSource } from '../../src/lib/catalog-sync.ts';

const row = { source_url: 'https://fitlife.ro/x450', name: 'Bandă X450', specs: { Model: 'X450' }, listed_price_amount: 100, listed_price_currency:'RON' };
function html(overrides={}, name='Treadmill X450') {
  const product = { '@type':'Product', name, offers: { '@type':'Offer', price:'95.00', priceCurrency:'RON', availability:'https://schema.org/InStock', ...overrides } };
  return '<script type="application/ld+json">'+JSON.stringify({'@graph':[product]})+'</script>';
}
const page = body => new Response(body, { headers:{'content-type':'text/html'} });
const run = body => checkSource(row, async () => page(body));

test('reads single structured offer, distinguishing availability from price', async () => {
  assert.deepEqual(await run(html()), {state:'verified', amount:95, currency:'RON', stock:'available'});
  assert.equal((await run(html({availability:'OutOfStock'}))).stock,'unavailable');
  assert.equal((await run(html({availability:'BackOrder'}))).stock,'preorder');
  assert.equal((await run(html({availability:undefined}))).stock,undefined);
});

test('rejects ambiguity, expired offers, currency changes and anomalous prices',async () => {
  for (const body of [html()+html(), html({},'X460'), html({price:'100,00'}), html({price:0}),html({price:131}),
    html({priceCurrency:'EUR'}),html({priceValidUntil:'2000-01-01'}), html({url:'/other'}), html({'@type':'AggregateOffer'}),
    '<html>captcha</html>', '<meta property="product:price:amount" content="101">'+html()]) {
    assert.deepEqual(await run(body), {state:'review'});
  }
});

test('permanent redirects require matching product and approved origin',async () => {
  const redirect = (status, location, body=html()) => checkSource(row,async u =>
    u.href===row.source_url ? new Response(null,{status,headers:{location}}) : page(body));
  assert.equal((await redirect(301,'/new')).link,'https://fitlife.ro/new');
  assert.equal((await redirect(302,'/new')).link,undefined);
  assert.equal((await redirect(301,'/new',html({},'other'))).state,'review');
  assert.equal((await redirect(301,'https://other.invalid/new')).state,'unsupported');
  assert.equal((await redirect(301,'http://fitlife.ro/new')).state,'unsupported');
});

test('missing and inaccessible links never imply out of stock', async () => {
  for (const status of [404,410,403,429,500]) {
    assert.deepEqual(await checkSource(row,async()=>new Response(null,{status})), {state:status===404||status===410?'missing':'unreachable'});
  }
  assert.deepEqual(await checkSource(row,async()=>{throw new Error('timeout')}),{state:'unreachable'});
});

test('Sportist primary price excludes upsells and does not infer inventory', async () => {
  const source_url='https://www.sportist.ro/x450';
  const markup='<meta property="og:url" content="'+source_url+'"><h1 itemprop="name">X450</h1><meta itemprop="priceCurrency" content="RON"><span itemprop="price" id="product-price-123-upsell" content="110"></span>';
  const parse = text => checkSource({...row,source_url},async()=>page(text));
  assert.equal((await parse(markup)).state,'review');
  assert.deepEqual(await parse(markup+'<span itemprop="price" id="product-price-456" content="90"></span>'),{state:'verified',amount:90,currency:'RON'});
});

test('only the exact configured variant on the same product page can supply the price', async () => {
  const url = 'https://www.concept2.com/ergs/strengtherg';
  const product = { source_url:url, name:'StrengthErg', specs:{ Model:'StrengthErg', 'SKU ofertă':'2890' } };
  const variant = (sku, price, link=url) => ({ sku, name:'StrengthErg', offers:{ '@type':'Offer', url:link, price, priceCurrency:'USD' } });
  const inspect = hasVariant => checkSource(product, async () => page('<script type="application/ld+json">'+
    JSON.stringify({'@type':'ProductGroup', url, hasVariant})+'</script>'));
  const selected = variant('2890',1350);
  assert.equal((await inspect([variant('other',1500),selected])).amount,1350);
  for (const variants of [[variant('other',1500)],[selected,selected],[variant('2890',100,url+'/kit')]]) {
    assert.equal((await inspect(variants)).state,'review');
  }
});

test('manufacturer without price requires matching model and explicit quote setting', async () => {
  const product = { source_url:'https://bh.fitness/x450', name:'X450', specs:{ Model:'X450','Regim ofertă':'La cerere' } };
  const inspect = body => checkSource(product, async () => page(body));
  assert.equal((await inspect('<title>BH X450</title>')).state,'quote');
  assert.equal((await inspect('<title>BH X550</title>')).state,'review');
  assert.equal((await inspect('<title>BH X450</title>999 EUR')).state,'review');
  delete product.specs['Regim ofertă'];
  assert.equal((await inspect('<title>BH X450</title>')).state,'review');
});

test('Sportist preorder overrides commented stock', async () => {
  const source_url='https://www.sportist.ro/x450';
  const result=await checkSource({...row,source_url},async()=>page(
    '<meta property="og:url" content="'+source_url+'"><h1 itemprop="name">Bandă X450</h1>'+
    '<span itemprop="price" id="product-price-18" content="95"></span><meta itemprop="priceCurrency" content="RON">'+
    '<!-- Disponibilitate: In stoc Cod produs: -->Disponibilitate: La comanda Cod produs: X450'));
  assert.equal(result.stock,'preorder');
});

test('Rogue bench must match both SKU and version', async () => {
  const url = 'https://www.roguefitness.com/rogue-adjustable-bench-3-0';
  const sku = 'RF0959-2035C-MG-TXT-FP';
  const source = {source_url:url,name:'Bench',specs:{Model:'Adjustable Bench 3.0','SKU ofertă':sku}};
  const inspect = version => checkSource(source,async()=>page('<script type="application/ld+json">'+JSON.stringify({
    '@type':'ProductGroup', name:'Rogue Adjustable Bench 3.0',url,hasVariant:[{
      sku,url:url+'?sku='+sku,name:'Rogue Adjustable Bench '+version+' - Rogue Red - Black - Premium Foam Pad',
      offers:[{'@type':'Offer',price:595,priceCurrency:'USD'}]
    }]
  })+'</script>'));
  assert.equal((await inspect('3.0')).amount,595);
  assert.equal((await inspect('3.1')).state,'review');
});

test('Rogue weights are matched by SKU, never order, and all prices must pass', async () => {
  const url = 'https://www.roguefitness.com/rogue-kettlebells';
  const specs = {'SKU ofertă':'IP0670-9'};
  const kg = [4,6,8,12,16,18,20,24,28,32,36,40,44,48,56,68,80,92];
  const lbs = [9,13,18,26,35,40,44,53,62,70,80,88,97,106,124,150,176,203];
  const chart = kg.map((w,i)=>w+'KG / '+lbs[i]+'LB').join(' ');
  const variants = lbs.map(lb=>({sku:'IP0670-'+lb,url:url+'?sku=IP0670-'+lb,name:lb+'LB Rogue Kettlebell',
    offers:[{'@type':'Offer',price:lb+20,priceCurrency:'USD'}]})).reverse();
  const inspect = () => checkSource({name:'Kettlebell',specs,source_url:url},async()=>page(chart+'<script type="application/ld+json">'+
    JSON.stringify({'@type':'ProductGroup',name:'Rogue Kettlebells',url,hasVariant:variants})+'</script>'));
  const result = await inspect();
  assert.equal(result.amount,29);
  assert.equal(result.weightPrices['92 kg · 203 lb'],'223 USD');
  specs['92 kg · 203 lb']='80 USD';
  assert.equal((await inspect()).state,'review');
  delete specs['92 kg · 203 lb'];
  variants.shift();
  assert.equal((await inspect()).state,'review');
});

test('Vercel pins the daily catalog job to Frankfurt independently of the project default', async () => {
  const { readFile } = await import('node:fs/promises');
  const config = JSON.parse(await readFile(new URL('../../vercel.json', import.meta.url), 'utf8'));
  const route = '/api/cron/catalog';
  assert.ok(config.crons.some(job => job.path === route && job.schedule === '0 4 * * *'));
  assert.deepEqual(config.functions['src/app'+route+'/route.ts'].regions, ['fra1']);
});

test('blocked supplier pages never report missing products or invented stock', async () => {
  for (const host of ['www.sportist.ro', 'www.olimpus-shop.com']) {
    const source = {...row, source_url:'https://'+host+'/equipment.html'};
    assert.deepEqual(await checkSource(source, async () => new Response('Forbidden', {status:403})),
      {state:'unreachable'});
  }
});

test('Olimpus uses the matching store SKU and published EUR amount', async () => {
  const source_url='https://www.olimpus-shop.com/ziva.html';
  const product={source_url,name:'ZIVA',specs:{'Referință magazin':'ID00000007576'}};
  const body='<title>ZIVA</title><meta property="og:url" content="'+source_url+'">'+
    '<meta property="product:price:amount" content="1990"><meta property="product:price:currency" content="EUR">'+
    '<div data-product-sku="ID00000007576">In stock SKU ID00000007576</div>';
  assert.deepEqual(await checkSource(product,async()=>page(body)),
    {state:'verified',stock:'available',amount:1990,currency:'EUR'});
});
