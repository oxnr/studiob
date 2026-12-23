import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = ['Code.gs','Notice.gs'].map(file=>readFileSync(new URL(file,import.meta.url),'utf8')).join('\n');
const render = vm.runInNewContext(source+'\nnoticeHtml_');
const accept = 'https://studiob.bar/tisch.html#accept.'+'a'.repeat(64);
const reject = 'https://studiob.bar/tisch.html#reject.'+'b'.repeat(64);
const request = {date:'2027-01-02', time:'10:30', guests:2, name:'Test & Co.', language:'tr',
  email:'guest+test@example.test', phone:'030 1234567', note:'Am Fenster\nDanke!', requestId:'never-display'};

test('operator mail puts a separate private link for each decision above guest details',()=>{
  const html = render(request,accept,reject);
  assert.match(html,/Sa, 02\.01\.2027/);
  for (const value of ['10:30 Uhr','2 Personen','Test &amp; Co.','Türkisch','Am Fenster<br>Danke!',request.phone,'zweiten Tipp','nicht weiter']) {
    assert.ok(html.includes(value),value);
  }
  assert.deepEqual([...html.matchAll(/href="([^"]+)"[^>]*>([^<]+)/g)].map(m=>m.slice(1)),
    [[accept,'Zusage'],[reject,'Absage'],['mailto:'+request.email,request.email]]);
  assert.doesNotMatch(html,/never-display|Formward|View submission|<script|<img|<form/i);
});

test('guest fields stay plain text and invalid decision links fail closed',()=>{
  const html = render({...request,name:'<img src=x>',guests:1,note:'',email:'ask?cc=x@example.test'},accept,reject);
  assert.match(html,/1 Person</);
  assert.match(html,/&lt;img src=x&gt;/);
  assert.doesNotMatch(html,/<img|Gastnotiz|mailto:/);
  for (const link of [reject,accept+'?q=1',accept.replace('studiob.bar','example.test'),'javascript:alert(1)']) {
    assert.throws(()=>render(request,link,reject),/Bestätigungslink/);
  }
  assert.throws(()=>render(request,accept,accept),/Bestätigungslink/);
});
