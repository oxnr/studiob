export function berlinDateTime(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone:'Europe/Berlin', year:'numeric', month:'2-digit', day:'2-digit',
    hour:'2-digit', minute:'2-digit', hourCycle:'h23'
  }).formatToParts(now);
  const p = Object.fromEntries(parts.map(part => [part.type,part.value]));
  return { date:`${p.year}-${p.month}-${p.day}`, time:`${p.hour}:${p.minute}` };
}

export function closingTime(date) {
  if (date === '2026-12-24') return '18:00';
  if (date === '2026-12-31') return '22:00';
  return null;
}

export function showHolidayHours(today) {
  document.querySelectorAll('[data-holiday-hours]').forEach(notice => {
    notice.hidden = today < '2026-12-23' || today > '2027-01-01';
  });
  const christmasEve = today === '2026-12-24';
  const lunch = document.querySelector('[data-i18n="lunchStrip"], [data-i18n="christmasLunch"]');
  lunch.dataset.i18n = christmasEve ? 'christmasLunch' : 'lunchStrip';
  document.querySelectorAll('[data-lunch-hours]').forEach(hours => {
    hours.textContent = christmasEve ? '11–18' : '11–20';
  });
  const heading = document.querySelector('[data-i18n="daily"], [data-i18n="today"]');
  if (heading) heading.dataset.i18n = christmasEve ? 'today' : 'daily';
}
