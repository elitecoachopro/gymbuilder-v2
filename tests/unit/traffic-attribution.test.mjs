import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trafficSource, trafficContact } from '../../src/lib/traffic-attribution.ts';

test('traffic attribution reduces campaigns and referrers to fixed categories', () => {
  assert.equal(trafficSource('?utm_source=Instagram&email=secret', '', 'https://www.gymbuilder.app'), 'instagram');
  assert.equal(trafficSource('?fbclid=private-click-id', '', 'https://www.gymbuilder.app'), 'facebook');
  assert.equal(trafficSource('', 'https://l.facebook.com/path?secret=yes', 'https://www.gymbuilder.app'), 'facebook');
  assert.equal(trafficSource('', 'https://www.google.ro/search?q=secret', 'https://www.gymbuilder.app'), 'google');
  assert.equal(trafficSource('', 'https://www.gymbuilder.app/products', 'https://www.gymbuilder.app'), 'direct');
  assert.equal(trafficSource('?utm_source=custom-private-name', '', 'https://www.gymbuilder.app'), 'campaign');
  assert.equal(trafficSource('', 'https://facebook.com.evil.test/', 'https://www.gymbuilder.app'), 'referral');
  assert.equal(trafficSource('', '', 'https://www.gymbuilder.app'), 'direct');
});

test('contact tracking classifies links without collecting numbers or messages', () => {
  assert.equal(trafficContact('tel:+40700000000'), 'phone');
  assert.equal(trafficContact('https://wa.me/40700000000?text=private'), 'whatsapp');
  assert.equal(trafficContact('https://api.whatsapp.com/send?phone=40700000000'), 'whatsapp');
  for (const link of ['mailto:private@example.com', 'https://whatsapp.com.evil.test/', 'https://example.com/wa.me/', 'javascript:alert(1)', '/suppliers']) assert.equal(trafficContact(link), null);
});

test('campaign tags, app referrers and click IDs identify the four platforms', () => {
  const origin = 'https://www.gymbuilder.app';
  for (const [query, referrer, platform] of [
    ['?utm_source=ig&fbclid=1', 'https://facebook.com', 'instagram'],
    ['?fbclid=1', 'https://l.instagram.com/', 'instagram'],
    ['?igsh=abc', '', 'instagram'],
    ['', 'android-app://com.instagram.android', 'instagram'],
    ['?UTM_SOURCE=Facebook_Ads', '', 'facebook'],
    ['', 'https://lm.facebook.com/', 'facebook'],
    ['?utm_source=tt', '', 'tiktok'],
    ['?ttclid=123', '', 'tiktok'],
    ['', 'https://vm.tiktok.com/short', 'tiktok'],
    ['', 'android-app://com.zhiliaoapp.musically', 'tiktok'],
    ['?gclid=123', '', 'google'], ['?gbraid=123', '', 'google'], ['?wbraid=123', '', 'google'],
    ['?utm_source=google-ads', '', 'google'],
    ['', 'https://www.google.co.uk/', 'google'],
    ['', 'https://google.com.evil.example/', 'referral'],
    ['', 'https://www.tiktok.com.evil.example/', 'referral'],
    ['?utm_source=constructor', '', 'campaign'], ['?ttclid=&fbclid=', '', 'direct'],
  ]) assert.equal(trafficSource(query,referrer,origin),platform,query+referrer);
});

test('internal steps keep first attribution and a different external entry starts a fresh session', async () => {
  const {trafficSession} = await import('../../src/lib/traffic-attribution.ts');
  const map = new Map();
  const storage = { getItem:key=>map.get(key)??null, setItem:(key,value)=>map.set(key,value) };
  const landing = trafficSession(storage,'instagram',true);
  assert.deepEqual(trafficSession(storage,'direct',false),landing);
  assert.deepEqual(trafficSession(storage,'google',false),landing);
  assert.deepEqual(trafficSession(storage,'direct',true),landing);
  const next = trafficSession(storage,'tiktok',true);
  assert.notEqual(next.session,landing.session);
  assert.equal(next.source,'tiktok');
  assert.deepEqual(trafficSession(storage,'tiktok',true),next);
});
