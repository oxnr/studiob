import { createReplyLink } from './reservation-reply.js?v=20261021-reply-1';

const PUBLIC_ENDPOINT = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,160}\/exec$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@<>(),;:"\\\u0000-\u001f\u007f]{1,64}@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$/i;
const messages = {
  de: {
    invalid_input: 'Bitte prüfe deine Reservierungsangaben.',
    past_slot: 'Bitte wähle einen Termin in der Zukunft.',
    date_too_far: 'Reservierungsanfragen sind bis zu 180 Tage im Voraus möglich.',
    unavailable: 'Die Anfrage kann gerade nicht gesendet werden. Bitte rufe Studio B an.',
    unknown: 'Der Versand konnte nicht bestätigt werden. Bitte rufe Studio B an, bevor du erneut anfragst.',
    accepted: 'Studio B hat deine Anfrage erhalten. Dein Tisch ist erst nach persönlicher Bestätigung durch Studio B reserviert.',
  },
  en: {
    invalid_input: 'Please check your reservation details.',
    past_slot: 'Please choose a future date and time.',
    date_too_far: 'Reservations can be requested up to 180 days ahead.',
    unavailable: 'Your request cannot be sent right now. Please call Studio B.',
    unknown: 'We could not confirm that your request was sent. Please call Studio B before submitting again.',
    accepted: 'Studio B received your request. Your table is reserved only after Studio B personally confirms it.',
  },
  tr: {
    invalid_input: 'Lütfen rezervasyon bilgilerinizi kontrol edin.',
    past_slot: 'Lütfen gelecekteki bir tarih ve saat seçin.',
    date_too_far: 'En fazla 180 gün sonrası için rezervasyon talebi gönderilebilir.',
    unavailable: 'Talebiniz şu anda gönderilemiyor. Lütfen Studio B’yi arayın.',
    unknown: 'Talebinizin gönderildiği doğrulanamadı. Tekrar göndermeden önce lütfen Studio B’yi arayın.',
    accepted: 'Talebiniz Studio B’ye ulaştı. Rezervasyonunuz ancak Studio B’nin kişisel onayından sonra kesinleşir.',
  },
};

function requestError(code, language, deliveryUnknown = false) {
  const copy = messages[language] || messages.de;
  return Object.assign(new Error(copy[deliveryUnknown ? 'unknown' : code] || copy.unavailable), {
    code, deliveryUnknown,
  });
}

function validate(values, language, now) {
  const invalid = () => { throw requestError('invalid_input', language); };
  const text = (key, max, min = 0, multiline = false) => {
    const value = values[key] ?? '';
    if (typeof value !== 'string' || value.length > max) invalid();
    if ((multiline ? /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/ : /[\u0000-\u001f\u007f]/).test(value)) invalid();
    const trimmed = value.trim();
    if (trimmed.length < min) invalid();
    return trimmed;
  };
  const name = text('name', 100, 2);
  const email = text('email', 254, 3);
  if (!EMAIL.test(email)) invalid();
  const phone = text('phone', 40, 7);
  if (!/^[+\d(). -]+$/.test(phone) || !/^\d{7,15}$/.test(phone.replace(/\D/g, ''))) invalid();
  const note = text('note', 1000, 0, true);
  const website = text('website', 200);
  if (website) invalid();
  const requestId = text('requestId', 36, 36);
  if (!UUID.test(requestId)) invalid();
  if (!['number', 'string'].includes(typeof values.guests) ||
      !/^\d{1,2}$/.test(String(values.guests))) invalid();
  const guests = Number(values.guests);
  if (guests < 1 || guests > 20) invalid();
  const date = text('date', 10, 10);
  const time = text('time', 5, 5);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:(00|30)$/.test(time) ||
      time < '09:00' || time > '23:30') invalid();
  const calendarDate = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(calendarDate.getTime()) || calendarDate.toISOString().slice(0, 10) !== date) invalid();
  const berlin = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map(({ type, value }) => [type, value]));
  const today = `${berlin.year}-${berlin.month}-${berlin.day}`;
  if (date < today || (date === today && time <= `${berlin.hour}:${berlin.minute}`)) {
    throw requestError('past_slot', language);
  }
  if ((calendarDate.getTime() - Date.parse(`${today}T00:00:00Z`)) / 86400000 > 180) {
    throw requestError('date_too_far', language);
  }
  return { name, email, phone, note, website, requestId, guests, date, time };
}

// A second route uses the guest's own email account, only on an explicit click.
function emailDraft(booking, language) {
  const { date, time, guests, name, email, phone, note, requestId } = booking;
  const to = 'studio.b.bln@gmail.com';
  const subject = `Studio B · Reservierungsanfrage · ${date} ${time} · ${requestId}`;
  const replyLink = email.includes('%') ? '' : createReplyLink({ ...booking, language });
  const body = [
    `Name: ${name}`, `E-Mail: ${email}`, `Telefon: ${phone}`,
    `Termin: ${date} ${time} (Europe/Berlin)`, `Personen: ${guests}`, `Sprache: ${language}`,
    `Anfrage-ID: ${requestId}`, note && `Nachricht: ${note}`,
    replyLink && `Studio-B-Team · Anfrage beantworten:\r\n${replyLink}`
  ].filter(Boolean).join('\r\n');
  const gmail = new URL('https://mail.google.com/mail/');
  gmail.search = new URLSearchParams({ view: 'cm', fs: '1', to, su: subject, body });
  return { to, subject, body, mailto: `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`, gmail: gmail.href };
}

export async function submitReservation(values, { now = new Date() } = {}) {
  if (globalThis.location?.origin !== 'https://studiob.bar') return { preview: true };
  const language = ['de', 'en', 'tr'].includes(values?.language) ? values.language : 'de';
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw requestError('invalid_input', language);
  const booking = validate(values, language, now);
  const endpoint = globalThis.window?.STUDIO_B_CONFIG?.reservationEndpoint;
  if (typeof endpoint !== 'string' || endpoint !== endpoint.trim() || !PUBLIC_ENDPOINT.test(endpoint)) {
    return { draft: emailDraft(booking, language) };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  try {
    // Simple CORS POST. Apps Script redirects the JSON receipt to googleusercontent.com.
    const response = await fetch(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({ ...booking, language }), mode: 'cors', credentials: 'omit',
      redirect: 'follow', signal: controller.signal,
    });
    const receipt = await response.json();
    if (!response.ok || receipt?.success !== true || receipt.requestId !== booking.requestId) {
      throw requestError('provider_error', language, response.status >= 500 || receipt?.code === 'delivery_unknown' || receipt?.success !== false);
    }
    return { success: true, requestId: booking.requestId, message: messages[language].accepted };
  } catch (error) {
    const failure = error.code === 'provider_error' ? error : requestError('network_error', language, true);
    failure.draft = emailDraft(booking, language);
    throw failure;
  } finally {
    clearTimeout(timeout);
  }
}
