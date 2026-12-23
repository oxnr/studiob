// Public intake only mails Studio B. A separate per-choice capability is sent exclusively to the operator.
function doPost(event) {
  const json = body => ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
  let input;
  try {
    const raw = event.postData.contents;
    if (typeof raw !== 'string' || raw.length > 8192) throw Error();
    input = JSON.parse(raw);
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error();
    if ('op' in input) {
      if (!['preview','confirm'].includes(input.op) || !['accept','reject'].includes(input.choice) ||
          typeof input.token !== 'string' || !/^[a-f0-9]{64}$/.test(input.token) ||
          Object.keys(input).length !== 3) throw Error();
    } else {
      input = validateReservation(input,new Date());
      if ((input.date === '2026-12-24' && input.time >= '18:00') ||
          (input.date === '2026-12-31' && input.time >= '22:00')) throw Error();
    }
  } catch (_) { return json({success:false,ok:false,code:'invalid'}); }

  const lock=LockService.getScriptLock();
  if (!lock.tryLock(5000)) return json({success:false,ok:false,code:'busy'});
  try {
    const props=PropertiesService.getScriptProperties();
    return json(input.op ? directAction_(input,props) : directRequest_(input,props));
  } catch (_) {
    return json({success:false,ok:false,code:input.op ? 'unavailable' : 'delivery_unknown'});
  } finally { lock.releaseLock(); }
}

function digest_(text) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,text,Utilities.Charset.UTF_8));
}

function directRequest_(b,props) {
  const now=Date.now();
  const id=b.requestId.replace(/-/g,'');
  const key='direct.'+id;
  const digest=digest_(JSON.stringify(b));
  const success={success:true,requestId:b.requestId};
  const records=props.getProperties();
  if (records[key]) {
    const prev=JSON.parse(records[key]);
    if (prev.digest!==digest) return {success:false,code:'conflict'};
    return prev.source ? success : {success:false,code:'delivery_unknown'};
  }
  let recent=0, day=0;
  for (const [k,v] of Object.entries(records)) {
    if (!k.startsWith('direct.')) continue;
    const record=JSON.parse(v);
    if (now-record.created < 600000) recent++;
    if (now-record.created < 86400000) day++;
    if (record.expires<=now) props.deleteProperty(k);
  }
  if (recent>=15 || day>=80 || props.getProperty('request.'+b.requestId)) return {success:false,code:'unavailable'};
  const record={created:now,expires:now+7*86400000,digest,b};
  const link=choice=>{
    const token=id+Utilities.getUuid().replace(/-/g,'');
    record[choice]=digest_(token);
    return 'https://studiob.bar/tisch.html#'+choice+'.'+token;
  };
  const html=noticeHtml_(b,link('accept'),link('reject'));
  const subject='Tischanfrage | '+b.date.split('-').reverse().join('.')+' '+b.time+' | '+b.guests+' PAX | '+id.slice(0,8);
  const body=Utilities.base64Encode(html,Utilities.Charset.UTF_8).match(/.{1,76}/g).join('\r\n');
  const raw=['From: Studio B <'+OWNER_EMAIL+'>','To: '+OWNER_EMAIL,'Subject: '+subject,
    'MIME-Version: 1.0','Content-Type: text/html; charset=UTF-8','Content-Transfer-Encoding: base64','',body].join('\r\n');
  // Never send a second notification if Gmail accepted the first but its response was lost.
  props.setProperty(key,JSON.stringify(record));
  const sent=Gmail.Users.Messages.send({raw:Utilities.base64EncodeWebSafe(raw,Utilities.Charset.UTF_8)},'me');
  if (!sent || !sent.id) throw Error('Gmail');
  record.source=sent.id;
  props.setProperty(key,JSON.stringify(record));
  return success;
}

function directAction_({op,choice,token},props) {
  const key='direct.'+token.slice(0,32);
  const r=JSON.parse(props.getProperty(key)||'null');
  if (!r || !r.source || r[choice]!==digest_(token)) return {ok:false,code:'invalid'};
  if (r.expires<=Date.now()) {
    props.deleteProperty(key);
    return {ok:true,status:'expired'};
  }
  if (r.status) return {ok:true,status:r.status};
  const b=r.b;
  const prior=state_({id:r.source},b);
  if (prior) return {ok:true,status:prior};
  if (Utilities.parseDate(b.date+' '+b.time,ZONE,'yyyy-MM-dd HH:mm').getTime()<=Date.now()) {
    return {ok:true,status:'expired'};
  }
  if (op==='preview') {
    return {ok:true,status:'open',choice,date:b.date,time:b.time,guests:b.guests,name:b.name,email:b.email,
      reply:choice==='accept' ? acceptance_(b) : rejection_(b)};
  }
  const original=Gmail.Users.Messages.get('me',r.source,{format:'full'});
  if (!original || original.id!==r.source || (original.labelIds||[]).includes('TRASH')) return {ok:false,code:'invalid'};
  const status=decision_(original,b,choice);
  if (['booked','declined'].includes(status)) {
    r.status=status;
    delete r.b;
    props.setProperty(key,JSON.stringify(r));
  }
  return {ok:true,status};
}
