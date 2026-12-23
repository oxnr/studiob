// The private preview, plain text and HTML share one set of guest-facing words.
function guestMail_(b,choice) {
  const yes=choice==='accept', solo=b.guests===1;
  const route='https://www.google.com/maps/dir/?api=1&destination=Studio%20B%2C%20Oranienstra%C3%9Fe%20168%2C%2010999%20Berlin';
  const address='Oranienstraße 168, 10999 Berlin';
  const date=new Date(b.date+'T12:00:00Z').toLocaleDateString({de:'de-DE',en:'en-GB',tr:'tr-TR'}[b.language],
    {weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Berlin'});
  const c={
    de:{
      subject:yes?'Dein Tisch bei Studio B ist reserviert':'Leider kein freier Tisch bei Studio B',
      title:yes?'Dein Tisch ist reserviert.':'Leider ist kein Tisch frei.',
      hello:'Hallo '+b.name+',',
      message:yes?(solo?'wie schön, dass du vorbeikommst. Wir freuen uns auf dich!':'wie schön, dass ihr vorbeikommt. Wir freuen uns auf euch!'):
        'danke für deine Anfrage. Am '+date+' um '+b.time+' Uhr können wir leider keinen Tisch für '+b.guests+(solo?' Person':' Personen')+' reservieren.',
      slot:b.time+' Uhr · '+b.guests+(solo?' Person':' Personen'),
      directions:'Route in Google Maps öffnen',
      help:yes?'Falls sich etwas ändert, antworte einfach auf diese Mail.':
        'Passt auch eine andere Uhrzeit? Schreib uns einfach zurück. Wir schauen gern nach.',
      sign:'Liebe Grüße aus Kreuzberg\nDein Studio-B-Team'
    },
    en:{
      subject:yes?'Your table at Studio B is confirmed':'No table available at Studio B',
      title:yes?'Your table is booked.':'Sorry, no table available.',
      hello:'Hi '+b.name+',',
      message:yes?'Thanks for booking with us. We look forward to seeing you in Kreuzberg!':
        'Thanks for getting in touch. Unfortunately, we have no table available for '+b.guests+(solo?' guest':' guests')+' on '+date+' at '+b.time+'.',
      slot:b.time+' · '+b.guests+(solo?' guest':' guests'),
      directions:'Get directions in Google Maps',
      help:yes?'If your plans change, just reply to this email.':
        'Would another time work for you? Reply to this email and we’ll be happy to check.',
      sign:'Warm wishes,\nThe Studio B team'
    },
    tr:{
      subject:yes?'Studio B rezervasyonunuz onaylandı':'Studio B’de istediğiniz saatte yer yok',
      title:yes?'Masanız ayrıldı.':'Maalesef yerimiz yok.',
      hello:'Merhaba '+b.name+',',
      message:yes?'Rezervasyonunuz için teşekkürler. Sizi Kreuzberg’de ağırlamak için sabırsızlanıyoruz!':
        'İlginiz için teşekkür ederiz. '+date+' günü saat '+b.time+' için '+b.guests+' kişilik boş masamız yok.',
      slot:b.time+' · '+b.guests+' kişi',
      directions:'Google Haritalar’da yol tarifi al',
      help:yes?'Planınız değişirse bu e-postayı yanıtlamanız yeterli.':
        'Başka bir saat size uyar mı? Bu e-postayı yanıtlayın, sizin için kontrol edelim.',
      sign:'Sevgiler,\nStudio B ekibi'
    }
  }[b.language];
  const preview=[c.title,c.hello+'\n'+c.message,yes && date+'\n'+c.slot,yes && address+'\n'+c.directions,c.help,c.sign].filter(Boolean).join('\n\n');
  const text=yes?preview.replace('\n'+c.directions+'\n\n','\n'+c.directions+'\n'+route+'\n\n'):preview;
  const html=`<table role="presentation" lang="${b.language}" width="100%" border="0" cellpadding="0" cellspacing="0" align="center" bgcolor="#fbf8f2" style="max-width:530px;table-layout:fixed;color:#171312;font:16px/24px Helvetica,Arial,sans-serif">
  <tr><td bgcolor="#efeae4" style="padding:16px 6%;border-top:5px solid #381b21;border-bottom:1px solid #d5ccc0">
    <table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0"><tr>
      <td><img src="cid:logo@studiob.bar" alt="Studio B" width="112" height="51" style="display:block;border:0;color:#171312;font:bold 20px Helvetica,Arial,sans-serif"></td>
      <td align="right" style="color:#381b21;font:italic 18px/23px Georgia,serif">Kreuzberg</td>
    </tr></table>
  </td></tr>
  <tr><td style="padding:25px 6% 20px;word-break:break-word">
    <h1 style="margin:0 0 17px;font:normal 35px/39px Georgia,serif;letter-spacing:-1px;color:#381b21">${c.title}</h1>
    ${safeText_(c.hello)}<br>${c.message}
  </td></tr>
  ${yes?`<tr><td bgcolor="#efeae4" style="padding:19px 6%;border-top:1px solid #d5ccc0;border-bottom:1px solid #d5ccc0">
    <div style="font:normal 23px/29px Georgia,serif;color:#381b21">${date}</div>
    <div style="font-weight:bold;padding-top:5px">${c.slot}</div>
    <div style="padding:5px 0 15px;color:#594d45;font-size:15px">${address}</div>
    <a href="${safeText_(route)}" style="display:inline-block;padding:14px 18px;font:bold 14px/20px Helvetica,Arial,sans-serif;color:#fff;background-color:#381b21;text-decoration:none">${c.directions}&nbsp; ↗</a>
  </td></tr>`:''}
  <tr><td style="padding:${yes?20:0}px 6% 24px">${c.help}<div style="margin-top:16px;font:italic 19px/25px Georgia,serif;color:#381b21">${safeText_(c.sign)}</div></td></tr>
</table>`;
  return {subject:c.subject,preview,text,html};
}
