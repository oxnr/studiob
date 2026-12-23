// Private Gmail add-on, installed only in the Studio B operator account.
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
function calendarId_() {
  const props = PropertiesService.getScriptProperties();
  let id = props.getProperty('calendarId');
  if (!id) {
    const calendar = Calendar.Calendars.insert({summary:'Studio B · Reservierungen', timeZone:ZONE});
    id = calendar.id;
    props.setProperty('calendarId', id);
  }
  return id;
}

function setupStudioB() {
  requireStudioB_();
  const lock = LockService.getScriptLock();
  lock.waitLock(3000);
  try { calendarId_(); } finally { lock.releaseLock(); }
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
    const data = part.body.data;
    const bytes = typeof data === 'string' ? Utilities.base64DecodeWebSafe(data) : data;
    return Utilities.newBlob(bytes).getDataAsString('UTF-8');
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
  const text = textPart_(message.payload, 'text/plain');
  const plain = text.includes('SB1.') ? text : textPart_(message.payload, 'text/html')
    .replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/g, ' ');
  const fields = plain.split(/(?:^|\s)\**Termindaten\**\s*:?\s*/i);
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
function rejection_(b) {
  const date = b.date.split('-').reverse().join('.');
  const texts = {
    de: 'Hallo '+b.name+',\n\nvielen Dank für deine Anfrage. Leider haben wir am '+date+' um '+b.time+' Uhr keinen freien Tisch für euch. Vielleicht klappt es an einem anderen Tag.\n\nLiebe Grüße\nDein Studio-B-Team',
    en: 'Hi '+b.name+',\n\nthank you for your request. Unfortunately, we have no table available on '+date+' at '+b.time+' (Berlin time). We hope to welcome you another time.\n\nBest wishes,\nYour Studio B team',
    tr: 'Merhaba '+b.name+',\n\nrezervasyon talebiniz için teşekkür ederiz. Maalesef '+date+' tarihinde saat '+b.time+' için boş masamız yok. Sizi başka bir zaman ağırlamayı umuyoruz.\n\nSevgiler,\nStudio B ekibi'
  };
  return texts[b.language];
}
function outbound_(original, b, choice) {
  const text = choice === 'accept' ? acceptance_(b) : rejection_(b);
  const mid = header_(original, 'message-id').trim();
  if (!/^<[^<>\s]+@[^<>\s]+>$/.test(mid)) throw Error('Keine gültige Message-ID für den Antwortentwurf.');
  const subject = 'Re: '+header_(original, 'subject');
  // Fold encoded words between complete Unicode characters (RFC 2047, max 75 per word).
  const encoded = subject.match(/.{1,24}/gu).map(s => '=?UTF-8?B?'+Utilities.base64Encode(s,Utilities.Charset.UTF_8)+'?=').join('\r\n ');
  const body = Utilities.base64Encode(text.replace(/\n/g,'\r\n'), Utilities.Charset.UTF_8).match(/.{1,76}/g).join('\r\n');
  const raw = ['From: '+OWNER_EMAIL,'To: '+b.email,'Subject: '+encoded,
    'In-Reply-To: '+mid,'References: '+mid,'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',body].join('\r\n');
  return {threadId:original.threadId,raw:Utilities.base64EncodeWebSafe(raw,Utilities.Charset.UTF_8)};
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
  const fields = [['Gast',b.name],['Personen',b.guests],['Termin',b.date+' · '+b.time+' Uhr (Berlin)'],['E-Mail',b.email],['Telefon',b.phone],
    ['Sprache',b.language],['Nachricht',b.note || '–'],['Anfrage-ID',b.requestId]];
  return { id:'b'+b.requestId.replace(/-/g,''), summary:b.guests+' PAX · '+b.name+' · Studio B',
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

// Persist only the source ID and the outcome. A timeout after Gmail accepted a
// message must never trigger another send, even if Calendar is unavailable.
function state_(original, booking) {
  const saved = PropertiesService.getScriptProperties().getProperty('request.'+booking.requestId);
  if (!saved) return '';
  const [id, state] = saved.split(':');
  return id === original.id ? state : 'duplicate';
}

function decision_(original, b, choice) {
  if (!['accept','reject','calendar'].includes(choice)) throw Error('Ungültige Aktion.');
  const props = PropertiesService.getScriptProperties();
  const remember = state => props.setProperty('request.'+b.requestId,original.id+':'+state);
  let state = state_(original,b);
  if (['booked','declined','duplicate'].includes(state)) return state;
  if (state === 'calendarPending' && choice !== 'calendar') return state;
  if (state !== 'calendarPending') {
    const thread = Gmail.Users.Threads.get('me',original.threadId,{format:'full'});
    const replies = (thread.messages || []).filter(m =>
      (m.labelIds || []).includes('SENT') && mailbox_(header_(m,'from')) === OWNER_EMAIL &&
      mailbox_(header_(m,'to')) === b.email.toLowerCase());
    if (replies.some(m => confirms_(m,original,b))) {
      remember('calendarPending');
    } else {
      if (replies.length) return 'answered';
      if (state === 'uncertain') return 'uncertain';
      if ((thread.messages || []).some(m => (m.labelIds || []).includes('DRAFT'))) return 'draft';
      if (choice === 'calendar') return 'unconfirmed';
      if (Utilities.parseDate(b.date+' '+b.time,ZONE,'yyyy-MM-dd HH:mm').getTime() <= Date.now()) return 'expired';
      const message = outbound_(original,b,choice);
      if (choice === 'accept') calendarId_();
      remember('uncertain');
      try {
        const sent = Gmail.Users.Messages.send(message,'me');
        if (!sent || !sent.id) return 'uncertain';
      } catch (_) { return 'uncertain'; }
      if (choice === 'reject') {
        remember('declined');
        return 'declined';
      }
      remember('calendarPending');
    }
  }
  try {
    saveEvent_(calendarId_(),b,original);
  } catch (_) { return 'calendarPending'; }
  remember('booked');
  return 'booked';
}

const STATUS_TEXT = {
  booked: 'Zugesagt und im Kalender „Studio B · Reservierungen“ eingetragen.',
  declined: 'Absage gesendet. Kein Kalendereintrag angelegt.',
  calendarPending: 'Zusage versendet. Der Kalendereintrag ist noch offen.',
  duplicate: 'Diese Anfrage-ID wurde schon in einer anderen Nachricht bearbeitet. Bitte prüfe die Unterhaltung.',
  answered: 'Es gibt bereits eine Antwort an den Gast. Bitte prüfe sie in Gmail.',
  draft: 'In dieser Unterhaltung ist noch ein Entwurf offen. Bitte prüfe ihn zuerst.',
  uncertain: 'Versand unklar. Prüfe „Gesendet“. Eine zweite E-Mail ist gesperrt.',
  unconfirmed: 'Keine gesendete Zusage für diesen Termin gefunden.',
  expired: 'Der angefragte Termin liegt in der Vergangenheit.'
};

function safeText_(value) {
  return String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\r?\n/g,'<br>');
}

function bookingCard_(original,b,status,preview) {
  const section = CardService.newCardSection();
  const paragraph = text => section.addWidget(CardService.newTextParagraph().setText(text));
  function button(label,step) {
    const action = CardService.newAction().setFunctionName('bookingAction')
      .setParameters({source:original.id,step});
    return CardService.newTextButton().setText(label).setOnClickAction(action);
  }
  if (!b) {
    paragraph('Bei einer neuen Tischanfrage stehen „Zusage“ und „Absage“ direkt in der E-Mail. Für ältere Anfragen öffne die ursprüngliche Formward-Nachricht.');
  } else {
    const date = b.date.split('-').reverse().join('.');
    paragraph('<b>'+date+' · '+b.time+' Uhr · '+b.guests+' PAX</b><br>'+safeText_(b.name)+
      '<br>'+safeText_(b.email)+'<br>'+safeText_(b.phone));
    if (b.note) paragraph('<b>Gastnotiz</b><br>'+safeText_(b.note));
    if (status) {
      paragraph(STATUS_TEXT[status]);
      if (status === 'calendarPending' || status === 'uncertain') {
        section.addWidget(button('Kalendereintrag prüfen','calendar'));
      }
    } else if (preview) {
      const accept = preview === 'accept';
      paragraph('<b>Antwort an '+safeText_(b.email)+'</b><br><br>'+safeText_(accept ? acceptance_(b) : rejection_(b)));
      section.addWidget(button(accept ? 'Zusage senden und eintragen' : 'Absage senden','send-'+preview));
      section.addWidget(button('Zurück','back'));
    } else {
      section.addWidget(CardService.newButtonSet()
        .addButton(button('Annehmen','accept')).addButton(button('Ablehnen','reject')));
      section.addWidget(button('Gesendete Zusage eintragen','calendar'));
    }
  }
  return CardService.newCardBuilder()
    .setHeader(CardService.newCardHeader().setTitle('Studio B · Reservierung'))
    .addSection(section).build();
}

function onGmailMessageOpen(e) {
  requireStudioB_();
  const original = Gmail.Users.Messages.get('me',e.gmail.messageId,{format:'full'});
  const b = booking_(original);
  return [bookingCard_(original,b,b && state_(original,b))];
}

function bookingAction(e) {
  requireStudioB_();
  const {source,step} = e.commonEventObject.parameters;
  if (!source) throw Error('Anfrage-ID fehlt. Bitte die ursprüngliche Anfrage erneut öffnen.');
  if (!e.gmail?.messageId) throw Error('Keine geöffnete Nachricht. Bitte die ursprüngliche Anfrage erneut öffnen.');
  const original = Gmail.Users.Messages.get('me',e.gmail.messageId,{format:'full'});
  if (original?.id !== source) throw Error('Bitte die ursprüngliche Anfrage erneut öffnen.');
  const b = booking_(original);
  if (!b) throw Error('Die Reservierungsdaten konnten nicht geprüft werden.');
  let status = state_(original,b);
  const preview = ['accept','reject'].includes(step) ? step : null;
  if (['send-accept','send-reject','calendar'].includes(step)) {
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(2500)) throw Error('Eine Anfrage wird bearbeitet. Bitte erneut öffnen.');
    try { status = decision_(original,b,step.replace(/^send-/,'')); }
    finally { lock.releaseLock(); }
  }
  const card = bookingCard_(original,b,status,preview);
  return CardService.newActionResponseBuilder()
    .setNavigation(CardService.newNavigation().updateCard(card)).setStateChanged(true).build();
}
