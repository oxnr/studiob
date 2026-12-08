const day = document.querySelector('#day');
const link = document.querySelector('#day-link');
function displayDay() {
  if (!day.value || !day.validity.valid) {
    link.removeAttribute('href');
    return;
  }
  const query = 'subject:"Reservierungsanfrage" subject:"' + day.value + '"';
  link.href = 'https://mail.google.com/mail/u/?authuser=studio.b.bln%40gmail.com#search/' + encodeURIComponent(query);
  link.textContent = 'Anfragen vom ' + new Intl.DateTimeFormat('de-DE', {
    dateStyle: 'medium', timeZone: 'UTC'
  }).format(new Date(day.value + 'T12:00:00Z')) + ' öffnen ↗';
}
function selectDay(offset) {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
  const date = new Date(today + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + offset);
  day.value = date.toISOString().slice(0, 10);
  displayDay();
}
day.addEventListener('input', displayDay);
document.querySelectorAll('[data-offset]').forEach(button =>
  button.addEventListener('click', () => selectDay(Number(button.dataset.offset))));
selectDay(0);
