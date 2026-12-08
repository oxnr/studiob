import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const code = readFileSync(new URL('./Code.gs', import.meta.url), 'utf8');
const owner = 'studio.b.bln@gmail.com', guest = 'tést@example.test';
const booking = {requestId:'3153da42-7d81-46d4-b65c-ad263b63ba81',name:'Réservation',email:guest,phone:'030 67392575',note:'<special>\nnotes',language:'de',guests:2,date:'2027-03-28',time:'19:30'};
const subject = 'Studio B · Reservierungsanfrage · '+booking.date+' '+booking.time+' · '+booking.requestId;
const b64 = s => Buffer.from(s).toString('base64url');
function message(id, headers, body, labels=[]) {
  return {id, threadId:'thread', internalDate:'1800000000000',labelIds:labels,
    payload:{headers:Object.entries(headers).map(([name,value])=>({name,value})),mimeType:'text/plain',body:{data:b64(body)}}};
}
function env() {
  const calls={draft:[],events:[],labels:[]};
  const frame='Termindaten: SB1.'+b64(JSON.stringify(booking))+'.END';
  const original=message('original',{'Subject':subject,'From':'Formward <no-reply@formward.eu>','Message-ID':'<provider@formward.eu>',
    'Reply-To':guest,'Authentication-Results':'mx.google.com; dkim=pass header.i=@formward.eu header.s=em'}, frame,['INBOX']);
  const messages=[original];
  const utilities = {
    Charset:{UTF_8:'UTF-8'},base64Encode:s=>Buffer.from(s).toString('base64'),base64EncodeWebSafe:b64,
    base64Decode:s=>Buffer.from(s,'base64'),base64DecodeWebSafe:s=>Buffer.from(s,'base64url'),newBlob:b=>({getDataAsString:()=>Buffer.from(b).toString()}),
    parseDate:(local,zone)=>{assert.equal(zone,'Europe/Berlin');return new Date(local.replace(' ','T')+':00+02:00');}
  };
  const labels=['Entwurf','Kalender','Geprueft','Pruefen'].map(k=>({name:'StudioB-'+k,id:k}));
  const users={getProfile:()=>({emailAddress:owner}),Labels:{list:()=>({labels})},Threads:{get:()=>({messages})},
    Messages:{list:(_me,{q})=>({messages:messages.filter(m=>q.startsWith('from:') ? m.id==='original'&&!m.labelIds.includes('Entwurf')&&!m.labelIds.includes('Pruefen') : m.labelIds.includes('SENT')&&!m.labelIds.includes('Geprueft'))}),
      get:(_me,id)=>messages.find(m=>m.id===id),modify:({addLabelIds},_me,id)=>messages.find(m=>m.id===id).labelIds.push(...addLabelIds)},
    Drafts:{create:({message:out})=>{calls.draft.push(out);messages.push(message('draft',{'To':guest},'',['DRAFT']));}}
  };
  const stored=new Map();
  const events={insert:e=>{if(stored.has(e.id))throw Error('Conflict');stored.set(e.id,e);calls.events.push(e);},get:(_cal,id)=>stored.get(id)};
  const ctx=vm.createContext({Utilities:utilities,Gmail:{Users:users},Calendar:{Events:events},
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>k==='calendarId'?'calendar':'1700000000'})},
    LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})}});
  vm.runInContext(code,ctx);
  const sent=(body=ctx.acceptance_(booking),overrides={})=>message('sent'+messages.length,{
    From:owner,To:guest,Subject:'Re: '+subject,...overrides},body,['SENT']);
  return {ctx,calls,messages,original,users,events,sent,frame};
}
test('first intake makes exactly one native reply draft in original thread and no event',()=>{
  const {ctx,calls,original}=env();ctx.syncStudioB();original.labelIds=['INBOX'];ctx.syncStudioB();
  assert.equal(calls.draft.length,1);assert.equal(calls.events.length,0);
  assert.equal(calls.draft[0].threadId,original.threadId);
  const raw=Buffer.from(calls.draft[0].raw,'base64url').toString();
  assert.match(raw,/In-Reply-To: <provider@formward.eu>/);
  assert.ok(raw.includes('To: '+guest));assert.doesNotMatch(raw,/\.END|Termindaten/);
});
test('calendar only follows owner SENT acceptance or exact explicit OK; refusals and quoted requests do nothing',()=>{
  const {ctx,calls,messages,sent,original}=env();
  for(const candidate of [sent('Leider ausgebucht'),sent('Eine Frage.\n\n> OK'),sent('OK',{To:'other@example.test'}),sent('OK',{From:'someone@example.test'}),sent('OK',{Cc:'copy@example.test'}),sent('OK',{To:'Other <x@example.test>, Guest <'+guest+'>'}),sent('OK',{To:'x@example.test, Guest <'+guest+'>'})]){
    assert.equal(ctx.confirms_(candidate,original,booking),false);
  }
  for(const body of ['OK','Bestätigt!\n\nAm Di., 8. Dezember schrieb Formward:\n> Test','BESTA\u0308TIGT',ctx.acceptance_(booking).normalize('NFD')])assert.equal(ctx.confirms_(sent(body),original,booking),true);
  messages.push(sent());ctx.syncStudioB();assert.equal(calls.draft.length,0);assert.equal(calls.events.length,1);
  messages.at(-1).labelIds=['SENT'];ctx.syncStudioB();assert.equal(calls.events.length,1);
  const [event]=calls.events;assert.equal(event.visibility,'private');assert.equal(event.attendees,undefined);
  assert.equal(new Date(event.end.dateTime)-new Date(event.start.dateTime),90*60000);
  assert.equal(event.start.timeZone,'Europe/Berlin');assert.match(event.description,/&lt;special&gt;/);
  for(const value of [booking.requestId,booking.email,booking.phone])assert.ok(event.description.includes(value));
});
test('unverified or divergent intake never produces a draft',()=>{
  const {ctx,original,frame}=env();
  const check=(headers={},body=frame)=>ctx.booking_(message('x',{Subject:subject,From:'no-reply@formward.eu','Reply-To':guest,
    'Authentication-Results':'mx.google.com; dkim=pass header.d=formward.eu',...headers},body));
  assert.equal(check({'Authentication-Results':'mx.google.com; dkim=fail header.d=formward.eu'}),null);
  assert.equal(check({'Reply-To':'wrong@example.test'}),null);assert.equal(check({Subject:subject.replace('19:30','19:00')}),null);
  assert.equal(check({},frame+'\nTermindaten: SB1.x.END'),null);
  assert.equal(check({},frame+'\nTermindaten: kaputt'),null);
  assert.equal(check({Subject:'=?UTF-8?B?'+Buffer.from(subject).toString('base64')+'?='}).name,booking.name);
  assert.equal(ctx.booking_(original).guests,2);
});
test('failed calendar write leaves sent reply retryable',()=>{
 const {ctx,events,messages,sent,calls}=env();const item=sent('OK');messages.push(item);
 const insert=events.insert;events.insert=()=>{throw Error('unavailable')};events.get=()=>{throw Error('missing')};
 assert.throws(()=>ctx.syncStudioB());assert.ok(!item.labelIds.includes('Geprueft'));
 events.insert=insert;ctx.syncStudioB();assert.equal(calls.events.length,1);assert.ok(item.labelIds.includes('Geprueft'));
});
