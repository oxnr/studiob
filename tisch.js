(() => {
  // Keep the private link in memory only, even while the page is loading.
  function readLink() {
    const fragment = location.hash;
    history.replaceState(null, '', location.pathname);
    const match = /^#(accept|reject)\.([a-f0-9]{64})$/.exec(fragment);
    return match && { choice: match[1], token: match[2] };
  }
  let current = readLink();
  const get = id => document.getElementById(id);
  const messages = {
    invalid: ['Link ungültig', 'Öffne die aktuelle Tischanfrage in der Studio-B-Mail.'],
    expired: ['Link abgelaufen', 'Prüfe den Termin und die bisherige Antwort in Gmail.'],
    unavailable: ['Anfrage nicht geladen', 'Öffne den Link später erneut über die Studio-B-Mail.'],
    busy: ['In Bearbeitung', 'Prüfe in Kürze den Stand über die Studio-B-Mail.'],
    booked: ['Tisch bestätigt', 'Die Zusage wurde gesendet. Der Tisch steht im Reservierungskalender.'],
    declined: ['Absage gesendet', 'Für diese Anfrage wurde kein Kalendereintrag angelegt.'],
    calendarPending: ['Zusage gesendet', 'Der Kalendereintrag ist noch offen. Bitte prüfe ihn vor einer manuellen Eintragung.'],
    answered: ['Schon beantwortet', 'Prüfe die bisherige Antwort in Gmail.'],
    draft: ['Entwurf vorhanden', 'Bitte prüfe zuerst den offenen Entwurf in Gmail.'],
    duplicate: ['Doppelte Anfrage', 'Prüfe die ursprüngliche Anfrage in Gmail.'],
    uncertain: ['Versand unklar', 'Bitte prüfe in Gmail unter „Gesendet“ und im Kalender, bevor du erneut antwortest.'],
  };

  function clearPreview() {
    get('preview').hidden = true;
    get('send').disabled = true;
    for (const id of ['name', 'email', 'date', 'time', 'guests', 'reply', 'send']) get(id).textContent = '';
  }

  function finish(status) {
    current = null;
    clearPreview();
    [get('title').textContent, get('detail').textContent] = messages[status];
  }

  function showPreview(data) {
    const date = new Date(data.date + 'T00:00:00Z');
    if (data.choice !== current.choice || !Number.isFinite(date.getTime()) ||
        date.toISOString().slice(0, 10) !== data.date || !/^(?:09|1\d|2[0-3]):(?:00|30)$/.test(data.time) ||
        !Number.isInteger(data.guests) || data.guests < 1 || data.guests > 20 ||
        ![data.name, data.email, data.reply].every(s => typeof s === 'string' && s.trim()) ||
        !/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(data.email)) return finish('invalid');

    const accept = data.choice === 'accept';
    get('title').textContent = accept ? 'Zusage prüfen' : 'Absage prüfen';
    get('detail').textContent = accept
      ? 'Beim Senden wird der Tisch für 90 Minuten im Kalender eingetragen.'
      : 'Bei einer Absage bleibt der Kalender unverändert.';
    get('date').textContent = date.toLocaleDateString('de-DE', { timeZone: 'UTC', dateStyle: 'medium' });
    get('time').textContent = data.time + ' Uhr';
    get('guests').textContent = data.guests;
    for (const id of ['name', 'email', 'reply']) get(id).textContent = data[id];
    get('send').textContent = accept ? 'Zusage senden und eintragen' : 'Absage senden';
    get('preview').hidden = false;
    get('send').disabled = false;
  }

  async function request(op) {
    const link = current;
    if (!link) return finish('invalid');
    const endpoint = window.STUDIO_B_CONFIG?.reservationEndpoint;
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]{20,160}\/exec$/.test(endpoint)) return finish('unavailable');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    const fallback = op === 'confirm' ? 'uncertain' : 'unavailable';
    try {
      const response = await fetch(endpoint, {
        method: 'POST', credentials: 'omit', redirect: 'follow', cache: 'no-store', referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify({ op, ...link }), signal: controller.signal,
      });
      if (!response.ok) throw Error();
      const result = await response.json();
      if (current !== link) return;
      if (result?.ok === true && result.status === 'open' && op === 'preview') return showPreview(result);
      if (result?.ok === false && ['busy', 'invalid'].includes(result.code)) return finish(result.code);
      finish(result?.ok === true && Object.hasOwn(messages, result.status) ? result.status : fallback);
    } catch {
      if (current === link) finish(fallback);
    } finally {
      clearTimeout(timer);
    }
  }

  function load() {
    clearPreview();
    get('title').textContent = 'Tischanfrage';
    get('detail').textContent = 'Wir laden die Anfrage …';
    return request('preview');
  }
  window.addEventListener('DOMContentLoaded', () => {
    const send = get('send');
    send.addEventListener('click', () => {
      if (!current || send.disabled || location.hash) return;
      send.disabled = true;
      send.textContent = 'Wird gesendet …';
      return request('confirm');
    });
    window.addEventListener('hashchange', () => {
      current = readLink();
      return load();
    });
    window.addEventListener('pagehide', () => finish('invalid'));
    return load();
  }, { once: true });
})();
