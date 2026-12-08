// Private standalone Apps Script. Run setupStudioB once in the operator account.
const OWNER_EMAIL = 'studio.b.bln@gmail.com';
const SOURCE_EMAIL = 'no-reply@formward.eu';
const ZONE = 'Europe/Berlin';
const SLOT_MINUTES = 90;
const REQUEST_SUBJECT = /^Studio B · Reservierungsanfrage · (\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) · ([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/i;

function requireStudioB_() {
  if (Gmail.Users.getProfile('me').emailAddress.toLowerCase() !== OWNER_EMAIL) {
    throw Error('Bitte ausschließlich mit dem Studio-B-Betreiberkonto einrichten.');
  }
}
function setupStudioB() {
  requireStudioB_();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const props = PropertiesService.getScriptProperties();
    if (!props.getProperty('calendarId')) {
      const calendar = Calendar.Calendars.insert({summary:'Studio B · Reservierungen', timeZone:ZONE});
      props.setProperty('calendarId', calendar.id);
    }
    if (!props.getProperty('started')) props.setProperty('started', String(Math.floor(Date.now()/1000)));
    if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'syncStudioB')) {
      ScriptApp.newTrigger('syncStudioB').timeBased().everyMinutes(5).create();
    }
  } finally { lock.releaseLock(); }
  syncStudioB();
}

function header_(message, key) {
  const raw=((message.payload.headers || []).find(h => h.name.toLowerCase() === key) || {}).value || '';
  if (key !== 'subject') return raw;
  return raw.replace(/(\?=)\s+(?==\?)/g,'$1').replace(/=\?([^?]+)\?([bq])\?([^?]*)\?=/gi,
    (_, charset, encoding, payload) => {
      if (!/^(utf-8|us-ascii|iso-8859-1)$/i.test(charset)) return _;
      const bytes=encoding.toLowerCase()==='b' ? Utilities.base64Decode(payload) :
        Array.from(payload.replace(/_/g,' ').replace(/=([0-9a-f]{2})/gi,(_,h)=>String.fromCharCode(parseInt(h,16))),c=>c.charCodeAt(0));
      return Utilities.newBlob(bytes).getDataAsString(charset);
    });
}
function mailbox_(value) {
  const match = /^(?:(?:"[^"\r\n]*"|[^"@,;<>\r\n]*)\s*<([^<>\r\n]+)>|([^<>\r\n]+))$/.exec(value.trim());
  const address = match && (match[1] || match[2]).trim();
  return address && /^[^\s@<>(),;:"\\\x00-\x1f]+@[a-z\d][a-z\d.-]*\.[a-z]{2,63}$/i.test(address) ? address.toLowerCase() : '';
}
function textPart_(part, mime) {
  if (part.mimeType === mime && !part.filename && part.body && part.body.data) {
    return Utilities.newBlob(Utilities.base64DecodeWebSafe(part.body.data)).getDataAsString('UTF-8');
  }
  for (const child of part.parts || []) {
    const text = textPart_(child, mime);
    if (text) return text;
  }
  return '';
}
function booking_(message) {
  const match = REQUEST_SUBJECT.exec(header_(message, 'subject'));
  if (!match || mailbox_(header_(message, 'from')) !== SOURCE_EMAIL) return null;
  const auth = header_(message, 'authentication-results');
  if (!/^\s*mx\.google\.com\s*;/i.test(auth) ||
      !/\bdkim=pass\b[^;]*\bheader\.(?:i=@|d=)formward\.eu(?:\s|;|$)/i.test(auth)) return null;
  const plain = textPart_(message.payload, 'text/plain') ||
    textPart_(message.payload, 'text/html').replace(/<[^>]*>/g, ' ');
  const fields = plain.split(/(?:^|\s)Termindaten\s*:?\s*/i);
  const frame = fields.length > 1 && /^SB1\.([\w\s-]{1,14000}?)\.END\b/.exec(fields.pop());
  if (!frame) return null;
  let b;
  try {
    const encoded = frame[1].replace(/\s/g,'');
    b = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(encoded.padEnd(Math.ceil(encoded.length/4)*4,'='))).getDataAsString('UTF-8'));
  } catch (_) { return null; }
  const guest = mailbox_(header_(message, 'reply-to'));
  if (!b || b.requestId !== match[3] || b.date !== match[1] || b.time !== match[2] ||
      !guest || typeof b.email !== 'string' || b.email.toLowerCase() !== guest ||
      !Number.isInteger(b.guests) || b.guests < 1 || b.guests > 20 ||
      !['de','en','tr'].includes(b.language) || typeof b.name !== 'string' ||
      !b.name.trim() || b.name.length > 100 || /[\x00-\x1f\x7f]/.test(b.name) ||
      typeof b.phone !== 'string' || !/^[+\d ().-]{7,40}$/.test(b.phone) || !/^\d{7,15}$/.test(b.phone.replace(/\D/g,'')) ||
      typeof b.note !== 'string' || b.note.length > 1000 ||
      !/^(?:09|1\d|2[0-3]):(?:00|30)$/.test(b.time)) return null;
  const date = new Date(b.date+'T12:00:00Z');
  if (isNaN(date.getTime()) || date.toISOString().slice(0,10) !== b.date) return null;
  return b;
}
function acceptance_(b) {
  const date = b.date.split('-').reverse().join('.');
  const texts = {
    de: 'Hallo '+b.name+',\n\nwir bestätigen deinen Tisch für '+b.guests+' '+(b.guests===1?'Person':'Personen')+' am '+date+' um '+b.time+' Uhr.\n\nLiebe Grüße\nDein Studio-B-Team',
    en: 'Hi '+b.name+',\n\nyour table for '+b.guests+' on '+date+' at '+b.time+' (Berlin time) is confirmed.\n\nBest wishes,\nYour Studio B team',
    tr: 'Merhaba '+b.name+',\n\n'+date+' tarihinde saat '+b.time+' için '+b.guests+' kişilik masa rezervasyonunuzu onaylıyoruz.\n\nSevgiler,\nStudio B ekibi'
  };
  return texts[b.language];
}
function createDraft_(original, b) {
  const mid = header_(original, 'message-id').trim();
  if (!/^<[^<>\s]+@[^<>\s]+>$/.test(mid)) throw Error('Keine gültige Message-ID für den Antwortentwurf.');
  const subject = 'Re: '+header_(original, 'subject');
  // Fold encoded words between complete Unicode characters (RFC 2047, max 75 per word).
  const encoded = subject.match(/.{1,24}/gu).map(s => '=?UTF-8?B?'+Utilities.base64Encode(s,Utilities.Charset.UTF_8)+'?=').join('\r\n ');
  const body = Utilities.base64Encode(acceptance_(b).replace(/\n/g,'\r\n'), Utilities.Charset.UTF_8).match(/.{1,76}/g).join('\r\n');
  const raw = ['From: '+OWNER_EMAIL,'To: '+b.email,'Subject: '+encoded,
    'In-Reply-To: '+mid,'References: '+mid,'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',body].join('\r\n');
  Gmail.Users.Drafts.create({message:{threadId:original.threadId,raw:Utilities.base64EncodeWebSafe(raw,Utilities.Charset.UTF_8)}},'me');
}
function confirms_(message, original, b) {
  if (!(message.labelIds || []).includes('SENT') || message.threadId !== original.threadId ||
      mailbox_(header_(message,'from')) !== OWNER_EMAIL || mailbox_(header_(message,'to')) !== b.email.toLowerCase() ||
      header_(message,'cc') || header_(message,'bcc') ||
      header_(message,'subject').replace(/^(?:re|aw):\s*/i,'') !== header_(original,'subject')) return false;
  const normalize = s => s.normalize('NFC').replace(/\s+/g,' ').trim();
  // Only the operator's own text, before mobile signatures or quoted messages.
  const body = textPart_(message.payload,'text/plain').replace(/\r\n?/g,'\n');
  const own = normalize(body.split(/\n(?:>\s?|On [^\n]*wrote:\s*$|Am [^\n]*schrieb[^\n]*:\s*$|-- ?$)/m)[0]);
  return own === normalize(acceptance_(b)) || /^(?:OK|BESTÄTIGT)[.!]?$/i.test(own);
}
function event_(b, original) {
  const start = Utilities.parseDate(b.date+' '+b.time,ZONE,'yyyy-MM-dd HH:mm');
  const end = new Date(start.getTime()+SLOT_MINUTES*60000);
  // Calendar supports HTML in descriptions. Encode all guest-supplied values as text.
  const esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const fields = [['Gast',b.name],['Personen',b.guests],['E-Mail',b.email],['Telefon',b.phone],
    ['Sprache',b.language],['Nachricht',b.note || '–'],['Anfrage-ID',b.requestId]];
  return { id:'b'+b.requestId.replace(/-/g,''), summary:'Studio B · '+b.guests+' Pers. · '+b.name,
    location:'Oranienstraße 168, 10999 Berlin', visibility:'private',
    start:{dateTime:start.toISOString(),timeZone:ZONE}, end:{dateTime:end.toISOString(),timeZone:ZONE},
    description:fields.map(([k,v])=>k+': '+esc(v)).join('\n'),
    extendedProperties:{private:{studioBRequest:b.requestId,studioBSource:original.id}}
  };
}
function saveEvent_(calendarId,b,original) {
  const event=event_(b,original);
  try { Calendar.Events.insert(event,calendarId,{sendUpdates:'none'}); }
  catch (error) {
    // Includes retry after a successful insert whose response was lost.
    let found;
    try {found=Calendar.Events.get(calendarId,event.id);} catch (_) {throw error;}
    const source=found && found.extendedProperties && found.extendedProperties.private;
    if (!source || source.studioBSource !== original.id || source.studioBRequest !== b.requestId || found.status==='cancelled') throw error;
  }
}
function labels_() {
  const all=Gmail.Users.Labels.list('me').labels || [];
  const labels={};
  for (const key of ['Entwurf','Kalender','Geprueft','Pruefen']) {
    const name='StudioB-'+key;
    labels[key]=(all.find(l=>l.name===name) || Gmail.Users.Labels.create({name},'me')).id;
  }
  return labels;
}
function tag_(id,labels) { Gmail.Users.Messages.modify({addLabelIds:labels},'me',id); }
function ids_(query) {
  const ids=[]; let token;
  do {
    const options={q:query,maxResults:100};
    if (token) options.pageToken=token;
    const batch=Gmail.Users.Messages.list('me',options);
    (batch.messages || []).forEach(msg=>ids.push(msg.id)); token=batch.nextPageToken;
  } while(token);
  return ids;
}
function syncStudioB() {
  requireStudioB_();
  const lock=LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const props=PropertiesService.getScriptProperties();
    const calendar=props.getProperty('calendarId'), started=props.getProperty('started');
    if (!calendar || !started) throw Error('Zuerst setupStudioB ausführen.');
    const labels=labels_();
    const scope=' after:'+started+' subject:Reservierungsanfrage -in:trash -in:spam';
    const errors=[];
    // Snapshot IDs before adding labels; otherwise pagination can skip messages.
    const originals=ids_('from:'+SOURCE_EMAIL+scope+' -label:StudioB-Entwurf -label:StudioB-Pruefen');
    for (const id of originals) {
      try {
        const original=Gmail.Users.Messages.get('me',id,{format:'full'});
        const b=booking_(original);
        if (!b) {tag_(id,[labels.Pruefen]); continue;}
        const thread=Gmail.Users.Threads.get('me',original.threadId,{format:'metadata',metadataHeaders:['To','From']});
        const answered=(thread.messages || []).some(m=>
          (m.labelIds || []).some(l=>l==='DRAFT'||l==='SENT') && mailbox_(header_(m,'to'))===b.email.toLowerCase());
        if (!answered) createDraft_(original,b);
        tag_(id,[labels.Entwurf]);
      } catch (_) {errors.push(id);}
    }
    for (const id of ids_('in:sent'+scope+' -label:StudioB-Geprueft')) {
      try {
        const sent=Gmail.Users.Messages.get('me',id,{format:'full'});
        const thread=Gmail.Users.Threads.get('me',sent.threadId,{format:'full'});
        for (const original of thread.messages || []) {
          if (Number(original.internalDate) < Number(started)*1000) continue;
          const b=booking_(original);
          if (!b || !confirms_(sent,original,b)) continue;
          saveEvent_(calendar,b,original);
          tag_(original.id,[labels.Kalender]);
          break;
        }
        tag_(id,[labels.Geprueft]);
      } catch (_) {errors.push(id);}
    }
    if (errors.length) throw Error('Erneuter Versuch beim nächsten Lauf. Interne Gmail-IDs: '+errors.join(', '));
  } finally { lock.releaseLock(); }
}
