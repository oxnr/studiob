import { translations } from './translations.js?v=20261202-request';
import { submitReservation } from './formsubmit-service.js?v=20261202-request';

const form = document.querySelector('#reservation-form');
const status = document.querySelector('#form-status');
const submitButton = form.querySelector('[type="submit"]');
const config = window.STUDIO_B_CONFIG || {};
const preview = location.origin !== 'https://studiob.bar';
const formEnabled = preview || (config.reservationEnabled === true);
const languages = ['de', 'en', 'tr'];
const requestedLanguage = new URL(location.href).searchParams.get('lang');
let language = languages.includes(requestedLanguage) ? requestedLanguage : 'de';
const draftPanel = document.querySelector('#guest-draft');
const submitLabel = !preview && !config.reservationEndpoint ? 'prepareDraft' : 'submit';
submitButton.querySelector('[data-i18n]').dataset.i18n = submitLabel;
let submitting = false;
let completed = false;
let lastPayload = '';
let requestId = '';

function t(key) { return translations[language][key] || translations.de[key] || key; }

function setLanguage(lang) {
  language = lang;
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-i18n]').forEach(element => {
    element.textContent = t(element.dataset.i18n);
  });
  document.querySelectorAll('[data-i18n-alt]').forEach(element => {
    element.alt = t(element.dataset.i18nAlt);
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach(element => {
    element.placeholder = t(element.dataset.i18nPlaceholder);
  });
  document.querySelectorAll('[data-lang]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.lang === lang));
  });
  document.querySelectorAll('.native-menu-link, .menu-link').forEach(link => {
    const target = new URL(link.href);
    if (lang === 'de') target.searchParams.delete('lang');
    else target.searchParams.set('lang', lang);
    link.href = target;
  });
  for (const [name, key] of [['guests','guestsLabel'],['date','dateLabel'],['time','timeLabel']]) {
    form.elements[name].setAttribute('aria-label', t(key));
  }
  if (submitting) submitButton.querySelector('[data-i18n]').textContent = t('sending');
  else if (completed) submitButton.querySelector('[data-i18n]').textContent = t('sentShort');
  const url = new URL(location.href);
  if (lang === 'de') url.searchParams.delete('lang');
  else url.searchParams.set('lang', lang);
  history.replaceState(null, '', url);
}

document.querySelectorAll('[data-lang]').forEach(button => {
  button.addEventListener('click', () => setLanguage(button.dataset.lang));
});

const menuButton = document.querySelector('.menu-toggle');
const mobileNav = document.querySelector('#mobile-nav');
function closeMenu() {
  mobileNav.hidden = true;
  menuButton.setAttribute('aria-expanded', 'false');
}
menuButton.addEventListener('click', () => {
  mobileNav.hidden = !mobileNav.hidden;
  menuButton.setAttribute('aria-expanded', String(!mobileNav.hidden));
});
mobileNav.querySelectorAll('a').forEach(link => link.addEventListener('click', closeMenu));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !mobileNav.hidden) { closeMenu(); menuButton.focus(); }
});

function berlinDateTime() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone:'Europe/Berlin', year:'numeric', month:'2-digit', day:'2-digit',
    hour:'2-digit', minute:'2-digit', hourCycle:'h23'
  }).formatToParts(new Date());
  const p = Object.fromEntries(parts.map(part => [part.type,part.value]));
  return { date:`${p.year}-${p.month}-${p.day}`, time:`${p.hour}:${p.minute}` };
}
const today = berlinDateTime().date;
form.elements.date.min = today;
const maxDate = new Date(`${today}T12:00:00Z`);
maxDate.setUTCDate(maxDate.getUTCDate() + 180);
form.elements.date.max = maxDate.toISOString().slice(0, 10);
for (let minutes = 9 * 60; minutes <= 23 * 60 + 30; minutes += 30) {
  const time = `${Math.floor(minutes / 60)}`.padStart(2, '0') + ':' + `${minutes % 60}`.padStart(2, '0');
  form.elements.time.add(new Option(time,time));
}
function updateSlots() {
  const now = berlinDateTime();
  form.elements.date.min = now.date;
  for (const option of form.elements.time.options) {
    option.disabled = !!option.value && form.elements.date.value === now.date && option.value <= now.time;
  }
  if (form.elements.time.selectedOptions[0]?.disabled) form.elements.time.value = '';
}
form.elements.date.addEventListener('change', updateSlots);
form.elements.time.addEventListener('focus', updateSlots);

function showStatus(message, error = false) {
  status.hidden = false;
  status.textContent = message;
  status.classList.toggle('error', error);
  status.focus({preventScroll:true});
  status.scrollIntoView({block:'nearest',behavior:'smooth'});
}

function showDraft(draft) {
  document.querySelector('#guest-mail').href = draft.mailto;
  document.querySelector('#guest-gmail').href = draft.gmail;
  document.querySelector('#guest-copy').textContent = [draft.to, draft.subject, draft.body].join('\n\n');
  draftPanel.hidden = false;
}

document.querySelector('#preview-note').hidden = !preview;
document.querySelector('#reservation-unavailable').hidden = formEnabled;

form.addEventListener('input', () => {
  if (!submitting && !completed) {
    status.hidden = true;
    draftPanel.hidden = true;
  }
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!formEnabled || submitting || completed) return;
  updateSlots();
  if (!form.reportValidity()) return;
  const values = Object.fromEntries(new FormData(form));
  values.name = values.name.trim();
  values.email = values.email.trim();
  values.phone = values.phone.trim();
  values.note = values.note.trim();
  values.language = language;
  if (values.name.length < 2) return showStatus(t('invalidName'),true);
  if (!/^\+?[\d\s().-]{7,30}$/.test(values.phone) || !/^\d{7,15}$/.test(values.phone.replace(/\D/g,''))) return showStatus(t('invalidPhone'),true);

  const payload = JSON.stringify(values);
  if (lastPayload !== payload || !requestId) {
    requestId = crypto.randomUUID();
    lastPayload = payload;
  }
  values.requestId = requestId;
  delete values.privacy;
  submitting = true;
  const fields = form.querySelectorAll('input, select, textarea');
  fields.forEach(input => { input.disabled = true; });
  submitButton.disabled = true;
  submitButton.querySelector('[data-i18n]').textContent = t('sending');
  status.hidden = true;
  draftPanel.hidden = true;
  try {
    const result = await submitReservation(values);
    if (result.preview) {
      showStatus(t('previewSuccess'));
    } else if (result.draft) {
      showStatus(t('draftReady'));
      showDraft(result.draft);
    } else if (result.success === true) {
      completed = true;
      showStatus(result.message || t('sent'));
      // No analytics event is emitted without a separately approved measurement setup.
    } else {
      showStatus(t('networkError'),true);
    }
  } catch (error) {
    const message = error.deliveryUnknown ? t('retryWarning') : (error.message || t('networkError'));
    showStatus(message,true);
    if (error.draft) showDraft(error.draft);
  } finally {
    submitting = false;
    fields.forEach(input => { input.disabled = completed; });
    submitButton.disabled = completed;
    submitButton.querySelector('[data-i18n]').textContent = completed ? t('sentShort') : t(submitLabel);
  }
});

if ('IntersectionObserver' in window) {
  const book = document.querySelector('.mobile-book');
  new IntersectionObserver(entries => {
    book.classList.toggle('is-hidden',entries[0].isIntersecting);
  }, {threshold:0.08}).observe(document.querySelector('#reservieren'));
}
document.querySelector('#year').textContent = new Date().getFullYear();
setLanguage(language);
submitButton.disabled = !formEnabled;
if (!formEnabled) form.querySelectorAll('input, select, textarea').forEach(input => { input.disabled = true; });
