import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import { decodeReplyFragment } from '../reservation-reply.js';

const source = await readFile(new URL('../server/studiob-apps-script.gs', import.meta.url), 'utf8');
function app(at = '2026-12-02T18:00:00Z') {
  const sent = [], records = {};
  const deps = {
    Date: class extends Date { static now() { return Date.parse(at); } },
    ContentService: { MimeType: {JSON:'json'}, createTextOutput: value => ({setMimeType: () => JSON.parse(value)}) },
    Utilities: {DigestAlgorithm:{SHA_256: 'sha256'}, Charset:{UTF_8:'utf8'},
      formatDate: () => '2026-12-02 15:45',
      computeDigest: (alg, value) => createHash(alg).update(value).digest(),
      base64EncodeWebSafe: value => Buffer.from(value).toString('base64url') },
    PropertiesService: {getScriptProperties: () => ({ getProperties: () => ({...records}),
      deleteProperty: key => delete records[key],
      setProperty: (key, val) => { records[key] = val; } })},
    MailApp: {getRemainingDailyQuota: () => 100, sendEmail: msg => sent.push(msg)},
    LockService: {getScriptLock: () => ({tryLock: () => true, releaseLock(){}})}
  };
  const submit = runInNewContext(source + '\ndoPost', deps);
  const post = data => submit({postData:{contents:JSON.stringify(data)}});
  return {deps,post,sent,records};
}
const booking = {requestId:randomUUID(),name:'Öykü Test',email:'guest@example.com',phone:'03000000000',
  note:'Ein Test',date:'2026-12-04',time:'19:30',guests:2,language:'tr',website:''};

test('fixed owner receives one mail with guest reply-to and a working private answer link', () => {
  const {post,sent,records} = app();
  assert.deepEqual(post(booking), {success:true,requestId:booking.requestId});
  assert.deepEqual(post(booking), {success:true,requestId:booking.requestId});
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to,'studio.b.bln@gmail.com');
  assert.equal(sent[0].replyTo,booking.email);
  assert.equal(sent[0].cc,undefined);
  const link = new URL(sent[0].body.match(/https:\/\/studiob\.bar\/reply\.html#v1=\S+/)[0]);
  const reply = decodeReplyFragment(link.hash);
  assert.equal(reply.language,'tr');
  assert.equal(reply.name,booking.name);
  assert.equal(reply.email,booking.email);
  assert.equal(post({...booking,date:'2026-12-05'}).code,'conflict');
  assert.doesNotMatch(JSON.stringify(records), /guest@example.com|Öykü|03000000000/);
});
test('OK opens the operator Gmail compose with a localized confirmation and escaped guest fields', () => {
  for (const [language, phrase] of [['de','wir bestätigen'],['en','is confirmed'],['tr','onaylıyoruz']]) {
    const {post,sent} = app();
    const name = 'Öykü & <Sam>', email = 'a+b&c@example.com';
    const note = '<i>Text</i>\nZeile 2';
    assert.equal(post({...booking,language,name,email,note}).success,true);
    const {body,htmlBody} = sent[0];
    assert.match(htmlBody,/Öykü &amp; &lt;Sam&gt;/);
    assert.match(htmlBody,/&lt;i&gt;Text&lt;\/i&gt;<br>Zeile 2/);
    assert.doesNotMatch(htmlBody,/<Sam>|<i>/);
    const url = new URL(htmlBody.match(/href="([^"]+)">OK – Zusage vorbereiten/)[1].replace(/&amp;/g,'&'));
    assert.equal(url.origin,'https://mail.google.com');
    assert.equal(url.searchParams.get('authuser'),'studio.b.bln@gmail.com');
    assert.equal(url.searchParams.get('view'),'cm');
    assert.equal(url.searchParams.get('to'),email);
    assert.equal(url.searchParams.has('cc'),false);
    assert.match(url.searchParams.get('body'),new RegExp(phrase));
    assert.ok(url.searchParams.get('body').includes(name));
    assert.ok(body.includes(url.href));
    assert.equal(sent.length,1);
  }
});
test('temporary CC is server-configured, applies only to the matching guest and consumes two recipients', () => {
  const {post,deps,sent,records} = app();
  records.TEST_CC_EMAIL = 'TestGuest@example.com';
  assert.equal(post({...booking,cc:records.TEST_CC_EMAIL}).code,'invalid_input');
  deps.MailApp.getRemainingDailyQuota = () => 1;
  assert.equal(post({...booking,email:'testguest@example.com'}).code,'unavailable');
  assert.equal(post(booking).success,true);
  assert.equal(sent[0].cc,undefined);
  deps.MailApp.getRemainingDailyQuota = () => 2;
  assert.equal(post({...booking,requestId:randomUUID(),email:'testguest@example.com'}).success,true);
  assert.equal(sent[1].cc,'testguest@example.com');
  const expired = app('2026-12-04T23:00:00Z');
  expired.records.TEST_CC_EMAIL = booking.email;
  assert.equal(expired.post(booking).success,true);
  assert.equal(expired.sent[0].cc,undefined);
});
test('unknown outcome survives retries and refuses to send twice', () => {
  const {post,deps} = app(); let attempts = 0;
  deps.MailApp.sendEmail = () => { attempts++; throw Error('provider timeout'); };
  assert.equal(post(booking).code,'delivery_unknown');
  assert.equal(post(booking).code,'delivery_unknown');
  assert.equal(attempts,1);
});
test('rejects invalid fields, injected recipients, honeypot and elapsed slots', () => {
  const {post,sent} = app();
  for (const change of [{to:'other@example.com'}, {email:'x@example.com\r\nBcc: other@example.com'},
      {guests:21}, {guests:['2']}, {date:'2026-02-31'}, {date:'2026-12-02',time:'15:30'}, {time:'08:00'},
      {website:'bot'}, {requestId:'bad'}]) assert.equal(post({...booking,...change}).code,'invalid_input');
  assert.equal(sent.length,0);
});
test('quota, burst and lock limits do not claim delivery', () => {
  const {post,deps,records,sent} = app();
  deps.MailApp.getRemainingDailyQuota = () => 0;
  assert.equal(post(booking).code,'unavailable');
  deps.MailApp.getRemainingDailyQuota = () => 100;
  for (let i=0;i<15;i++) records['reservation:' + randomUUID()] = deps.Date.now() + '|sent|hash';
  assert.equal(post(booking).code,'unavailable');
  deps.LockService.getScriptLock = () => ({tryLock: () => false});
  assert.equal(post(booking).code,'busy');
  assert.equal(sent.length,0);
});
