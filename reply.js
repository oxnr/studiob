import { decodeReplyFragment, createReplyDraft, formatReplyDate } from './reservation-reply.js?v=20261202-formward';

const get = id => document.getElementById(id);
const languageNames = { de: 'Deutsch', en: 'Englisch', tr: 'Türkisch' };
let booking;
let action;

function updateCopyButton() {
  get('copy-reply').disabled = !get('reply-body').value.trim();
  get('mail-status').hidden = true;
}

function updateDraft() {
  const section = get('draft-section');
  section.hidden = false;
  try {
    const draft = createReplyDraft(booking, action, {
      date: get('alternative-date').value, time: get('alternative-time').value,
      question: get('question').value,
    });
    get('reply-body').value = draft.body;
    get('reply-body').lang = booking.language;
    get('draft-notice').textContent = `Entwurf auf ${languageNames[booking.language]}. Du kannst die Nachricht vor dem Kopieren ändern.`;
    updateCopyButton();
  } catch (error) {
    // Clear the previous action, so incomplete questions cannot send an older acceptance.
    get('reply-body').value = '';
    get('draft-notice').textContent = error.message;
    updateCopyButton();
  }
}

function loadBooking() {
  booking = undefined;
  action = undefined;
  get('reply-workspace').hidden = true;
  get('reply-error').hidden = true;
  ['draft-section', 'custom-slot', 'question-field', 'mail-status'].forEach(id => { get(id).hidden = true; });
  ['reply-body', 'question'].forEach(id => { get(id).value = ''; });
  get('copy-reply').disabled = true;
  document.querySelectorAll('[data-action]').forEach(button => button.setAttribute('aria-pressed', 'false'));
  try {
    const preset = new URLSearchParams(location.search).get('action');
    booking = decodeReplyFragment(location.hash);
    // The payload remains in memory only; reload requires opening the original mail link.
    history.replaceState(null, '', location.pathname);
    get('guest-name').textContent = booking.name;
    get('guest-email').textContent = booking.email;
    get('guest-slot').textContent = `${formatReplyDate(booking.date)}, ${booking.time} Uhr`;
    get('guest-count').textContent = booking.guests;
    get('guest-language').textContent = languageNames[booking.language];
    get('question-language').textContent = `(${languageNames[booking.language]})`;
    get('alternative-date').value = booking.date;
    get('alternative-time').value = booking.time;
    get('question').lang = booking.language;
    get('reply-workspace').hidden = false;
    if (preset === 'accept') {
      action = 'accept';
      document.querySelectorAll('[data-action]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.action === action)));
      updateDraft();
      get('draft-section').scrollIntoView();
    }
  } catch (error) {
    get('reply-error').textContent = error.message;
    get('reply-error').hidden = false;
  }
}
loadBooking();
// A mail app may reuse this tab for another request without a full page load.
window.addEventListener('hashchange', () => {
  if (location.hash !== '#reply-main') loadBooking();
});

document.querySelectorAll('[data-action]').forEach(button => button.addEventListener('click', () => {
  action = button.dataset.action;
  document.querySelectorAll('[data-action]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
  get('custom-slot').hidden = action !== 'custom';
  get('question-field').hidden = action !== 'question';
  updateDraft();
  if (action === 'question') get('question').focus();
  else if (action === 'custom') get('alternative-date').focus();
}));

['alternative-date', 'alternative-time', 'question'].forEach(id => get(id).addEventListener('input', updateDraft));
get('reply-body').addEventListener('input', updateCopyButton);
get('copy-reply').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(get('reply-body').value);
    get('mail-status').textContent = 'Antworttext kopiert. Du kannst ihn direkt als Antwort auf die Originalmail einfügen und dort absenden.';
  } catch {
    get('reply-body').focus();
    get('reply-body').select();
    get('mail-status').textContent = 'Bitte den markierten Antworttext selbst kopieren und in die Antwort auf die Originalmail einfügen.';
  }
  get('mail-status').hidden = false;
});
