import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { api, origin, fixtureUser, fixtureSupplier, fixtureProduct, login, cleanupUsers } from './helpers.mjs';

async function record(session_id,path,kind='view',source='instagram',cookie='') {
  const response=await fetch(origin+'/api/analytics/events',{
    method:'POST',headers:{origin,cookie,'content-type':'application/json'},
    body:JSON.stringify({session_id,path,kind,source,consent:'all',event_id:randomUUID()}),
  });
  return response.json();
}
async function report(cookie) {
  const response=await api('/api/analytics/report?days=30',{cookie});
  assert.equal(response.status,200);
  return (await response.json()).summary;
}
const contact=(supplierId,productId,session_id)=>({
  name:'Local Client',email:'local@example.test',message:'Test only',supplierId,productId,
  idempotencyKey:randomUUID(),traffic:{session_id,source:'instagram',consent:'all'}
});

test('landing to catalog to item to supplier: repeat clicks and enquiry retries convert once',async t=>{
  const owner=await fixtureSupplier(),admin=await fixtureUser('admin');
  t.after(()=>cleanupUsers([owner,admin]));
  const product=await fixtureProduct(owner.supplierId), session=randomUUID();
  const supplierCookie=await login(owner), adminCookie=await login(admin);
  const before=(await report(adminCookie)).journey;
  const item='/products/'+product.id, supplier='/suppliers/'+owner.supplierId;
  for(const path of ['/','/products',item,item,supplier]) assert.equal((await record(session,path)).recorded,true);
  for(const kind of ['phone','phone','whatsapp','email','website']) assert.equal((await record(session,supplier,kind)).recorded,true);
  const body=contact(owner.supplierId,product.id,session);
  for(let n=0;n<2;n++) assert.equal((await api('/api/contact/supplier',{body})).status,200);
  const summary=await report(supplierCookie);
  assert.deepEqual(summary.journey,{sessions:1,catalog:0,profiles:1,products:1,contacts:1,clicks:1,requests:1,saved:1});
  assert.deepEqual(summary.journey_sources,[{entry_source:'instagram',...summary.journey}]);
  assert.equal(JSON.stringify(summary).includes(session),false);
  assert.equal(JSON.stringify(summary).includes(body.email),false);
  const after=(await report(adminCookie)).journey;
  for(const key of Object.keys(after)) assert.equal(after[key]-before[key],1,key);
});

test('ignore earlier contacts, unrelated products, other suppliers, other sessions and fake enquiries',async t=>{
  const owner=await fixtureSupplier(),other=await fixtureSupplier();
  t.after(()=>cleanupUsers([owner,other]));
  const first=await fixtureProduct(owner.supplierId),second=await fixtureProduct(owner.supplierId);
  const session=randomUUID(), path='/products/'+first.id;
  await record(session,path,'phone');
  await record(session,path);
  await record(session,'/products/'+second.id,'email');
  await record(session,'/suppliers/'+other.supplierId,'website');
  await record(randomUUID(),path,'whatsapp');
  assert.equal((await record(session,path,'enquiry')).error,'Invalid event');
  const body=contact(owner.supplierId,first.id,session);
  body.traffic.consent='essential';
  assert.equal((await api('/api/contact/supplier',{body})).status,200);
  const summary=await report(await login(owner));
  assert.equal(summary.journey.products,1);
  assert.equal(summary.journey.contacts,0);
  assert.equal(summary.journey.saved,0);
  assert.equal((await report(await login(other))).journey.contacts,0);
});

test('direct product entry and saved request without any link click',async t=>{
  const owner=await fixtureSupplier();
  t.after(()=>cleanupUsers([owner]));
  const product=await fixtureProduct(owner.supplierId), session=randomUUID();
  await record(session,'/products/'+product.id);
  const body=contact(owner.supplierId,null,session);
  assert.equal((await api('/api/contact/supplier',{body})).status,200);
  const result=await report(await login(owner));
  assert.deepEqual(result.journey,{sessions:1,catalog:0,profiles:0,products:1,contacts:1,clicks:0,requests:1,saved:1});
});
