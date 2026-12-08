const OWNER = 'studio.b.bln@gmail.com';
function requireOwner_() {
  if (Session.getActiveUser().getEmail().toLowerCase() !== OWNER) throw Error('Nur für das Studio-B-Team.');
}
function doGet() {
  requireOwner_();
  return HtmlService.createHtmlOutputFromFile('Agenda').setTitle('Studio B · Tischanfragen')
    .addMetaTag('viewport','width=device-width, initial-scale=1');
}
function loadRequests_() {
  requireOwner_();
  const rows = new Map();
  let unreadable = 0;
  for (let start = 0;; start += 100) {
    const threads = GmailApp.search('subject:"Reservierungsanfrage" -in:trash -in:spam', start, 100);
    if (!threads.length) break;
    GmailApp.getMessagesForThreads(threads).flat().forEach(message => {
      const match = /^Studio B · Reservierungsanfrage · (\d{4}-\d\d-\d\d) (\d\d:\d\d) · ([a-f0-9-]{36})$/.exec(message.getSubject());
      if (!match || rows.has(match[3])) return;
      const link = /https:\/\/studiob\.bar\/reply\.html(?:\?action=accept)?#v1=([\w-]+)/.exec(message.getPlainBody()) ||
        /https:\/\/studiob\.bar\/reply\.html(?:\?action=accept)?#v1=([\w-]+)/.exec(message.getBody());
      let name = '', guests = '', email = '', language = 'de';
      if (link) {
        try {
          const data = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(link[1])).getDataAsString('UTF-8'));
          if (data.requestId === match[3] && data.date === match[1] && data.time === match[2]) {
            name = String(data.name); guests = Number(data.guests); email = String(data.email); language = data.language;
          }
        } catch (_) {}
      }
      if (!name) unreadable++;
      rows.set(match[3], { id:match[3], email, language, date: match[1], time: match[2], name, guests });
    });
    if (threads.length < 100) break;
  }
  return { today: Utilities.formatDate(new Date(),'Europe/Berlin','yyyy-MM-dd'), rows: Array.from(rows.values()), unreadable };
}
function listRequests() {
  const result = loadRequests_();
  result.rows = result.rows.map(({id,date,time,name,guests,email}) => ({id,date,time,name,guests,canReply:Boolean(email)}));
  return result;
}
function saveConfirmation(id) {
  requireOwner_();
  const lock=LockService.getUserLock();
  lock.waitLock(10000);
  try {
    const row=loadRequests_().rows.find(r=>r.id===id);
    if (!row || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(row.email)) throw Error('Empfänger in der Originalmail prüfen.');
    const subject='Studio B · '+row.date+' '+row.time+' · '+id;
    const existing=GmailApp.getDrafts().find(d=>d.getMessage().getSubject()===subject);
    if (!existing) {
      const language=['de','en','tr'].includes(row.language)?row.language:'de';
      const date=Utilities.formatDate(new Date(row.date+'T12:00:00Z'),'Europe/Berlin','dd.MM.yyyy');
      const body={
        de:'Hallo '+row.name+',\n\nwir bestätigen deinen Tisch am '+date+' um '+row.time+' Uhr für '+row.guests+' Person(en).',
        en:'Hello '+row.name+',\n\nyour table for '+row.guests+' is confirmed for '+date+' at '+row.time+'.',
        tr:'Merhaba '+row.name+',\n\n'+date+' tarihinde saat '+row.time+' için '+row.guests+' kişilik masa rezervasyonunuzu onaylıyoruz.'
      };
      GmailApp.createDraft(row.email,subject,body[language]+'\n\nStudio B · Oranienstraße 168, Berlin');
    }
    return 'In Gmail unter Entwürfe gespeichert. Vor dem Senden bitte prüfen.';
  } finally {lock.releaseLock();}
}
