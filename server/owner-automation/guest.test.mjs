import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const render=vm.runInNewContext(['Code.gs','Guest.gs'].map(file=>readFileSync(new URL(file,import.meta.url),'utf8')).join('\n')+'\nguestMail_');
const link=readFileSync(new URL('../../index.html',import.meta.url),'utf8').match(/href="(https:\/\/www.google.com\/maps\/dir\/[^"]+)"/)[1];
const booking={date:'2027-01-04',time:'10:30',guests:1,name:'<img src=x> & Deniz',language:'de'};

test('guest emails localize names, dates, party size and directions without leaking markup or identifiers',()=>{
  for (const [language,day,single,greeting,decline] of [
    ['de','Montag, 4. Januar 2027','1 Person','Wir freuen uns auf dich!','Leider ist kein Tisch frei.'],
    ['en','Monday, 4 January 2027','1 guest','We look forward to seeing you','no table available'],
    ['tr','4 Ocak 2027 Pazartesi','1 kişi','Sizi Kreuzberg’de ağırlamak','boş masamız yok']
  ]) {
    for(const choice of ['accept','reject']){
      const m=render({...booking,language},choice);
      assert.doesNotMatch(m.subject,/Re:|\d|PAX|\||Deniz/i);
      assert.doesNotMatch(m.html,/<script|tisch\.html|\.END|PAX/i);
      assert.deepEqual(m.html.match(/<img[^>]+>/g),[m.html.match(/<img src="cid:logo@studiob.bar" alt="Studio B"[^>]+>/)[0]]);
      assert.ok(m.html.includes('&lt;img src=x&gt; &amp; Deniz'));
      assert.ok(m.text.includes(booking.name));
      for(const field of [day,single,booking.time,choice==='accept'?greeting:decline]){
        for(const format of [m.text,m.html,m.preview])assert.ok(format.includes(field),field);
      }
      assert.equal(m.html.includes('href="'+link+'"'),choice==='accept');
      assert.equal(m.text.includes(link.replace('&amp;','&')),choice==='accept');
      assert.doesNotMatch(m.preview,/https:/);
      if(choice==='reject'){
        assert.doesNotMatch(m.html,/font-weight:bold|23px\/29px|Oranienstraße|href=/);
        for(const format of [m.text,m.html,m.preview]){
          assert.equal(format.split(day).length,2);
          assert.equal(format.split(booking.time).length,2);
          assert.ok(format.split('\n').some(line=>line.includes(day)&&line.includes(booking.time)&&line.includes(single)));
        }
      }
    }
  }
  assert.match(render({...booking,guests:2},'accept').html,/Wir freuen uns auf euch!/);
});
