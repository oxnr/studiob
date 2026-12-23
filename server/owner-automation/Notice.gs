function noticeHtml_(b, acceptUrl, rejectUrl) {
  if (!/^https:\/\/studiob\.bar\/tisch\.html#accept\.[a-f0-9]{64}$/.test(acceptUrl) ||
      !/^https:\/\/studiob\.bar\/tisch\.html#reject\.[a-f0-9]{64}$/.test(rejectUrl)) {
    throw Error('Ungültiger Bestätigungslink.');
  }
  const day = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][new Date(b.date+'T12:00:00Z').getUTCDay()];
  const date = b.date.split('-').reverse().join('.');
  const language = {de:'Deutsch', en:'Englisch', tr:'Türkisch'}[b.language];
  const email = /^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,63}$/i.test(b.email)
    ? '<a href="mailto:'+b.email+'" style="color:#381b21">'+safeText_(b.email)+'</a>'
    : safeText_(b.email);
  const table = 'role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0"';
  const button = 'display:block;text-align:center;padding:15px 4px;font:bold 16px/20px Arial,sans-serif;text-decoration:none;border:1px solid #381b21';
  return `<table ${table} lang="de" align="center" bgcolor="#fbf8f2" style="max-width:480px;table-layout:fixed;font:16px/23px Arial,sans-serif;color:#171312">
  <tr><td bgcolor="#381b21" style="padding:14px 20px;color:#ebcf97;font:bold 12px/18px Arial,sans-serif;letter-spacing:1.5px">STUDIO B &nbsp;·&nbsp; TISCHANFRAGE</td></tr>
  <tr><td style="padding:18px 20px 14px;word-break:break-word">
    <div style="font:28px/34px Georgia,serif;color:#381b21">${day}, ${safeText_(date)}</div>
    <div style="font:bold 18px/26px Arial,sans-serif">${safeText_(b.time)} Uhr &nbsp;·&nbsp; ${safeText_(b.guests)} ${b.guests===1?'Person':'Personen'}</div>
    <div style="padding-top:6px">${safeText_(b.name)}</div>
  </td></tr>
  <tr><td style="padding:0 20px">
    <table ${table}><tr>
      <td width="48%" bgcolor="#381b21"><a href="${acceptUrl}" style="${button};background:#381b21;color:#ffffff">Zusage</a></td>
      <td width="4%"></td>
      <td width="48%"><a href="${rejectUrl}" style="${button};background:#fbf8f2;color:#381b21">Absage</a></td>
    </tr></table>
    <div style="padding:10px 0 16px;font:14px/20px Arial,sans-serif;color:#655951">Du siehst zuerst die Vorschau. Erst mit dem zweiten Tipp sendest du die Antwort.</div>
  </td></tr>
  <tr><td style="padding:0 20px 18px;word-break:break-word">
    <div style="border-top:1px solid #d5ccc0;padding-top:14px;font:bold 12px/18px Arial,sans-serif;letter-spacing:1px;color:#75582b">KONTAKT &nbsp;·&nbsp; ${safeText_(language)}</div>
    <div style="padding-top:6px;word-break:break-all">${email}</div>
    <div>${safeText_(b.phone)}</div>
    ${b.note ? '<div style="margin-top:14px;padding-left:12px;border-left:2px solid #b18f54"><b>Gastnotiz</b><br>'+safeText_(b.note)+'</div>' : ''}
  </td></tr>
  <tr><td bgcolor="#efeae4" style="padding:12px 20px;font:13px/18px Arial,sans-serif;color:#655951">Die Links sind privat. Bitte leite diese E-Mail nicht weiter.</td></tr>
</table>`;
}
