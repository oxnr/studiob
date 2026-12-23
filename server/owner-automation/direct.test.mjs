import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

// Exercise the exact Apps Script deployment, including the shared validator.
const script = execFileSync(process.execPath,[fileURLToPath(new URL('./bundle.mjs',import.meta.url))],{encoding:'utf8'});
const owner = 'studio.b.bln@gmail.com';
const booking = {requestId:randomUUID(), name:'Deniz Test', email:'guest@example.test', phone:'030 1234567',
  guests:2, date:'2027-01-02', time:'10:30', note:'Am Fenster, bitte.', language:'de', website:''};
class Clock extends Date {
  static now() { return Date.parse('2026-12-23T14:00:00Z'); }
  constructor(...args) { super(...(args.length?args:[Clock.now()])); }
}

function env() {
  const mail=[], events=[], props=new Map([['calendarId','calendar']]);
  const properties={
    getProperty:k=>props.get(k)??null,
    setProperty(k,v){props.set(k,String(v));return this;},
    deleteProperty(k){props.delete(k);return this;},
    getProperties:()=>Object.fromEntries(props),
    setProperties(values){for(const [k,v] of Object.entries(values))this.setProperty(k,v);return this;},
  };
  let locked=false;
  const lock={
    tryLock(){if(locked)return false;locked=true;return true;},
    waitLock(){assert.ok(this.tryLock());},
    releaseLock(){assert.ok(locked);locked=false;},
  };
  const utilities={
    Charset:{UTF_8:'UTF-8'},getUuid:randomUUID,DigestAlgorithm:{SHA_256:'sha256'},
    computeDigest:(algorithm,data)=>new Int8Array(createHash(algorithm).update(data).digest()),
    base64Encode:v=>Buffer.from(v).toString('base64'),base64EncodeWebSafe:v=>Buffer.from(v).toString('base64url'),
    base64Decode:v=>Buffer.from(v,'base64'),base64DecodeWebSafe:v=>Buffer.from(v,'base64url'),
    newBlob:v=>({getDataAsString:()=>Buffer.from(v).toString(),getBytes:()=>new Int8Array(Buffer.from(v))}),
    // Both fixture dates use Berlin winter time.
    parseDate:value=>new Date(value.replace(' ','T')+':00+01:00'),
    formatDate:value=>new Date(value.getTime()+3600000).toISOString().slice(0,16).replace('T',' '),
  };
  const users={
    getProfile:()=>({emailAddress:owner}),
    Messages:{
      send(out,user){
        assert.equal(user,'me');
        const message=Buffer.from(out.raw,'base64url').toString();
        const end=message.indexOf('\r\n\r\n');
        const raw=message.slice(0,end),encoded=message.slice(end+4);
        const headers=raw.replace(/\r\n /g,' ').split('\r\n').map(line=>{
          const i=line.indexOf(':');
          return {name:line.slice(0,i),value:line.slice(i+1).trim()};
        });
        const id=(1000+mail.length).toString(16), threadId=out.threadId||id;
        const get=k=>headers.find(h=>h.name.toLowerCase()===k)?.value;
        if(!get('message-id'))headers.push({name:'Message-ID',value:'<'+id+'@example.test>'});
        const mimeType=get('content-type').split(';')[0];
        const payload={headers,mimeType};
        if(mimeType==='multipart/related'){
          const outer=get('content-type').match(/boundary="([^"]+)"/)[1];
          const [,content,image]=encoded.split('--'+outer);
          assert.match(image,/Content-ID: <logo@studiob.bar>/);
          assert.equal(Buffer.from(image.split('\r\n\r\n')[1],'base64').toString('hex',0,8),'89504e470d0a1a0a');
          const boundary=content.match(/multipart\/alternative; boundary="([^"]+)"/)[1];
          payload.parts=content.split('--'+boundary).slice(1,-1).map(part=>{
            const [meta,data]=part.trim().split('\r\n\r\n');
            return {mimeType:meta.match(/Content-Type: ([^;]+)/)[1],body:{data:new Int8Array(Buffer.from(data,'base64'))}};
          });
        }else payload.body={data:new Int8Array(Buffer.from(encoded,'base64'))};
        const contents=(payload.parts||[payload]).map(p=>Buffer.from(p.body.data).toString().replace(/\r\n/g,'\n'));
        const subject=get('subject').split(' ').map(word=>Buffer.from(word.match(/^=\?UTF-8\?B\?(.+)\?=$/)[1],'base64').toString()).join('');
        mail.push({id,threadId,labelIds:['SENT'],get,subject,body:contents[0],html:contents[1],payload});
        return {id,threadId};
      },
      get:(_me,id)=>mail.find(m=>m.id===id),
    },
    Threads:{get:(_me,id)=>({messages:mail.filter(m=>m.threadId===id)})},
  };
  const context=vm.createContext({
    Date:Clock, Utilities:utilities, Gmail:{Users:users}, LockService:{getScriptLock:()=>lock},
    PropertiesService:{getScriptProperties:()=>properties},
    Calendar:{Events:{insert(event,calendarId,options){
      assert.equal(calendarId,'calendar');
      assert.equal(options.sendUpdates,'none');
      events.push(event);
      return event;
    }}},
    ContentService:{MimeType:{JSON:'application/json'},createTextOutput:text=>({
      setMimeType(mime){assert.equal(mime,'application/json');return text;},
    })},
  });
  vm.runInContext(script,context);
  const post=input=>{
    const result=context.doPost({postData:{contents:JSON.stringify(input)}});
    assert.equal(locked,false);
    return JSON.parse(result);
  };
  return {mail,events,post};
}

function submit({mail,post}) {
  const receipt=post(booking);
  assert.equal(receipt.success,true,JSON.stringify(receipt));
  assert.equal(receipt.requestId,booking.requestId);
  assert.equal(mail.length,1);
  const [notice]=mail;
  assert.equal(notice.get('to'),owner);
  assert.equal(notice.subject,'Tischanfrage für den 02.01.2027 um 10:30 Uhr');
  assert.equal(notice.payload.mimeType,'text/html');
  assert.doesNotMatch(notice.body,/formward|View submission|SB1\./i);
  const tokens=Object.fromEntries([...notice.body.matchAll(/href="https:\/\/studiob\.bar\/tisch\.html#(accept|reject)\.([a-f0-9]{64})"/g)].map(m=>m.slice(1)));
  assert.deepEqual(Object.keys(tokens).sort(),['accept','reject']);
  for(const token of Object.values(tokens))assert.ok(!JSON.stringify(receipt).includes(token));
  assert.notEqual(tokens.accept,tokens.reject);
  return (op,choice,token=tokens[choice])=>post({op,choice,token});
}

test('one owner notification per request, no response on preview or invalid link',()=>{
  const app=env();
  const action=submit(app);
  assert.equal(app.post(booking).success,true);
  assert.equal(app.post({...booking,email:'other@example.test'}).success,false);
  for(const choice of ['accept','reject']){
    const preview=action('preview',choice);
    assert.equal(preview.ok,true);
    assert.equal(preview.status,'open');
    assert.equal(preview.choice,choice);
    assert.equal(preview.email,booking.email);
    assert.match(preview.reply,choice==='accept'?/Dein Tisch ist reserviert\./:/Leider ist kein Tisch frei/);
    for(const op of ['preview','confirm']){
      const opposite=choice==='accept'?'reject':'accept';
      const swapped=app.mail[0].body.split('#'+opposite+'.')[1].slice(0,64);
      for (const token of ['0'.repeat(64),swapped]){
        const bad=action(op,choice,token);
        assert.equal(bad.ok,false);
        assert.ok(!JSON.stringify(bad).includes(booking.email));
      }
    }
  }
  assert.equal(app.mail.length,1);
  assert.equal(app.events.length,0);
});

test('public callers cannot change the receiver, forge an action or override the guest',()=>{
  const app=env();
  for(const patch of [{website:'spam'},{to:'different@example.test'},{op:'confirm'},
    {subject:'injected'},{name:'Bad\nHeader'},{date:'2026-12-24',time:'18:00'},{guests:21}]){
    assert.equal(app.post({...booking,...patch}).success,false);
  }
  assert.equal(app.mail.length,0);
  submit(app);
  const token=app.mail[0].body.split('#accept.')[1].slice(0,64);
  assert.equal(app.post({op:'confirm',token,choice:'accept',email:'different@example.test'}).ok,false);
  assert.equal(app.mail.length,1);
  assert.equal(app.events.length,0);
});

test('a discarded owner message cannot be used to send a confirmation',()=>{
  const app=env();
  const action=submit(app);
  app.mail[0].labelIds.push('TRASH');
  assert.equal(action('confirm','accept').ok,false);
  assert.equal(app.mail.length,1);
  assert.equal(app.events.length,0);
});

for(const [choice,other,status] of [['accept','reject','booked'],['reject','accept','declined']]){
  test(choice+' sends one clean, independent guest mail even after repeat and opposite taps',()=>{
    const app=env();
    const action=submit(app);
    const preview=action('preview',choice);
    const result=action('confirm',choice);
    assert.equal(result.ok,true,JSON.stringify(result));
    assert.equal(result.status,status);
    for(const retry of [choice,other]){
      assert.equal(action('confirm',retry).status,status);
      assert.equal(action('preview',retry).status,status);
    }
    assert.equal(app.mail.length,2);
    const reply=app.mail[1];
    assert.equal(reply.get('to'),booking.email);
    assert.equal(reply.get('cc'),undefined);
    assert.equal(reply.get('bcc'),undefined);
    assert.equal(reply.get('from'),'Studio B <'+owner+'>');
    assert.equal(reply.get('in-reply-to'),undefined);
    assert.equal(reply.get('references'),undefined);
    assert.notEqual(reply.threadId,app.mail[0].threadId);
    assert.equal(reply.subject,choice==='accept'?'Dein Tisch bei Studio B ist reserviert':'Leider kein freier Tisch bei Studio B');
    assert.deepEqual(reply.payload.parts.map(p=>p.mimeType),['text/plain','text/html']);
    for (const body of [reply.body,reply.html]){
      assert.doesNotMatch(body,/tisch\.html|[a-f0-9]{64}|Formward|SB1\./i);
      assert.ok(!body.includes(booking.requestId));
      assert.ok(!body.includes(booking.note));
      assert.equal(body.includes('https://www.google.com/maps/dir/'),choice==='accept');
    }
    assert.equal(preview.status,'open');
    assert.equal(reply.body.replace(/\nhttps:\/\/www\.google\.com\/maps\/dir\/[^\n]+/,''),preview.reply);
    assert.equal(app.events.length,choice==='accept'?1:0);
    if(choice==='accept'){
      const [event]=app.events;
      assert.equal(event.visibility,'private');
      assert.equal(event.start.dateTime,'2027-01-02T09:30:00.000Z');
      assert.equal(event.end.dateTime,'2027-01-02T11:00:00.000Z');
      assert.equal(event.attendees,undefined);
    }
  });
}
