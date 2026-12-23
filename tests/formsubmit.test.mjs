import assert from 'node:assert/strict';
import test from 'node:test';
import { submitReservation } from '../formsubmit-service.js';

const endpoint = 'https://script.google.com/macros/s/test_deployment_id_not_a_real_id/exec';
const now = new Date('2026-10-20T10:00:00Z');
const booking = {
  name: 'Example Guest', email: 'guest@example.invalid', phone: '+49 30 1234567',
  guests: '2', date: '2026-10-21', time: '18:30', note: 'Window seat',
  website: '', language: 'de', requestId: '550e8400-e29b-41d4-a716-446655440000',
};
const success = { success: true, requestId: booking.requestId };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

function browser(t, responses = [], origin = 'https://studiob.bar', configured = endpoint) {
  const originals = new Map(['window', 'location', 'fetch'].map(key =>
    [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push({ url, options });
    assert.ok(responses.length, 'Unexpected external request');
    const result = responses.shift();
    if (result instanceof Error) throw result;
    return typeof result === 'function' ? result(url, options) : result;
  };
  for (const [key, value] of Object.entries({
    window: { STUDIO_B_CONFIG: { reservationEndpoint: configured } },
    location: { origin }, fetch: fetcher,
  })) Object.defineProperty(globalThis, key, { value, writable: true, configurable: true });
  t.after(() => {
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  return calls;
}

test('previews send nothing; missing live configuration fails instead of claiming preview success', async t => {
  const calls = browser(t, [], 'http://127.0.0.1:8767');
  assert.deepEqual(await submitReservation(booking, { now }), { preview: true });
  globalThis.location.origin = 'https://preview.example.invalid';
  assert.deepEqual(await submitReservation(booking, { now }), { preview: true });
  globalThis.location.origin = 'https://studiob.bar';
  globalThis.window.STUDIO_B_CONFIG.reservationEndpoint = '';
  await assert.rejects(submitReservation(booking, { now }), { code: 'unavailable' });
  assert.equal(calls.length, 0);
});

test('unexpected endpoint leaves the form unavailable and does not transmit data', async t => {
  const calls = browser(t);
  for (const value of ['https://formsubmit.co/ajax/old', endpoint + '?target=other', endpoint.replace('script.google.com','example.invalid'), endpoint + '\n']) {
    globalThis.window.STUDIO_B_CONFIG.reservationEndpoint = value;
    await assert.rejects(submitReservation(booking, { now }), { code: 'unavailable' });
  }
  assert.equal(calls.length, 0);
});

test('native request sends validated fields and accepts only its receipt', async t => {
  const calls = browser(t, [json(success)]);
  const result = await submitReservation({ ...booking, to: 'other@example.invalid', replyLink: 'https://example.invalid' }, { now });
  assert.equal(result.success, true);
  assert.equal(result.requestId, booking.requestId);
  assert.equal(calls.length, 1);
  const { url, options } = calls[0];
  assert.equal(url, endpoint);
  assert.equal(options.credentials, 'omit');
  assert.equal(options.redirect, 'follow');
  assert.match(options.headers['Content-Type'], /^text\/plain/);
  assert.deepEqual(JSON.parse(options.body), { ...booking, guests: 2 });
});

test('addresses unsupported by the reply helper remain usable for correspondence', async t => {
  const calls = browser(t, [json(success)]);
  const email = 'guest%tag@example.invalid';
  const result = await submitReservation({ ...booking, email }, { now });
  assert.equal(result.success, true);
  assert.equal(JSON.parse(calls[0].options.body).email, email);
});

test('invalid inputs and honeypot are rejected before network activity', async t => {
  const calls = browser(t);
  for (const patch of [
    { guests: 0 }, { guests: 21 }, { guests: true }, { guests: '2.5' },
    { name: 'Guest\r\nBcc: other@example.invalid' }, { name: 'x' },
    { email: 'guest@example.invalid\nBcc:other@example.invalid' },
    { email: 'two@example.invalid,other@example.invalid' },
    { phone: '+123456' }, { phone: '+1234567890123456' },
    { note: 'x'.repeat(1001) }, { note: 'bad\u0000value' },
    { date: '2026-02-30' }, { date: '2026-1-2' },
    { time: '08:30' }, { time: '18:15' }, { time: '24:00' },
    { requestId: 'not-a-uuid' }, { website: 'bot' },
  ]) await assert.rejects(submitReservation({ ...booking, ...patch }, { now }), { code: 'invalid_input' });
  await assert.rejects(submitReservation(null, { now }), { code: 'invalid_input' });
  assert.equal(calls.length, 0);
});

test('Berlin dates account for midnight, daylight saving and 180-day bounds', async t => {
  const calls = browser(t, [json(success), json(success), json(success)]);
  for (const [instant, date, time, code] of [
    ['2026-10-20T10:00:20Z', '2026-10-20', '12:00', 'past_slot'],
    ['2026-10-20T10:00:20Z', '2026-10-20', '12:30', null],
    ['2026-10-20T22:30:00Z', '2026-10-20', '23:30', 'past_slot'],
    ['2026-10-20T22:30:00Z', '2026-10-21', '09:00', null],
    ['2026-10-26T08:30:00Z', '2026-10-26', '09:30', 'past_slot'],
    ['2026-10-26T08:30:00Z', '2026-10-26', '10:00', null],
    ['2026-10-20T10:00:00Z', '2027-04-19', '18:30', 'date_too_far'],
  ]) {
    const submission = submitReservation({ ...booking, date, time }, { now: new Date(instant) });
    if (code) await assert.rejects(submission, { code });
    else assert.equal((await submission).success, true);
  }
  assert.equal(calls.length, 3);
});

test('holiday closing times exclude late requests only on the two affected dates', async t => {
  const allowed = [
    ['2026-12-24', '17:30'], ['2026-12-25', '23:30'], ['2026-12-26', '23:30'],
    ['2026-12-31', '21:30'], ['2027-01-01', '23:30'],
  ];
  const calls = browser(t, allowed.map(() => json(success)));
  for (const [date, time] of [['2026-12-24', '18:00'], ['2026-12-24', '23:30'], ['2026-12-31', '22:00']]) {
    await assert.rejects(submitReservation({ ...booking, date, time }, { now }), { code: 'invalid_input' });
  }
  assert.equal(calls.length, 0);
  for (const [date, time] of allowed) {
    assert.equal((await submitReservation({ ...booking, date, time }, { now })).success, true);
  }
  assert.equal(calls.length, allowed.length);
});

test('provider errors, malformed responses and unknown success shapes fail without retries', async t => {
  const failures = [
    [json({ success: false, message: 'Rejected' }), false],
    [json({ success: false }, 429), false],
    [json({ success: false }, 500), true],
    [json({ success: false, code: 'delivery_unknown' }), true],
    [json({ success: 'true' }), true],
    [json({ success: true, requestId: 'other-id' }), true],
    [json({}), true],
    [new Response('<html>Error</html>'), true],
    [new TypeError('Network failure'), true],
  ];
  const calls = browser(t, failures.map(([response]) => response));
  for (const [, deliveryUnknown] of failures) {
    await assert.rejects(submitReservation({ ...booking, language: 'en' }, { now }), error => {
      assert.equal(error.deliveryUnknown, deliveryUnknown);
      assert.equal(error.draft, undefined);
      assert.match(error.message, /Please call \+49 30 67392575/);
      return true;
    });
  }
  assert.equal(calls.length, failures.length);
});

test('timeout aborts once and reports uncertain delivery without automatic retry', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const calls = browser(t, [async (url, options) => new Promise((resolve, reject) => {
    options.signal.addEventListener('abort', () => reject(new Error('Aborted')));
  })]);
  const pending = submitReservation(booking, { now });
  const rejected = assert.rejects(pending, { deliveryUnknown: true, code: 'network_error' });
  t.mock.timers.tick(25000);
  await rejected;
  assert.equal(calls.length, 1);
});

const formward = 'https://forms.formward.eu/f/exampleForm42';

test('Formward routes native replies to the guest with complete visit details and no compose links', async t => {
  const calls = browser(t, ['de', 'en', 'tr'].map(id => json({ ok: true, id, files: 0 })), 'https://studiob.bar', formward);
  for (const language of ['de', 'en', 'tr']) {
    const email = language === 'tr' ? 'guest%tag@example.invalid' : 'guest+test@example.invalid';
    const note = 'Çağla – Fensterplatz ☕\nSB1.fake.END';
    const result = await submitReservation({
      ...booking, language, email, note, to: 'wrong@example.invalid', _replyto: 'fake@example.invalid',
      _cc: 'private@example.invalid', _webhook: 'https://example.invalid/', 'Andere Antwort': 'https://example.invalid/',
    }, { now });
    assert.equal(result.success, true);
    assert.equal(result.requestId, booking.requestId);
    const { url, options } = calls.at(-1);
    assert.equal(url, formward);
    assert.deepEqual(options.headers, { Accept: 'application/json' });
    assert.equal(options.method, 'POST');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    const data = options.body;
    assert.ok(data instanceof URLSearchParams);
    assert.equal(data.get('_gotcha'), '');
    assert.equal(data.get('_replyto'), email);
    assert.ok(data.get('_subject').includes(booking.requestId));
    assert.equal(data.get('Anfrage-ID'), booking.requestId);
    assert.equal(data.get('Nachricht'), note);
    assert.equal([...data.keys()].at(-1), 'Termindaten');
    assert.match(data.get('Termindaten'), /^SB1\.[A-Za-z0-9_-]+\.END$/);
    const encoded = data.get('Termindaten').split('.')[1];
    assert.deepEqual(JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')), {
      requestId: booking.requestId, name: booking.name, email, phone: booking.phone,
      guests: 2, date: booking.date, time: booking.time, language, note,
    });
    assert.equal(data.get('Name'), booking.name);
    assert.equal(data.get('E-Mail'), email);
    assert.equal(data.get('Telefon'), booking.phone);
    assert.equal(data.get('Termin'), booking.date + ' ' + booking.time + ' (Berlin)');
    assert.equal(data.get('Personen'), booking.guests);
    assert.equal(data.get('Sprache'), language);
    assert.match(data.get('Antwort an den Gast'), /Originalmail.*„Antworten“/);
    assert.match(data.get('Antwort an den Gast'), /goldene B.*„Annehmen“.*„Ablehnen“.*prüfen und senden.*Kalender/);
    assert.doesNotMatch(data.get('Antwort an den Gast'), /https?:|mailto:|googlegmail:/i);
    assert.deepEqual([...data.keys()].sort(), [
      '_gotcha', '_subject', '_replyto', 'Termindaten', 'Name', 'E-Mail', 'Telefon', 'Termin',
      'Personen', 'Sprache', 'Nachricht', 'Anfrage-ID', 'Antwort an den Gast',
    ].sort());
  }
  assert.equal(calls.length, 3);
});

test('calendar metadata preserves decomposed guest text and fits the parser at maximum form lengths', async t => {
  const calls = browser(t, [json({ ok: true, id: 'maximum' })], 'https://studiob.bar', formward);
  const name = 'Gu\u0308n' + '庭'.repeat(96);
  const note = 'I\u0307yi 🫖\n' + '庭'.repeat(992);
  const email = 'a'.repeat(64) + '@' + ['b'.repeat(63), 'c'.repeat(63), 'd'.repeat(61)].join('.');
  assert.equal(name.length, 100);
  assert.equal(note.length, 1000);
  assert.equal(email.length, 254);
  assert.notEqual(name.normalize('NFC'), name);

  await submitReservation({ ...booking, name, note, email }, { now });
  const data = calls[0].options.body;
  const frame = data.get('Termindaten');
  assert.ok(frame.length < 14000, 'Termindaten fits the owner parser');
  const body = JSON.parse(Buffer.from(frame.slice(4, -4), 'base64url').toString('utf8'));
  for (const [value, field] of [['name', 'Name'], ['email', '_replyto'], ['note', 'Nachricht']]) {
    assert.equal(body[value], data.get(field));
  }
  assert.equal(body.name, name);
  assert.equal(body.note, note);
});

test('Formward rejects other destinations or non-positive receipts without sending again', async t => {
  const replies = [
    json({ ok: true, files: 0 }), // Spam acknowledgements have no stored submission ID.
    json({ ok: true, id: ' ' }), json({ ok: 'true', id: 'submission' }), json({ ok: true, id: 'submission' }, 201),
    json({ ok: false, error: 'submission limit reached' }, 402), json({ ok: false }, 429),
  ];
  const calls = browser(t, replies, 'https://studiob.bar', formward);
  for (const wrong of [formward + '?to=public', formward + '#frag', formward + '/', 'https://forms.formward.eu.example/f/form', 'http://forms.formward.eu/f/form']) {
    globalThis.window.STUDIO_B_CONFIG.reservationEndpoint = wrong;
    await assert.rejects(submitReservation(booking, { now }), { code: 'unavailable' });
  }
  assert.equal(calls.length, 0);
  globalThis.window.STUDIO_B_CONFIG.reservationEndpoint = formward;
  for (const deliveryUnknown of [true, true, true, true, false, false]) {
    await assert.rejects(submitReservation(booking, { now }), { code: 'provider_error', deliveryUnknown });
  }
  assert.equal(calls.length, 6);
});
