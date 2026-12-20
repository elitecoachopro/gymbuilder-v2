import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { db, fixtureSupplier, fixtureProduct, cleanupUsers, api } from './helpers.mjs';

async function apply(snapshot, observation) {
  const { data,error } = await db.rpc('apply_catalog_check',{snapshot,observation});
  assert.ifError(error);
  return data;
}

test('editorial prices, stock and link are updated atomically and stale writes are ignored', async t => {
  const base = 'https://fitlife.ro/' + randomUUID();
  const { data: supplier,error } = await db.from('supplier_profiles').insert({
    user_id:null, company_name:'Local sync fixture', country:'Romania',city:'Bucharest',status:'approved',
    verified:false, listing_source_url:base,
  }).select('id').single();
  assert.ifError(error);
  t.after(async()=>{
    assert.ifError((await db.from('products').delete().eq('supplier_id',supplier.id)).error);
    assert.ifError((await db.from('supplier_profiles').delete().eq('id',supplier.id)).error);
  });
  const product = await fixtureProduct(supplier.id,{source_url:base+'/old',listed_price_amount:100,listed_price_currency:'EUR'});
  const next = {state:'verified',stock:'unavailable',amount:95,currency:'EUR',link:base+'/new'};
  assert.equal(await apply(product,next),true);
  assert.equal(await apply(product,next),false);
  const read = async () => (await (await api('/api/products/'+product.id)).json()).product;
  const updated = await read();
  assert.equal(updated.price_eur,95);
  assert.equal(updated.listed_price_amount,95);
  assert.equal(updated.source_url,next.link);
  assert.equal(updated.source_stock,'unavailable');
  assert.equal(await apply(updated,{state:'missing'}),true);
  const missing = await read();
  assert.equal(missing.source_stock,null);
  assert.equal(missing.price_eur,95);
  assert.equal(missing.source_url,next.link);
  assert.equal(missing.status,'active');
});

test('supplier-owned products cannot be changed and cron is private', async t => {
  assert.equal((await api('/api/cron/catalog')).status,401);
  const owner = await fixtureSupplier();
  t.after(()=>cleanupUsers([owner]));
  const product = await fixtureProduct(owner.supplierId,{source_url:'https://fitlife.ro/'+randomUUID()});
  assert.equal(await apply(product,{state:'verified',stock:'available',amount:90,currency:'EUR'}),false);
});
