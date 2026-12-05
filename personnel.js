'use strict';

window.panelPersonnel = (() => {
  const route = 'section-personnel';
  const roles = {trainee:'Стажёр', barista:'Бариста', mentor:'Наставник'};
  const empty = () => ({format:1, people:[], points:[], shifts:[]});
  let ui, day, editedShift, week = false, filter = '', search = '', showArchived = false;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  }[char]));
  const byId = (list, id) => list.find(item => item.id === id);
  const alphabetic = (a, b) => a.name.localeCompare(b.name, 'ru');
  const get = () => ui.read().personnel ?? empty();
  const save = update => ui.store(state => update(state.personnel ??= empty()));
  const profileRoute = id => route + '/team/' + id;
  const teamRoute = route + '/team';
  const pointsRoute = route + '/points';
  const isRoute = hash => hash === route || hash.startsWith(route + '/');
  const nav = (to, label, style = 'link', active = false) =>
    `<button type="button" class="${style}" data-nav="${to}" ${active ? 'aria-current="page"' : ''}>${esc(label)}</button>`;
  const button = (action, label, value = '', style = 'link', aria = '') =>
    `<button type="button" class="${style}" data-personnel-action="${action}" data-value="${esc(value)}"
      ${aria ? `aria-label="${esc(aria)}"` : ''}>${esc(label)}</button>`;

  function offset(date, days) {
    const value = new Date(date + 'T12:00');
    value.setDate(value.getDate() + days);
    return ui.dateKey(value);
  }

  function weekStart(date) {
    return offset(date, -((new Date(date + 'T12:00').getDay() + 6) % 7));
  }

  function dayShifts(state, date) {
    const yesterday = offset(date, -1);
    return state.shifts.filter(shift => shift.date === date ||
      (shift.date === yesterday && shift.end < shift.start && shift.end !== '00:00'))
      .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
  }

  function timeLabel(shift, date) {
    if (shift.date !== date) return '00:00–' + shift.end;
    return shift.start + '–' + shift.end + (shift.end < shift.start ? ' (+1)' : '');
  }

  function caption(state, shifts) {
    const pointCount = new Set(shifts.map(shift => shift.point)).size;
    return `<span><strong>${new Set(shifts.map(shift => shift.person)).size}</strong> чел. в графике</span>
      <span>Точек со сменами: ${pointCount} из ${state.points.filter(point => !point.archived || shifts.some(shift => shift.point === point.id)).length}</span>`;
  }

  function todayCard(today) {
    try {
      const state = get();
      const shifts = dayShifts(state, today);
      return `<section class="section"><h2>Персонал сегодня</h2>
        <button type="button" class="finance-overview note personnel-overview" data-personnel-action="today">
          <span class="top"><strong>${shifts.length ? 'Состав смен' : 'Смены не внесены'}</strong>
            <span class="finance-overview-link">Открыть ›</span></span>
          ${state.points.map(point => {
            const names = [...new Set(shifts.filter(shift => shift.point === point.id).map(shift => shift.person))]
              .map(id => esc(byId(state.people, id)?.name));
            return names.length ? `<span class="finance-overview-row"><span>${esc(point.name)}</span><strong>${names.join(', ')}</strong></span>` : '';
          }).join('')}
        </button></section>`;
    } catch {
      return '';
    }
  }

  function shiftRow(state, shift, date) {
    const person = byId(state.people, shift.person);
    return `<div class="personnel-shift">
      <button type="button" data-nav="${profileRoute(shift.person)}" class="personnel-person-link">
        <span><strong>${esc(person.name)}</strong><small>${roles[person.role]}</small></span><b>${timeLabel(shift, date)}</b>
      </button>
      ${button('shift', '›', shift.id, 'personnel-shift-edit', 'Редактировать смену: ' + person.name)}
    </div>`;
  }

  function pointDay(state, date) {
    const shifts = dayShifts(state, date);
    const points = state.points.filter(point => !point.archived || shifts.some(shift => shift.point === point.id));
    return `<div class="personnel-caption">${caption(state, shifts)}</div>
      ${points.map(point => {
        const rows = shifts.filter(shift => shift.point === point.id);
        return `<section class="section-card personnel-point"><h2>${esc(point.name)}</h2>
          ${rows.length ? rows.map(shift => shiftRow(state, shift, date)).join('') : '<p class="muted">Смены не внесены</p>'}</section>`;
      }).join('')}`;
  }

  function scheduleView(state) {
    day ??= ui.today();
    const start = weekStart(day);
    const end = offset(start, 6);
    const short = date => new Date(date + 'T12:00').toLocaleDateString('ru', {day:'numeric', month:'short'});
    const title = week ? `${short(start)} — ${short(end)}` : day === ui.today() ? 'Сегодня, ' + short(day) : ui.fullDate(day);
    const interval = week ? 'неделя' : 'день';
    const weekRows = week ? Array.from({length:7}, (_, index) => {
      const date = offset(start, index);
      const shifts = dayShifts(state, date);
      const names = [...new Set(shifts.map(shift => shift.person))].map(id => esc(byId(state.people, id)?.name));
      return `<button type="button" class="note personnel-week-day" data-personnel-action="day" data-value="${date}">
        <strong>${esc(ui.fullDate(date))}${date === ui.today() ? ' · сегодня' : ''}</strong>
        <span class="muted">${names.length ? names.join(', ') : 'Смены не внесены'}</span></button>`;
    }) : [];
    const ready = state.people.some(person => !person.archived) && state.points.some(point => !point.archived);
    return `<div class="finance-month personnel-date">
      ${button('step', '‹', '-1', 'month-arrow', 'Назад на ' + interval)}
      <strong>${esc(title)}</strong>
      ${button('step', '›', '1', 'month-arrow', 'Вперёд на ' + interval)}</div>
      ${week ? `<div class="cards">${weekRows.join('')}</div>` : pointDay(state, day)}
      <div class="personnel-actions">
        ${day !== ui.today() ? button('today', 'Сегодня') : ''}
        ${button('toggle-week', week ? 'День' : 'Неделя', '', 'section-secondary')}
        ${ready ? button('shift', 'Добавить смену', '', 'primary') : ''}</div>
      ${ready ? '' : '<p class="empty">Чтобы добавить смену, создай точку и карточку сотрудника.</p>'}
      <div class="personnel-actions">${nav(pointsRoute, 'Управлять точками')}
      ${state.people.some(person => !person.archived) ? '' : nav(teamRoute, 'Открыть команду')}</div>`;
  }

  function peopleList(state) {
    const query = search.trim().toLocaleLowerCase('ru');
    const people = state.people.filter(person => Boolean(person.archived) === showArchived &&
      (!filter || filter === person.role) && person.name.toLocaleLowerCase('ru').includes(query));
    return people.sort(alphabetic).map(person => {
      const point = byId(state.points, person.point);
      const initials = person.name.split(/\s+/).slice(0, 2).map(word => [...word][0]).join('').toLocaleUpperCase('ru');
      return `<button type="button" class="note personnel-profile-row" data-nav="${profileRoute(person.id)}">
        <span class="personnel-avatar" aria-hidden="true">${esc(initials)}</span><span><strong>${esc(person.name)}</strong>
        <small>${roles[person.role]}${point ? ' · ' + esc(point.name) : ''}</small></span><span aria-hidden="true">›</span></button>`;
    }).join('') || '<p class="empty">Карточек для этого фильтра пока нет.</p>';
  }

  function teamView(state) {
    const roleButtons = [['', 'Все'], ['trainee', 'Стажёры'], ['barista', 'Бариста'], ['mentor', 'Наставники']];
    return `<input type="search" class="personnel-search" aria-label="Поиск по имени" placeholder="Поиск по имени" value="${esc(search)}">
      <div class="personnel-filters">${roleButtons.map(([value, name]) =>
        `<button type="button" data-personnel-action="filter" data-value="${value}" aria-pressed="${filter === value}">${name}</button>`).join('')}</div>
      <div class="cards" data-personnel-list>${peopleList(state)}</div>
      <div class="personnel-actions">
        ${state.people.some(person => person.archived) || showArchived ? button('archive-view', showArchived ? 'Активные' : 'Архив') : ''}
        ${button('person', 'Добавить сотрудника', '', 'primary')}</div>`;
  }

  function profileView(state, person) {
    const point = byId(state.points, person.point);
    const mentor = byId(state.people, person.mentor);
    const now = new Date();
    const time = [now.getHours(), now.getMinutes()].map(number => String(number).padStart(2, '0')).join(':');
    const upcoming = state.shifts.filter(shift => shift.person === person.id &&
      shiftEnd(shift) > ui.dateKey(now) + 'T' + time)
      .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
    return `${nav(teamRoute, '‹ Команда')}<h1>${esc(person.name)}</h1>
      <div class="top"><span class="finance-tag">${roles[person.role]}${person.archived ? ' · В архиве' : ''}</span>
        ${button('person', 'Редактировать', person.id)}</div>
      <dl class="section-card personnel-details">
        <div><dt>Основная точка</dt><dd>${esc(point?.name || 'Не указана')}</dd></div>
        <div><dt>Наставник</dt><dd>${esc(mentor?.name || 'Не указан')}</dd></div>
      </dl>
      ${person.notes ? `<section class="section-card"><h2>Заметка</h2><p class="section-text">${esc(person.notes)}</p></section>` : ''}
      <section class="section-card"><h2>Текущие и предстоящие смены</h2>
        ${upcoming.length ? upcoming.map(shift => `<div class="top personnel-upcoming">
          <span><strong>${esc(ui.fullDate(shift.date))}</strong><small>${esc(byId(state.points, shift.point).name)} · ${timeLabel(shift, shift.date)}</small></span>
          ${button('shift', '›', shift.id, 'personnel-shift-edit', 'Редактировать смену ' + ui.fullDate(shift.date))}</div>`).join('') : '<p class="muted">Смены не внесены</p>'}</section>`;
  }

  function pointsView(state) {
    return `${nav(route, '‹ График')}<h1>Точки</h1>
      <div class="cards">${[...state.points].sort(alphabetic).map(point => button('point',
        point.name + (point.archived ? ' · В архиве' : ''), point.id, 'note')).join('')}</div>
      <div class="personnel-actions">${button('point', 'Добавить точку', '', 'primary')}</div>`;
  }

  function render(hash) {
    const state = get();
    if (hash === pointsRoute) return pointsView(state);
    if (hash.startsWith(teamRoute + '/')) {
      const person = byId(state.people, hash.slice(teamRoute.length + 1));
      if (person) return profileView(state, person);
    }
    const team = hash === teamRoute;
    return `${nav('sections', '‹ Разделы')}<h1>Персонал</h1>
      <div class="personnel-tabs" aria-label="Экраны персонала">
        ${nav(route, 'График', 'personnel-tab', !team)}${nav(teamRoute, 'Команда', 'personnel-tab', team)}</div>
      ${team ? teamView(state) : scheduleView(state)}`;
  }

  const options = (items, selected) => items.map(([value, name]) =>
    `<option value="${esc(value)}" ${selected === value ? 'selected' : ''}>${esc(name)}</option>`).join('');
  const select = (label, name, items, selected, required = false) =>
    `<label><span id="personnel-field-${name}">${label}</span><select name="${name}" aria-labelledby="personnel-field-${name}" ${required ? 'required' : ''}>${options(items, selected)}</select></label>`;
  const input = (label, name, value, type = 'text') =>
    `<label>${label}<input type="${type}" name="${name}" value="${esc(value)}" required ${type === 'text' ? 'maxlength="80"' : ''}></label>`;
  const choices = (items, selected) => items.filter(item => !item.archived || item.id === selected)
    .sort(alphabetic).map(item => [item.id, item.name]);
  const checkArchive = item => item ? `<label class="check"><input name="archived" type="checkbox" ${item.archived ? 'checked' : ''}> В архиве</label>` : '';
  const nameFrom = values => {
    const name = values.get('name').trim();
    if (!name) throw Error('Заполни название или имя.');
    return name;
  };

  function updateRecord(list, previous, fields) {
    if (!previous) return list.push({id:crypto.randomUUID(), ...fields});
    const current = byId(list, previous.id);
    if (JSON.stringify(current) !== JSON.stringify(previous)) throw Error('Запись уже изменилась. Открой её заново.');
    Object.assign(current, fields);
  }

  function editPoint(id) {
    const existing = byId(get().points, id);
    ui.edit(existing ? 'Редактировать точку' : 'Добавить точку', '',
      input('Название', 'name', existing?.name) + checkArchive(existing),
      values => save(state => {
        const name = nameFrom(values);
        if (state.points.some(point => point.id !== id && point.name.toLocaleLowerCase('ru') === name.toLocaleLowerCase('ru'))) {
          throw Error('Точка с таким названием уже есть.');
        }
        updateRecord(state.points, existing, {name, archived:values.has('archived')});
      }));
  }

  function editPerson(id) {
    const {people, points} = get();
    const existing = byId(people, id);
    const mentors = choices(people.filter(person => person.id !== id &&
      (person.role === 'mentor' || person.id === existing?.mentor)), existing?.mentor);
    ui.edit(existing ? 'Редактировать карточку' : 'Добавить сотрудника', '',
      input('Имя и фамилия', 'name', existing?.name) +
      select('Статус', 'role', Object.entries(roles), existing?.role || 'trainee', true) +
      select('Основная точка', 'point', [['', 'Не указана'], ...choices(points, existing?.point)], existing?.point) +
      select('Наставник', 'mentor', [['', 'Не указан'], ...mentors], existing?.mentor) +
      `<label>Заметка<textarea name="notes" rows="3" maxlength="800">${esc(existing?.notes)}</textarea></label>` + checkArchive(existing),
      values => save(state => {
        const role = values.get('role');
        const point = values.get('point');
        const mentor = values.get('mentor');
        const assignedPoint = byId(state.points, point);
        const assignedMentor = byId(state.people, mentor);
        if (!Object.hasOwn(roles, role) ||
            (point && point !== existing?.point && (!assignedPoint || assignedPoint.archived)) ||
            (mentor && mentor !== existing?.mentor && (!assignedMentor || assignedMentor.archived || assignedMentor.role !== 'mentor'))) {
          throw Error('Данные команды изменились. Открой карточку заново.');
        }
        updateRecord(state.people, existing, {
          name:nameFrom(values), role, point, mentor, notes:values.get('notes').trim(), archived:values.has('archived')
        });
      }));
  }

  function shiftEnd(shift) {
    return (shift.end < shift.start ? offset(shift.date, 1) : shift.date) + 'T' + shift.end;
  }

  function editShift(id) {
    const state = get();
    const existing = byId(state.shifts, id);
    if (id && !existing) throw Error('Смена уже удалена.');
    editedShift = existing;
    const people = choices(state.people, existing?.person);
    const points = choices(state.points, existing?.point);
    const days = day || ui.today();
    const blank = (label, list) => [['', label], ...list];
    ui.edit(existing ? 'Редактировать смену' : 'Добавить смену', '',
      input('Дата начала', 'date', existing?.date || days, 'date') +
      select('Точка', 'point', blank('Выбери точку', points), existing?.point, true) +
      select('Сотрудник', 'person', blank('Выбери сотрудника', people), existing?.person, true) +
      input('Начало', 'start', existing?.start || '', 'time') +
      input('Конец', 'end', existing?.end || '', 'time') +
      '<p class="muted">Если конец раньше начала, смена заканчивается на следующий день.</p>',
      async values => {
        const fields = Object.fromEntries(values);
        await save(current => {
          const person = byId(current.people, fields.person);
          const point = byId(current.points, fields.point);
          if (!person || !point || (person.archived && person.id !== existing?.person) ||
              (point.archived && point.id !== existing?.point)) throw Error('Сотрудник или точка недоступны.');
          if (fields.start === fields.end) throw Error('Начало и конец смены должны различаться.');
          if (current.shifts.some(shift => shift.person === person.id && shift.id !== id &&
              shift.date + 'T' + shift.start < shiftEnd(fields) && fields.date + 'T' + fields.start < shiftEnd(shift))) {
            throw Error('У сотрудника уже есть смена в это время.');
          }
          updateRecord(current.shifts, existing, fields);
        });
        if (location.hash === '#' + route) day = fields.date;
      }, existing ? button('delete-shift', 'Удалить смену', existing.id, 'danger') : '');
  }

  async function deleteShift(id) {
    if (!confirm('Удалить смену?')) return;
    const submit = document.querySelector('#section-dialog button.primary');
    submit.disabled = true;
    try {
      await save(state => {
        if (JSON.stringify(byId(state.shifts, id)) !== JSON.stringify(editedShift)) {
          throw Error('Смена уже изменилась. Открой её заново.');
        }
        state.shifts = state.shifts.filter(shift => shift.id !== id);
      });
      ui.close();
      ui.render();
      ui.notify('Смена удалена');
    } finally {
      submit.disabled = false;
    }
  }

  function init(options) {
    ui = options;
    document.addEventListener('click', async event => {
      const target = event.target.closest('[data-personnel-action]');
      if (!target || ui.saving()) return;
      const {personnelAction:action, value} = target.dataset;
      try {
        if (action === 'point') return editPoint(value);
        if (action === 'person') return editPerson(value);
        if (action === 'shift') return editShift(value);
        if (action === 'delete-shift') {
          target.disabled = true;
          return await deleteShift(value);
        }
        if (action === 'today') {
          day = ui.today();
          week = false;
          if (location.hash !== '#' + route) {
            location.hash = route;
            return;
          }
        }
        if (action === 'step') day = offset(day, Number(value) * (week ? 7 : 1));
        if (action === 'toggle-week') week = !week;
        if (action === 'day') { day = value; week = false; }
        if (action === 'filter') filter = value;
        if (action === 'archive-view') showArchived = !showArchived;
        ui.render();
      } catch (error) {
        ui.report(error);
      } finally {
        if (target.isConnected) target.disabled = false;
      }
    });
    document.addEventListener('input', event => {
      if (!event.target.matches('.personnel-search')) return;
      search = event.target.value;
      document.querySelector('[data-personnel-list]').innerHTML = peopleList(get());
    });
  }

  return {route, isRoute, empty, render, todayCard, init};
})();
