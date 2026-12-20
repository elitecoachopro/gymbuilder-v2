import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api, fixtureSupplier, login, cleanupUsers, db } from './helpers.mjs';

test('approved equipment supplier publishes, replaces and removes a catalog without products', async t => {
  const owner = await fixtureSupplier();
  t.after(() => cleanupUsers([owner]));
  const cookie = await login(owner);
  const put = catalogUrl => api('/api/supplier/catalog', { method: 'PUT', cookie, body: { catalogUrl } });
  for (const url of ['https://example.org/catalog.pdf', 'https://example.org/equipment', null]) {
    assert.equal((await put(url)).status, 200);
    const profile = await api('/api/suppliers/' + owner.supplierId);
    assert.equal((await profile.json()).supplier.catalog_url, url);
    const dashboard = await (await api('/api/supplier/products', { cookie })).json();
    assert.equal(dashboard.catalogUrl, url);
    assert.equal(dashboard.products.length, 0);
  }
  for (const invalid of ['http://example.org', 'javascript:void(0)', 'https://user:pass@example.org', undefined]) {
    assert.equal((await put(invalid)).status, 400);
  }
  const { error } = await db.from('supplier_profiles').update({ business_type: 'service', service_categories: ['repairs'], service_areas: 'București' }).eq('id', owner.supplierId);
  assert.ifError(error);
  assert.equal((await put('https://example.org/')).status, 403);
});

test('pending profiles cannot publish a catalog', async t => {
  const pending = await fixtureSupplier('pending');
  t.after(() => cleanupUsers([pending]));
  const response = await api('/api/supplier/catalog', { cookie: await login(pending), method: 'PUT', body: { catalogUrl: 'https://example.org/' } });
  assert.equal(response.status, 403);
});

test('CSV preview shows capacity and only explicit confirmation can insert within quota', async t => {
  const owner = await fixtureSupplier();
  t.after(() => cleanupUsers([owner]));
  const cookie = await login(owner);
  const csvContent = 'name,price,category,condition\n' + [1,2,3,4].map(n => 'Test product '+n+',100,strength,new').join('\n');
  const submit = confirm => api('/api/supplier/products/import', { cookie, body: { csvContent, confirm } });
  const preview = await (await submit('false')).json();
  assert.equal(preview.remaining, 3);
  assert.equal(preview.valid, 4);
  assert.equal((await submit(true)).status, 403);
  assert.equal((await (await api('/api/supplier/products', { cookie })).json()).products.length, 0);
});
