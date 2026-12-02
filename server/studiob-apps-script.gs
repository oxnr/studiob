// Deploy the web app as the Studio B owner. Applications submit JSON as text/plain.
function doPost(event) {
  function json(result) {
    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  }
  let booking;
  try {
    const raw = event.postData.contents;
    if (typeof raw !== 'string' || raw.length > 8192) throw Error();
    booking = validateReservation(JSON.parse(raw), new Date());
  } catch (_) {
    return json({success: false, code: 'invalid_input'});
  }
  try {
    return json(deliverReservation(booking));
  } catch (_) {
    return json({success: false, code: 'delivery_unknown'});
  }
}

function validateReservation(input, now) {
  const fields = ['name', 'email', 'phone', 'note', 'date', 'time', 'guests', 'language', 'requestId', 'website'];
  if (!input || typeof input !== 'object' || Object.keys(input).some(k => !fields.includes(k))) throw Error();
  function text(key, min, max, multiline) {
    const value = input[key] === undefined && min === 0 ? '' : input[key];
    const control = multiline ? /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/ : /[\x00-\x1f\x7f]/;
    if (typeof value !== 'string' || value.length > max || value.trim().length < min || control.test(value)) throw Error();
    return value.trim();
  }
  const name = text('name', 2, 100);
  const email = text('email', 3, 254);
  const phone = text('phone', 7, 40);
  const note = text('note', 0, 1000, true);
  const date = text('date', 10, 10);
  const time = text('time', 5, 5);
  const language = text('language', 2, 2);
  const requestId = text('requestId', 36, 36).toLowerCase();
  if (text('website', 0, 200) || !/^[^\s@<>(),;:"\\]{1,64}@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$/i.test(email) ||
      !/^[+\d(). -]+$/.test(phone) || !/^\d{7,15}$/.test(phone.replace(/\D/g, '')) ||
      !['de','en','tr'].includes(language) || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(requestId)) throw Error();
  if (!['number','string'].includes(typeof input.guests) || !/^\d{1,2}$/.test(String(input.guests))) throw Error();
  const guests = Number(input.guests);
  if (guests < 1 || guests > 20 || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^(?:09|1\d|2[0-3]):(?:00|30)$/.test(time)) throw Error();
  const bookingDate = new Date(date + 'T00:00:00Z');
  const localNow = Utilities.formatDate(now, 'Europe/Berlin', 'yyyy-MM-dd HH:mm');
  if (bookingDate.toISOString().slice(0, 10) !== date || date + ' ' + time <= localNow ||
      bookingDate.getTime() - Date.parse(localNow.slice(0, 10) + 'T00:00:00Z') > 180 * 86400000) throw Error();
  return {requestId, name, email, phone, note, date, time, guests, language};
}

function ownerEmail(b) {
  const owner = 'studio.b.bln@gmail.com';
  const date = b.date.split('-').reverse().join('.');
  const slot = b.date + ' ' + b.time;
  const copy = {
    de: ['Deine Tischreservierung', 'Hallo ' + b.name + ',', 'wir bestätigen deinen Tisch für ' +
      b.guests + (b.guests === 1 ? ' Person' : ' Personen') + ' am ' + date + ' um ' + b.time + ' Uhr.', 'Liebe Grüße\nDein Studio-B-Team'],
    en: ['Your table reservation', 'Hi ' + b.name + ',', 'your table for ' +
      b.guests + (b.guests === 1 ? ' guest' : ' guests') + ' on ' + b.date + ' at ' + b.time + ' is confirmed.', 'Best wishes,\nYour Studio B team'],
    tr: ['Masa rezervasyonunuz', 'Merhaba ' + b.name + ',', date + ' günü saat ' + b.time + ' için ' +
      b.guests + ' kişilik masa rezervasyonunuzu onaylıyoruz.', 'Sevgiler,\nStudio B ekibi']
  }[b.language];
  const compose = 'https://mail.google.com/mail/u/?view=cm&fs=1&authuser=' + encodeURIComponent(owner) +
    '&to=' + encodeURIComponent(b.email) + '&su=' + encodeURIComponent('Studio B · ' + copy[0] + ' · ' + slot) +
    '&body=' + encodeURIComponent(copy.slice(1).join('\n\n') + '\nOranienstraße 168 · 10999 Berlin');
  const reply = {v:1, name:b.name, email:b.email, date:b.date, time:b.time,
    guests:b.guests, language:b.language, requestId:b.requestId};
  const more = b.email.includes('%') ? '' : 'https://studiob.bar/reply.html#v1=' +
    Utilities.base64EncodeWebSafe(JSON.stringify(reply), Utilities.Charset.UTF_8).replace(/=+$/, '');
  const fields = ['Termin: ' + date + ', ' + b.time + ' Uhr (Berlin) · ' + b.guests + (b.guests === 1 ? ' Person' : ' Personen'),
    'Name: ' + b.name, 'E-Mail: ' + b.email, 'Telefon: ' + b.phone, 'Sprache: ' + b.language,
    b.note && 'Nachricht: ' + b.note].filter(Boolean).join('\n');
  function html(value) {
    return value.replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c]);
  }
  const hint = 'OK öffnet die Zusage als Entwurf in Gmail. Prüfen und auf „Senden“ klicken.';
  return {
    to:owner, replyTo:b.email, name:'Studio B Reservierung',
    subject:'Studio B · Reservierungsanfrage · ' + slot + ' · ' + b.requestId,
    body:['Neue Tischanfrage', fields, hint, compose, more && 'Andere Antwort: ' + more,
      'Anfrage-ID: ' + b.requestId].filter(Boolean).join('\n\n'),
    htmlBody:'<h2>Neue Tischanfrage</h2><p>' + html(fields).replace(/\r\n|\r|\n/g, '<br>') + '</p>' +
      '<p><a style="display:inline-block;background:#381b21;color:#fff;padding:12px 24px;text-decoration:none" href="' +
      html(compose) + '">OK – Zusage vorbereiten</a></p><p>' + hint + '</p>' +
      (more ? '<p><a href="' + html(more) + '">Andere Antwort</a></p>' : '') + '<small>Anfrage-ID: ' + b.requestId + '</small>'
  };
}

function deliverReservation(b) {
  const key = 'reservation:' + b.requestId;
  const digest = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,
      JSON.stringify(b), Utilities.Charset.UTF_8));
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return {success:false, code:'busy'};
  try {
    const props = PropertiesService.getScriptProperties();
    const records = props.getProperties();
    const now = Date.now();
    let recent = 0;
    for (const id of Object.keys(records)) {
      if (!id.startsWith('reservation:')) continue;
      const [stamp, state, hash] = records[id].split('|');
      if (now - Number(stamp) > 86400000) {
        props.deleteProperty(id);
        continue;
      }
      if (id === key) {
        if (hash !== digest) return {success:false, code:'conflict'};
        return state === 'sent' ? {success:true, requestId:b.requestId} : {success:false, code:'delivery_unknown'};
      }
      if (now - Number(stamp) < 600000) recent++;
    }
    const testAddress = (records.TEST_CC_EMAIL || '').trim().toLowerCase();
    const copyTest = now < Date.parse('2026-12-05T00:00:00+01:00') && b.email.toLowerCase() === testAddress;
    if (recent >= 15 || MailApp.getRemainingDailyQuota() < (copyTest ? 2 : 1)) return {success:false, code:'unavailable'};
    const message = ownerEmail(b);
    if (copyTest) message.cc = testAddress;
    // Keep an ambiguous attempt when MailApp throws or the completion write fails.
    props.setProperty(key, now + '|pending|' + digest);
    MailApp.sendEmail(message);
    props.setProperty(key, now + '|sent|' + digest);
    return {success:true, requestId:b.requestId};
  } finally { lock.releaseLock(); }
}
