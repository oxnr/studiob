import { translations } from './translations.js?v=20261223-silvester';
import { hasReservationEndpoint, submitReservation } from './formsubmit-service.js?v=20261223-gmail';
import { berlinDateTime, closingTime, showHolidayHours } from './opening-hours.js?v=20261223-hours';

const form = document.querySelector('#reservation-form');
const status = document.querySelector('#form-status');
const receipt = document.querySelector('#reservation-receipt');
const submitButton = form.querySelector('[type="submit"]');
const config = window.STUDIO_B_CONFIG || {};
const preview = location.origin !== 'https://studiob.bar';
const formEnabled = preview || (config.reservationEnabled === true && hasReservationEndpoint(config.reservationEndpoint));
const languages = ['de', 'en', 'tr'];
const requestedLanguage = new URL(location.href).searchParams.get('lang');
let language = languages.includes(requestedLanguage) ? requestedLanguage : 'de';
let submitting = false;
let sentBooking = null;
let lastPayload = '';
let requestId = '';

function t(key) { return translations[language][key] || translations.de[key] || key; }

function renderReceiptDetails() {
  const { date, time, guests } = sentBooking;
  document.querySelector('#receipt-date').textContent = new Intl.DateTimeFormat(language, {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(date + 'T00:00:00Z'));
  document.querySelector('#receipt-time').textContent = time;
  document.querySelector('#receipt-guests').textContent = guests;
}

function setLanguage(lang) {
  language = lang;
  document.documentElement.lang = lang;
  showHolidayHours(berlinDateTime().date);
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
  updateSlots();
  if (submitting) submitButton.querySelector('[data-i18n]').textContent = t('sending');
  if (sentBooking) renderReceiptDetails();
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
  const date = form.elements.date.value;
  const close = closingTime(date);
  for (const option of form.elements.time.options) {
    option.hidden = Boolean(close && option.value >= close);
    option.disabled = option.hidden || (!!option.value && date === now.date && option.value <= now.time);
  }
  if (form.elements.time.selectedOptions[0]?.disabled) form.elements.time.value = '';
  const hint = form.querySelector('.form-hint');
  if (date === '2026-12-31') {
    hint.textContent = t('newYearsEve') + ' ' + t('timeHint');
  } else {
    hint.textContent = close ? t('holidayClosing').replace('{time}', close) : t('timeHint');
  }
}
form.elements.date.addEventListener('change', updateSlots);
form.elements.time.addEventListener('focus', updateSlots);
window.addEventListener('pageshow', event => {
  if (event.persisted) setLanguage(language);
  else updateSlots();
});

function showStatus(message, error = false) {
  status.hidden = false;
  status.textContent = message;
  status.classList.toggle('error', error);
  status.focus({preventScroll:true});
  status.scrollIntoView({block:'nearest',behavior:'smooth'});
}

document.querySelector('#preview-note').hidden = !preview;
document.querySelector('#reservation-unavailable').hidden = formEnabled;
form.hidden = !formEnabled;

form.addEventListener('input', () => {
  if (!submitting && !sentBooking) {
    status.hidden = true;
  }
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!formEnabled || submitting || sentBooking) return;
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
  submitButton.setAttribute('aria-busy', 'true');
  submitButton.querySelector('[data-i18n]').textContent = t('sending');
  status.hidden = true;
  try {
    const result = await submitReservation(values);
    if (result.preview) {
      showStatus(t('previewSuccess'));
    } else if (result.success === true) {
      sentBooking = { date: values.date, time: values.time, guests: values.guests };
      renderReceiptDetails();
      form.hidden = true;
      receipt.hidden = false;
      receipt.focus({preventScroll:true});
      receipt.scrollIntoView({block:'nearest',behavior:'instant'});
      // No analytics event is emitted without a separately approved measurement setup.
    } else {
      showStatus(t('networkError'),true);
    }
  } catch (error) {
    showStatus(error.message || t('networkError'),true);
  } finally {
    submitting = false;
    submitButton.removeAttribute('aria-busy');
    fields.forEach(input => { input.disabled = Boolean(sentBooking); });
    submitButton.disabled = Boolean(sentBooking);
    submitButton.querySelector('[data-i18n]').textContent = t('submit');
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
