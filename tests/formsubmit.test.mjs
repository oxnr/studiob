import assert from 'node:assert/strict';
import test from 'node:test';
import { submitReservation } from '../formsubmit-service.js';
import { decodeReplyFragment } from '../reservation-reply.js';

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
  const result = await submitReservation(booking, { now });
  assert.equal(result.success, undefined);
  const draft = result.draft;
  const mailto = new URL(draft.mailto);
  assert.equal(mailto.pathname, 'studio.b.bln@gmail.com');
  assert.equal(mailto.searchParams.get('body'), draft.body);
  const gmail = new URL(draft.gmail);
  assert.equal(gmail.searchParams.get('to'), mailto.pathname);
  assert.equal(gmail.searchParams.get('body'), draft.body);
  assert.match(draft.body, /Window seat/);
  const reply = decodeReplyFragment(new URL(draft.body.split('\r\n').at(-1)).hash);
  assert.equal(reply.email, booking.email);
  assert.equal(reply.requestId, booking.requestId);
  assert.equal(calls.length, 0);
});

test('unexpected endpoint generates a draft only', async t => {
  const calls = browser(t);
  for (const value of ['https://formsubmit.co/ajax/old', endpoint + '?target=other', endpoint.replace('script.google.com','example.invalid'), endpoint + '\n']) {
    globalThis.window.STUDIO_B_CONFIG.reservationEndpoint = value;
    assert.ok((await submitReservation(booking, { now })).draft);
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
  const calls = browser(t, [], 'https://studiob.bar', '');
  const {draft} = await submitReservation({ ...booking, email: 'guest%tag@example.invalid' }, { now });
  assert.match(draft.body, /guest%tag@example.invalid/);
  assert.doesNotMatch(draft.body, /reply.html/);
  assert.equal(calls.length, 0);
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
      assert.equal(error.draft.to, 'studio.b.bln@gmail.com');
      assert.match(error.message, /Please call Studio B/);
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
