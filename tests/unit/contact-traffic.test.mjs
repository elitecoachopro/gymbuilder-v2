import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createContactSender } from '../../src/lib/contact-sender.ts';

test('supplier sender includes only permitted attribution and respects consent changes on retry', async t => {
  const values = new Map();
  for (const key of ['localStorage','sessionStorage']) {
    const original = Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value:{getItem:k=>values.get(k)??null}});
    t.after(()=>{if(original) Object.defineProperty(globalThis,key,original); else delete globalThis[key];});
  }
  const session_id=randomUUID();
  values.set('gb_session_id',session_id);
  values.set('gb_analytics_source','tiktok');
  const sent=[];
  const fetcher=async (_url,opts)=>{sent.push(JSON.parse(opts.body)); return new Response(null,{status:503});};
  const form=createContactSender('/api/contact/supplier',fetcher);
  const body={name:'Local',message:'Test'};
  await form(body);
  values.set('gymbuilder_cookie_consent','all');
  await form(body);
  await createContactSender('/api/contact',fetcher)(body);
  values.set('gymbuilder_cookie_consent','essential');
  await form(body);
  assert.deepEqual(sent[1].traffic,{source:'tiktok',session_id,consent:'all'});
  for(const i of [0,2,3]) assert.ok(!('traffic' in sent[i]));
  assert.equal(sent[1].idempotencyKey,sent[3].idempotencyKey);
});
