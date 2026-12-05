'use strict';

const names = {overview: 'Обзор', calendar: 'Календарь', notes: 'Заметки', sections: 'Разделы'};
const icons = {
  overview: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4m8-4v4m-7 8h2"/>',
  notes: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 9h6m-6 4h6m-6 4h4"/>',
  sections: '<path d="M4 5h16M4 12h16M4 19h16M8 3v4m8 3v4m-6 3v4"/>'
};
const screen = document.querySelector('#screen');
const nav = document.querySelector('nav');
const dialog = document.querySelector('#editor');
const form = document.querySelector('#edit-form');
const fields = form.elements;
const error = document.querySelector('#form-error');
const status = document.querySelector('#status');
const storageKey = 'paneli:03-rabota:v1';
let data = {events: [], notes: []};
let storageReady = true;
let editing, kind, statusTimer;

try {
  const saved = localStorage.getItem(storageKey);
  if (saved) {
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed.events) || !Array.isArray(parsed.notes)) throw new Error('Invalid data');
    data = parsed;
  }
} catch {
  storageReady = false;
}

const pad = n => String(n).padStart(2, '0');
const dateKey = d => [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-');
const localDate = key => new Date(key + 'T12:00:00');
const today = () => dateKey(new Date());
const capital = s => s[0].toUpperCase() + s.slice(1);
const fullDate = key => capital(localDate(key).toLocaleDateString('ru', {weekday:'long', day:'numeric', month:'long'}));
const briefDate = key => localDate(key).toLocaleDateString('ru', {day:'numeric', month:'short'});
const noteDate = n => dateKey(new Date(n.updated)) === today() ? 'Сегодня' : briefDate(dateKey(new Date(n.updated)));
const html = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
}[char]));
let selected = today();
let month = localDate(selected);
month.setDate(1);

function notify(message, persistent = false) {
  clearTimeout(statusTimer);
  status.textContent = message;
  status.hidden = false;
  if (!persistent) statusTimer = setTimeout(() => { status.hidden = true; }, 3600);
}

function section() {
  const key = location.hash.slice(1);
  return Object.hasOwn(names, key) || window.panelSections.isRoute(key) ? key : 'overview';
}

function events() {
  return [...data.events].sort((a, b) => a.date.localeCompare(b.date) ||
    Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start));
}
function notes() {
  return [...data.notes].sort((a, b) => b.updated - a.updated);
}

function subhead(title, target, label) {
  return `<div class="top"><h2>${title}</h2>${target ? `<button class="link" data-nav="${target}">${label} ›</button>` : ''}</div>`;
}

function eventRow(event) {
  return `<button class="row" data-edit="events" data-id="${html(event.id)}">
    <strong>${event.allDay ? 'Весь день' : html(event.start)}</strong>
    <span>${html(event.title)}${event.end ? `<small class="muted">До ${html(event.end)}</small>` : ''}</span>
  </button>`;
}

function noteCard(note) {
  return `<button class="note" data-edit="notes" data-id="${html(note.id)}">
    <span class="top"><strong>${html(note.title)}</strong><small>${noteDate(note)}</small></span>
    ${note.body ? `<span class="preview muted">${html(note.body)}</span>` : ''}
  </button>`;
}

function overview() {
  const key = today();
  const clock = new Date();
  const now = pad(clock.getHours()) + ':' + pad(clock.getMinutes());
  const all = events();
  const next = all.find(e => e.date > key || (e.date === key && (e.allDay || (e.end || e.start) >= now)));
  const remaining = all.filter(e => e.date === key && e.id !== next?.id && !e.allDay && e.start >= now);
  const recent = notes().slice(0, 2);
  return `<h1>Обзор</h1><p class="sub">${fullDate(key)}</p>
    ${next ? `<button class="hero" data-edit="events" data-id="${html(next.id)}">
      <span class="hero-label">Ближайшее событие</span><strong>${html(next.title)}</strong>
      <span class="muted">${next.date === key ? 'Сегодня' : briefDate(next.date)} · ${next.allDay ? 'Весь день' : html(next.start + (next.end ? '–' + next.end : ''))}</span>
    </button>` : `<section class="section">${subhead('Ближайшие события', 'calendar', 'Календарь')}
      <p class="empty">Предстоящих событий пока нет.</p><button class="primary" data-new="events">＋ Событие</button></section>`}
    ${next ? `<section class="section">${subhead('Позже сегодня','calendar','Календарь')}
      ${remaining.length ? remaining.map(eventRow).join('') : '<p class="empty">На сегодня больше ничего не запланировано.</p>'}
    </section>` : ''}
    ${window.panelSections.renderOverview(key)}
    ${window.panelPersonnel.todayCard(key)}
    <section class="section">${subhead('Последние заметки','notes','Все')}
      ${recent.length ? `<div class="cards">${recent.map(noteCard).join('')}</div>` :
        '<p class="empty">Заметок пока нет.</p><button class="primary" data-new="notes">＋ Заметка</button>'}
    </section>
    <div class="google-settings"><button type="button" class="link" data-google-open>Настройки Google</button></div>`;
}

const weekdays = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];

function monthDays(date) {
  const offset = (date.getDay() + 6) % 7;
  const count = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  return Array.from({length: Math.ceil((offset + count) / 7) * 7}, (_, index) =>
    new Date(date.getFullYear(), date.getMonth(), index - offset + 1, 12));
}

function calendarView() {
  const all = events();
  const marked = new Set(all.map(e => e.date));
  const monthLabel = capital(month.toLocaleDateString('ru', {month:'long'})) + ' ' + month.getFullYear();
  const cells = monthDays(month).map(day => {
    const key = dateKey(day);
    return `<button class="day${day.getMonth() !== month.getMonth() ? ' out' : ''}${marked.has(key) ? ' has-events' : ''}"
      data-day="${key}" aria-label="${fullDate(key)}${marked.has(key) ? ', есть события' : ''}"
      aria-pressed="${key === selected}" ${key === today() ? 'aria-current="date"' : ''}>${day.getDate()}</button>`;
  }).join('');
  const daily = all.filter(e => e.date === selected);
  return `<h1>Календарь</h1>
    <div class="top month-top"><h2>${monthLabel}</h2><div class="arrows">
      <button data-month="-1" aria-label="Предыдущий месяц">‹</button><button data-month="1" aria-label="Следующий месяц">›</button>
    </div></div><div class="month" aria-label="${monthLabel}">
      ${weekdays.map(d => `<span class="weekday">${d}</span>`).join('')}${cells}
    </div>
    <section class="section"><div class="top"><h2>${fullDate(selected)}</h2>
      ${selected === today() ? '<span class="muted">Сегодня</span>' : '<button class="link" data-today>Сегодня</button>'}
    </div>${daily.length ? daily.map(eventRow).join('') : '<p class="empty">На этот день событий нет.</p>'}</section>`;
}

function notesView() {
  const list = notes();
  return `<h1>Заметки</h1>
    ${list.length ? `<div class="cards section">${list.map(noteCard).join('')}</div>` : '<p class="empty">Заметок пока нет.</p>'}`;
}

function render() {
  const active = section();
  const extended = window.panelSections.isRoute(active);
  const view = extended ? window.panelSections.render(active) : {overview, calendar:calendarView, notes:notesView}[active]();
  screen.classList.toggle('has-sections-view', extended);
  screen.classList.toggle('has-finance-view', active === 'section-finance');
  const action = {
    calendar:{kind:'events',label:'Создать событие'},
    notes:{kind:'notes',label:'Создать заметку'}
  }[active];
  screen.classList.toggle('has-create-action', Boolean(action));
  screen.innerHTML = action ? view + `<button type="button" class="create-action" data-new="${action.kind}" aria-label="${action.label}">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
  </button>` : view;
  nav.innerHTML = Object.entries(names).map(([key, title]) =>
    `<button data-nav="${key}" ${key === (extended ? 'sections' : active) ? 'aria-current="page"' : ''}><span><svg viewBox="0 0 24 24" aria-hidden="true">${icons[key]}</svg></span>${title}</button>`
  ).join('');
}

function go(key) {
  if (key !== section()) location.hash = key;
}

function selectDate(key) {
  selected = key;
  month = localDate(key);
  month.setDate(1);
  render();
}

function setTimeInputs() {
  const enabled = kind === 'events' && !fields.allDay.checked;
  document.querySelector('.times').hidden = !enabled;
  fields.start.disabled = fields.end.disabled = !enabled;
  fields.start.required = fields.end.required = enabled;
}

function openEditor(collection, item) {
  kind = collection;
  editing = item;
  const event = kind === 'events';
  form.reset();
  error.hidden = true;
  document.querySelector('#editor-heading').textContent = event ? (item ? 'Событие' : 'Новое событие') : (item ? 'Заметка' : 'Новая заметка');
  document.querySelector('#event-fields').hidden = !event;
  document.querySelector('#text-label').textContent = event ? 'Описание' : 'Текст';
  document.querySelector('#remove').hidden = !item;
  fields.title.value = item?.title ?? '';
  fields.body.value = item?.body ?? '';
  fields.date.required = event;
  fields.date.value = item?.date ?? (section() === 'calendar' ? selected : today());
  fields.allDay.checked = item?.allDay ?? false;
  fields.start.value = item?.start || '09:00';
  fields.end.value = item?.end || '10:00';
  setTimeInputs();
  dialog.showModal();
}

function fail(message) {
  error.textContent = message;
  error.hidden = false;
}

function commit(items) {
  const updated = {...data, [kind]:items};
  try {
    if (!storageReady) throw new Error('Storage unavailable');
    localStorage.setItem(storageKey, JSON.stringify(updated));
    data = updated;
    window.dispatchEvent(new CustomEvent('panel-data-changed'));
    return true;
  } catch {
    fail('Сохранить не удалось. Проверьте доступность хранилища Chrome.');
    return false;
  }
}

document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const info = button.dataset;
  if (info.nav) go(info.nav);
  if (info.new) openEditor(info.new);
  if (info.edit) {
    const item = data[info.edit].find(entry => entry.id === info.id);
    if (item) openEditor(info.edit, item);
  }
  if (info.day) selectDate(info.day);
  if (info.month) {
    month.setMonth(month.getMonth() + Number(info.month));
    selectDate(dateKey(month));
  }
  if ('today' in info) selectDate(today());
});

fields.allDay.addEventListener('change', setTimeInputs);
document.querySelector('#cancel').addEventListener('click', () => dialog.close());
document.querySelector('#remove').addEventListener('click', () => {
  if (!editing || !confirm(kind === 'events' ? 'Удалить событие?' : 'Удалить заметку?')) return;
  if (!commit(data[kind].filter(item => item.id !== editing.id))) return;
  dialog.close();
  render();
  notify('Удалено');
});
form.addEventListener('submit', event => {
  event.preventDefault();
  const title = fields.title.value.trim();
  if (!title) return fail('Введите название.');
  const item = {id: editing?.id ?? crypto.randomUUID(), title, body: fields.body.value.trim(), updated: Date.now()};
  if (kind === 'events') {
    item.date = fields.date.value;
    item.allDay = fields.allDay.checked;
    item.start = item.allDay ? '' : fields.start.value;
    item.end = item.allDay ? '' : fields.end.value;
    if (!item.allDay && item.end <= item.start) return fail('Время конца должно быть позже начала.');
  }
  const items = editing ? data[kind].map(entry => entry.id === item.id ? item : entry) : [...data[kind], item];
  if (!commit(items)) return;
  dialog.close();
  if (kind === 'events' && section() === 'calendar') selectDate(item.date);
  else render();
  notify('Сохранено');
});

window.panelSections.init({today, dateKey, fullDate, monthDays, weekdays, render, notify});
window.addEventListener('panel-sync-status', event => notify(event.detail));
window.addEventListener('panel-google-error', () => notify('Синхронизация с Google приостановлена.'));
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
render();
if (!storageReady) notify('Данные недоступны. Проверьте хранилище Chrome.', true);
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(console.error);
}
