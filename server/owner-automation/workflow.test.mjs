import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const code = ['Code.gs','Guest.gs'].map(file=>readFileSync(new URL(file,import.meta.url),'utf8')).join('\n');
const logo = readFileSync(new URL('./logo-mark.png',import.meta.url));
test('operator deployment can run the Gmail reservation card',()=>{
  const manifest=JSON.parse(readFileSync(new URL('./appsscript.json',import.meta.url),'utf8'));
  assert.ok(manifest.oauthScopes.includes('https://www.googleapis.com/auth/gmail.addons.execute'));
  assert.equal(manifest.addOns.gmail.contextualTriggers[0].onTriggerFunction,'onGmailMessageOpen');
});

const owner = 'studio.b.bln@gmail.com', guest = 'tést@example.test';
const booking = {
  requestId:'3153da42-7d81-46d4-b65c-ad263b63ba81', name:'Réservation', email:guest,
  phone:'030 67392575', note:'<special>\nnotes', language:'de', guests:2,
  date:new Date(Date.now()+14*86400000).toISOString().slice(0,10), time:'19:30',
};
const subject = 'Studio B · Reservierungsanfrage · '+booking.date+' '+booking.time+' · '+booking.requestId;
const b64 = s => Buffer.from(s).toString('base64url');
const frame = 'Termindaten: SB1.'+b64(JSON.stringify(booking))+'.END';
const sourceHeaders = {
  Subject:subject, From:'Formward <no-reply@formward.eu>', 'Message-ID':'<provider@formward.eu>',
  'Reply-To':guest, 'Authentication-Results':'mx.google.com; dkim=pass header.i=@formward.eu header.s=em',
};

function message(id, headers, body, labels=[]) {
  return {id, threadId:'thread', internalDate:String(Date.now()), labelIds:labels,
    payload:{headers:Object.entries(headers).map(([name,value])=>({name,value})),mimeType:'text/plain',body:{data:b64(body)}}};
}

function parseBerlin(local, zone) {
  assert.equal(zone,'Europe/Berlin');
  const timestamp=local.replace(' ','T')+':00';
  const formatter=new Intl.DateTimeFormat('en',{timeZone:zone,timeZoneName:'longOffset'});
  const offset=formatter.formatToParts(new Date(timestamp+'Z')).find(p=>p.type==='timeZoneName').value;
  return new Date(timestamp+offset.replace('GMT',''));
}

function env() {
  const calls={mail:[],events:[]};
  const original=message('original',sourceHeaders,frame,['INBOX']);
  const messages=[original];
  const utilities = {
    Charset:{UTF_8:'UTF-8'},base64Encode:s=>Buffer.from(s).toString('base64'),base64EncodeWebSafe:b64,
    base64Decode:s=>Buffer.from(s,'base64'),base64DecodeWebSafe:s=>{
      assert.equal(typeof s,'string');
      return Buffer.from(s,'base64url');
    },
    newBlob:b=>({getDataAsString:()=>Buffer.from(b).toString()}),parseDate:parseBerlin,
  };
  const users={
    getProfile:()=>({emailAddress:owner}),
    Threads:{get:(_me,threadId)=>{assert.equal(threadId,original.threadId);return {messages};}},
    Messages:{
      get:(_me,id)=>messages.find(m=>m.id===id),
      send:(out,account)=>{
        calls.mail.push(out);
        assert.equal(account,'me');
        // Sent can lag behind the API response. A repeat tap must still be safe.
        return {id:'outgoing',threadId:'guest-thread',labelIds:['SENT']};
      },
    },
  };
  const stored=new Map();
  const events={
    insert:(event,calendarId,options)=>{
      assert.equal(calendarId,'calendar');
      assert.equal(options.sendUpdates,'none');
      if(stored.has(event.id))throw Error('Conflict');
      stored.set(event.id,event);
      calls.events.push(event);
      return event;
    },
    get:(_cal,id)=>stored.get(id),
  };
  const props=new Map([['calendarId','calendar']]);
  const ctx=vm.createContext({LOGO_PNG:logo.toString('base64'),Utilities:utilities,Gmail:{Users:users},Calendar:{Events:events},
    PropertiesService:{getScriptProperties:()=>({
      getProperty:key=>props.get(key)??null,setProperty:(key,value)=>props.set(key,String(value)),
    })}});
  vm.runInContext(code,ctx);
  const sent=(body=ctx.acceptance_(booking),overrides={})=>message('sent'+messages.length,{
    From:owner,To:guest,Subject:'Re: '+subject,...overrides},body,['SENT']);
  const decide=choice=>ctx.decision_(original,booking,choice);
  return {ctx,calls,messages,original,users,events,sent,decide};
}

function assertReply(out,expected) {
  assert.deepEqual(Object.keys(out),['raw']);
  const raw=Buffer.from(out.raw,'base64url').toString();
  const headers=raw.slice(0,raw.indexOf('\r\n\r\n'));
  assert.ok(headers.includes('From: Studio B <'+owner+'>\r\n'));
  assert.ok(headers.includes('To: '+guest+'\r\n'));
  assert.doesNotMatch(headers,/^(?:Cc|Bcc|In-Reply-To|References):/im);
  const subject=headers.match(/^Subject: (.*(?:\r\n .*)*)/m)[1].split('\r\n ').map(word=>{
    assert.ok(word.length<=75);
    return Buffer.from(word.match(/^=\?UTF-8\?B\?(.+)\?=$/)[1],'base64').toString();
  }).join('');
  assert.equal(subject,expected.subject);
  const related=headers.match(/multipart\/related; boundary="([^"]+)"/)[1];
  const [,content,image,end]=raw.split('--'+related);
  assert.equal(end.trim(),'--');
  assert.match(image,/Content-Type: image\/png\r\nContent-ID: <logo@studiob.bar>\r\nContent-Disposition: inline/);
  assert.deepEqual(Buffer.from(image.split('\r\n\r\n')[1],'base64'),logo);
  const boundary=content.match(/multipart\/alternative; boundary="([^"]+)"/)[1];
  const parts=content.split('--'+boundary);
  assert.equal(parts.length,4);
  assert.equal(parts.pop().trim(),'--');
  for(const [index,type] of ['plain','html'].entries()){
    const [meta,body]=parts[index+1].trim().split('\r\n\r\n');
    assert.ok(meta.includes('Content-Type: text/'+type+'; charset=UTF-8'));
    assert.ok(meta.includes('Content-Transfer-Encoding: base64'));
    assert.ok(body.split('\r\n').every(line=>line.length<=76));
    const decoded=Buffer.from(body,'base64').toString().replace(/\r\n/g,'\n');
    assert.equal(decoded,type==='plain'?expected.text:expected.html);
    assert.doesNotMatch(decoded,/Formward|tisch\.html#|SB1\.|<special>/i);
    assert.ok(!decoded.includes(booking.requestId));
  }
}

test('subject encoding respects UTF-8 boundaries and header line limits',()=>{
  const {ctx}=env();
  const text='Reservierung – İzmir 🥂'.repeat(4);
  const encoded=ctx.encodeSubject_(text);
  assert.ok(('Subject: '+encoded).split('\r\n').every(line=>line.length<=78));
  assert.equal(ctx.header_(message('test',{Subject:encoded},''),'subject'),text);
  assert.throws(()=>ctx.encodeSubject_('Bad\r\nCc: other@example.test'));
});

test('accept sends one reply and creates one private Berlin calendar event with the reservation details',()=>{
  const {ctx,calls,decide}=env();
  assert.equal(decide('accept'),'booked');
  decide('accept');
  decide('reject');
  assert.equal(calls.mail.length,1);
  assertReply(calls.mail[0],ctx.guestMail_(booking,'accept'));
  assert.equal(calls.events.length,1);
  const [event]=calls.events;
  assert.equal(event.visibility,'private');
  assert.equal(event.attendees,undefined);
  assert.equal(new Date(event.end.dateTime)-new Date(event.start.dateTime),90*60000);
  assert.equal(event.start.timeZone,'Europe/Berlin');
  assert.equal(event.end.timeZone,'Europe/Berlin');
  assert.equal(new Date(event.start.dateTime).getTime(),parseBerlin(booking.date+' '+booking.time,'Europe/Berlin').getTime());
  assert.ok(event.summary.includes(booking.name));
  assert.ok(event.summary.includes(String(booking.guests)));
  assert.match(event.description,/&lt;special&gt;/);
  for(const value of [booking.requestId,booking.email,booking.phone])assert.ok(event.description.includes(value));
});

test('reject sends the decline once and cannot be reversed by a stale accept or calendar button',()=>{
  const {ctx,calls,decide}=env();
  assert.equal(decide('reject'),'declined');
  decide('reject');
  decide('accept');
  decide('calendar');
  assert.equal(calls.mail.length,1);
  assertReply(calls.mail[0],ctx.guestMail_(booking,'reject'));
  assert.notEqual(ctx.guestMail_(booking,'reject').text,ctx.guestMail_(booking,'accept').text);
  assert.equal(calls.events.length,0);
});

test('a calendar-only action requires evidence of a sent acceptance',()=>{
  const {calls,decide,messages,sent}=env();
  decide('calendar');
  assert.equal(calls.mail.length,0);
  assert.equal(calls.events.length,0);
  messages.push(sent());
  assert.equal(decide('calendar'),'booked');
  decide('calendar');
  assert.equal(calls.events.length,1);
  assert.equal(calls.mail.length,0);
});

test('an existing draft or an unrelated manual response blocks button replies',()=>{
  for (const status of ['draft','answered']) {
    const {calls,decide,messages,sent}=env();
    const item=sent('Geht es auch später?');
    if(status==='draft')item.labelIds=['DRAFT'];
    messages.push(item);
    assert.equal(decide('accept'),status);
    decide('reject');
    decide('calendar');
    assert.equal(calls.mail.length,0);
    assert.equal(calls.events.length,0);
  }
});

test('ambiguous Gmail timeout never causes another send, including on an opposite decision',()=>{
  const {calls,users,decide}=env();
  users.Messages.send=out=>{calls.mail.push(out);throw Error('timeout');};
  assert.equal(decide('accept'),'uncertain');
  decide('accept');
  decide('reject');
  decide('calendar');
  assert.equal(calls.mail.length,1);
  assert.equal(calls.events.length,0);
});

test('calendar failure can be repaired separately without a duplicate or contradictory reply',()=>{
  const {events,calls,decide}=env();
  const insert=events.insert;
  events.insert=()=>{throw Error('unavailable');};
  assert.equal(decide('accept'),'calendarPending');
  assert.equal(calls.mail.length,1);
  assert.equal(calls.events.length,0);
  events.insert=insert;
  decide('reject');
  assert.equal(calls.events.length,0);
  assert.equal(decide('calendar'),'booked');
  decide('calendar');
  assert.equal(calls.mail.length,1);
  assert.equal(calls.events.length,1);
});

test('a lost Calendar response can be reconciled by the original event ID without a new booking',()=>{
  const {events,calls,decide}=env();
  const insert=events.insert;
  events.insert=(...args)=>{insert(...args);throw Error('timeout');};
  assert.equal(decide('accept'),'booked');
  decide('accept');
  assert.equal(calls.mail.length,1);
  assert.equal(calls.events.length,1);
});

test('manual confirmation recognition checks operator, single guest, sent label and unquoted text',()=>{
  const {ctx,sent,original}=env();
  for(const candidate of [sent('Leider ausgebucht'),sent('Eine Frage.\n\n> OK'),sent('OK',{To:'other@example.test'}),
    sent('OK',{From:'someone@example.test'}),sent('OK',{Cc:'copy@example.test'}),sent('OK',{To:'Other <x@example.test>, Guest <'+guest+'>'}),
    sent('OK',{To:'x@example.test, Guest <'+guest+'>'}),{...sent(),labelIds:['DRAFT']},{...sent(),threadId:'unrelated'}]){
    assert.equal(ctx.confirms_(candidate,original,booking),false);
  }
  for(const body of ['OK','Bestätigt!\n\nAm Di., 8. Dezember schrieb Formward:\n> Test','BESTA\u0308TIGT',ctx.acceptance_(booking).normalize('NFD')]){
    assert.equal(ctx.confirms_(sent(body),original,booking),true);
  }
});

test('Apps Script byte arrays work for multipart requests and sent confirmations',()=>{
  const {ctx,original,sent}=env();
  const bytes=text=>Array.from(new Int8Array(Buffer.from(text)));
  original.payload.parts=[{mimeType:'text/plain',body:{data:bytes('Für zwei\n'+frame)}}];
  original.payload.mimeType='multipart/alternative';
  delete original.payload.body;
  assert.equal(ctx.booking_(original).name,booking.name);
  const reply=sent();
  reply.payload.body.data=bytes(ctx.acceptance_(booking));
  assert.equal(ctx.confirms_(reply,original,booking),true);
});

test('unverified or divergent intake is rejected before offering a decision',()=>{
  const {ctx,original}=env();
  const check=(headers={},body=frame)=>ctx.booking_(message('x',{...sourceHeaders,...headers},body));
  assert.equal(check({'Authentication-Results':'mx.google.com; dkim=fail header.d=formward.eu'}),null);
  assert.equal(check({'Reply-To':'wrong@example.test'}),null);
  assert.equal(check({Subject:subject.replace('19:30','19:00')}),null);
  assert.equal(check({},frame+'\nTermindaten: SB1.x.END'),null);
  assert.equal(check({},frame+'\nTermindaten: kaputt'),null);
  assert.equal(check({Subject:'=?UTF-8?B?'+Buffer.from(subject).toString('base64')+'?='}).name,booking.name);
  assert.equal(ctx.booking_(original).guests,2);
});

function gmailUI(language='de') {
  const {ctx,original,calls}=env();
  const localized={...booking,language};
  original.payload.body.data=b64('Termindaten: SB1.'+b64(JSON.stringify(localized))+'.END');
  const builder=()=>({
    setHeader(header){this.header=header;return this;},
    addSection(section){this.widgets=section.widgets;return this;},
    setNavigation(navigation){this.card=navigation.card;return this;},
    setStateChanged(changed){this.changed=changed;return this;},
    build(){return this;},
  });
  const textWidget=()=>({
    setText(text){this.text=text;return this;},
    setOnClickAction(action){this.action=action;return this;},
  });
  ctx.CardService={
    newCardBuilder:builder, newActionResponseBuilder:builder,
    newCardHeader:()=>({setTitle(title){this.title=title;return this;}}),
    newCardSection:()=>({widgets:[],addWidget(widget){this.widgets.push(widget);return this;}}),
    newButtonSet:()=>({buttons:[],addButton(button){this.buttons.push(button);return this;}}),
    newTextButton:textWidget, newTextParagraph:textWidget,
    newAction:()=>({
      setFunctionName(name){this.name=name;return this;},
      setParameters(parameters){this.parameters=parameters;return this;},
    }),
    newNavigation:()=>({updateCard(card){this.card=card;return this;}}),
  };
  let locked=false;
  ctx.LockService={getScriptLock:()=>({
    tryLock(){assert.equal(locked,false);locked=true;return true;},
    releaseLock(){assert.equal(locked,true);locked=false;},
  })};
  const open=()=>ctx.onGmailMessageOpen({gmail:{messageId:original.id}})[0];
  const click=(card,label,messageId=original.id)=>{
    const button=card.widgets.flatMap(widget=>widget.buttons??[widget]).find(widget=>widget.text===label);
    assert.ok(button?.action,'Missing button '+label);
    const {name,parameters}=button.action;
    const response=ctx[name]({gmail:{messageId},commonEventObject:{parameters}});
    assert.equal(locked,false);
    return response.card;
  };
  const text=card=>card.widgets.map(widget=>widget.text).join('\n');
  return {open,click,text,calls,original,ctx,localized};
}

test('Gmail previews are local to the open message, escape notes and only send on final approval',()=>{
  for(const language of ['de','en','tr']) {
    const {open,click,text,calls,ctx,localized}=gmailUI(language);
    const card=open();
    assert.match(text(card),/19:30 Uhr · 2 PAX/);
    assert.match(text(card),/&lt;special&gt;<br>notes/);
    assert.doesNotMatch(text(card),/<special>/);
    const preview=click(card,'Annehmen');
    const reply=ctx.guestMail_(localized,'accept');
    assert.ok(text(preview).includes(ctx.safeText_(reply.preview)));
    const back=click(preview,'Zurück');
    const reviewed=click(back,'Annehmen');
    assert.equal(calls.mail.length,0);
    assert.equal(calls.events.length,0);
    const done=click(reviewed,'Zusage senden und eintragen');
    assertReply(calls.mail[0],reply);
    assert.equal(calls.mail.length,1);
    assert.equal(calls.events.length,1);
    assert.match(text(done),/Zugesagt/);
    assert.match(text(open()),/Zugesagt/);
  }
});

test('Gmail decline preview uses the guest language and only the final button sends a refusal',()=>{
  for(const language of ['de','en','tr']) {
    const {open,click,text,calls,ctx,localized}=gmailUI(language);
    const preview=click(open(),'Ablehnen');
    const reply=ctx.guestMail_(localized,'reject');
    assert.ok(text(preview).includes(ctx.safeText_(reply.preview)));
    assert.equal(calls.mail.length,0);
    assert.equal(calls.events.length,0);
    const done=click(preview,'Absage senden');
    assertReply(calls.mail[0],reply);
    assert.equal(calls.mail.length,1);
    assert.equal(calls.events.length,0);
    assert.match(text(done),/Absage gesendet/);
  }
});

test('Gmail callbacks resolve the open message before comparing its API identifier',()=>{
  const {ctx,open,click,text,calls,original}=gmailUI();
  const get=ctx.Gmail.Users.Messages.get;
  ctx.Gmail.Users.Messages.get=(account,id)=>get(account,id==='gmail-context'?original.id:id);
  const card=open();
  assert.match(text(click(card,'Ablehnen','gmail-context')),/Leider ist kein Tisch frei/);
  assert.equal(calls.mail.length,0);
});

test('stale Gmail actions cannot send for another message or a request that no longer validates',()=>{
  const {open,click,calls,original}=gmailUI();
  const preview=click(open(),'Annehmen');
  assert.throws(()=>click(preview,'Zusage senden und eintragen','other'),/ursprüngliche Anfrage/);
  original.payload.body.data=b64('No booking data');
  assert.throws(()=>click(preview,'Zusage senden und eintragen'),/nicht geprüft/);
  assert.equal(open().widgets.some(widget=>widget.action||widget.buttons),false);
  assert.equal(calls.mail.length,0);
  assert.equal(calls.events.length,0);
});
