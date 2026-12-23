import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const script = readFileSync(new URL('../tisch.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../tisch.html', import.meta.url), 'utf8');
const endpoint = 'https://script.google.com/macros/s/' + 'a'.repeat(30) + '/exec';
const token = 'b'.repeat(64);
const preview = { ok: true, status: 'open', choice: 'accept', date: '2027-01-03', time: '11:00',
  guests: 3, name: '<img src=x>', email: 'gast@example.test', reply: 'Hallo\n\nBis bald!' };

function page(hash, answer) {
  const events = {};
  const calls = [];
  const nodes = Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(([, id]) =>
    [id, { addEventListener(type, fn) { this[type] = fn; } }]));
  const location = { hash, pathname: '/tisch.html' };
  vm.runInNewContext(script, {
    AbortController, setTimeout, clearTimeout, location,
    history: { replaceState(_state, _title, url) { assert.equal(url, '/tisch.html'); location.hash = ''; } },
    document: { getElementById: id => nodes[id] },
    window: { STUDIO_B_CONFIG: { reservationEndpoint: endpoint }, addEventListener(type, fn) { events[type] = fn; } },
    fetch: async (url, options) => {
      assert.equal(url, endpoint);
      assert.equal(options.credentials, 'omit');
      assert.equal(options.cache, 'no-store');
      assert.equal(options.referrerPolicy, 'no-referrer');
      assert.equal(options.method, 'POST');
      const body = JSON.parse(options.body);
      calls.push(body);
      return { ok: true, json: () => answer(body) };
    },
  });
  assert.equal(location.hash, '');
  return { events, nodes, calls, location };
}

test('private review previews on open, sends once on a double tap and clears guest data', async () => {
  for (const choice of ['accept', 'reject']) {
    const accept = choice === 'accept';
    const { nodes, calls, events } = page('#' + choice + '.' + token, ({ op }) =>
      op === 'preview' ? { ...preview, choice } : { ok: true, status: accept ? 'booked' : 'declined' });
    await events.DOMContentLoaded();
    assert.deepEqual(calls, [{ op: 'preview', choice, token }]);
    assert.equal(nodes.name.textContent, preview.name);
    assert.equal(nodes.reply.textContent, preview.reply);
    assert.equal(nodes.email.textContent, preview.email);
    assert.equal(nodes.send.disabled, false);
    assert.equal(nodes.send.textContent, accept ? 'Zusage senden und eintragen' : 'Absage senden');
    await Promise.all([nodes.send.click(), nodes.send.click()]);
    assert.deepEqual(calls.slice(1), [{ op: 'confirm', choice, token }]);
    assert.equal(nodes.title.textContent, accept ? 'Tisch bestätigt' : 'Absage gesendet');
    assert.equal(nodes.preview.hidden, true);
    assert.equal(nodes.reply.textContent, '');
    assert.equal(nodes.email.textContent, '');
  }
});

test('invalid, expired, partial or mismatched previews never enable sending', async () => {
  for (const result of [{ ok: false, code: 'invalid' }, { ...preview, status: 'expired' },
    { ...preview, choice: 'reject' }, { ...preview, email: '' }, { ...preview, date: '2027-02-31' }]) {
    const { events, nodes, calls } = page('#accept.' + token, () => result);
    await events.DOMContentLoaded();
    await nodes.send.click();
    assert.equal(calls.length, 1);
    assert.equal(nodes.send.disabled, true);
    assert.equal(nodes.name.textContent, '');
  }
  const missing = page('#accept.invalid', () => preview);
  await missing.events.DOMContentLoaded();
  assert.equal(missing.calls.length, 0);
});

test('a replaced or closed tab cannot display a stale reply and ambiguous sends never retry', async () => {
  let release;
  const old = new Promise(resolve => { release = resolve; });
  const { events, nodes, calls, location } = page('#accept.' + token, ({ op, choice }) => {
    if (op === 'confirm') throw Error('timeout');
    return choice === 'accept' ? old : { ...preview, choice };
  });
  const loading = events.DOMContentLoaded();
  location.hash = '#reject.' + token;
  await events.hashchange();
  release(preview);
  await loading;
  assert.equal(nodes.send.textContent, 'Absage senden');
  await nodes.send.click();
  await nodes.send.click();
  assert.equal(nodes.title.textContent, 'Versand unklar');
  assert.equal(calls.filter(c => c.op === 'confirm').length, 1);
  location.hash = '#reject.' + token;
  const next = events.hashchange();
  events.pagehide();
  await next;
  assert.equal(nodes.preview.hidden, true);
  assert.equal(nodes.name.textContent, '');
});
