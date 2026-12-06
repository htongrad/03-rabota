'use strict';

window.panelPersonnel = (() => {
  const route = 'section-personnel';
  const roles = {trainee:'Стажёр', barista:'Бариста', mentor:'Наставник'};
  const roleForms = {trainee:'стажёра', barista:'бариста', mentor:'наставника'};
  const criteria = {
    trainee: [
      ['station', 'Подготовка станции', 'Готовит станцию и проверяет, что всё нужное под рукой.'],
      ['hygiene', 'Чистота', 'Поддерживает чистоту станции и соблюдает санитарные правила.'],
      ['recipes', 'Базовые напитки', 'Готовит базовые напитки по техкартам.'],
      ['equipment', 'Обращение с оборудованием', 'Безопасно пользуется оборудованием и ухаживает за ним.'],
      ['order', 'Приём заказа', 'Уточняет заказ и корректно передаёт его в работу.']
    ],
    barista: [
      ['espresso', 'Настройка эспрессо', 'Настраивает помол и проверяет эспрессо по стандарту точки.'],
      ['recipes', 'Напитки по техкартам', 'Соблюдает рецептуры и подачу напитков.'],
      ['shift', 'Открытие и закрытие', 'Выполняет задачи открытия и закрытия смены.'],
      ['rush', 'Работа в час пик', 'Сохраняет качество и порядок работы во время наплыва гостей.'],
      ['guest', 'Общение с гостем', 'Помогает выбрать напиток и спокойно решает вопросы гостя.']
    ],
    mentor: [
      ['demonstrate', 'Показ стандарта', 'Показывает приём и объясняет, каким должен быть результат.'],
      ['errors', 'Разбор ошибок', 'Находит причину ошибки и показывает, как её исправить.'],
      ['feedback', 'Обратная связь', 'Даёт конкретную обратную связь после смены.'],
      ['check', 'Проверка навыков', 'Проверяет навыки по общим критериям и фиксирует результат.'],
      ['plan', 'Планирование практики', 'Выбирает, что повторить, и намечает следующую проверку.']
    ]
  };
  const ratingLabels = ['Пока не получается', 'С подсказкой', 'Самостоятельно, с ошибками', 'Уверенно по стандарту'];
  const legacyRatings = {unchecked:'Не проверено', guided:'С подсказкой', independent:'Самостоятельно'};
  const pointsScale = 'points-v1';
  const maxRating = ratingLabels.length - 1;
  const ratingLabel = score => score === null ? 'Не проверено' : ratingLabels[score];
  const ratingValue = score => score ?? '—';
  const outcomes = {passed:'Пройдена', practice:'Нужна практика'};
  const empty = () => ({format:1, people:[], points:[], shifts:[], assessments:[]});
  const slotNumbers = ['1', '2', '3'];
  const manualSlot = 'manual';
  const savedSlot = 'saved';
  const timeRange = ({start, end}) => start + '–' + end + (end < start ? ' (+1)' : '');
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
  const assessmentRoute = route + '/assessments';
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
    return timeRange(shift);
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
        const heading = point.archived ? esc(point.name) : `<button type="button" class="personnel-point-open"
          data-personnel-action="point-day" data-value="${esc(point.id)}">
          <span>${esc(point.name)}</span><small>График на день ›</small></button>`;
        return `<section class="section-card personnel-point"><h2>${heading}</h2>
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
        ${button('toggle-week', week ? 'День' : 'Неделя', '', 'section-secondary')}</div>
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

  const assessmentDate = date => new Date(date + 'T12:00')
    .toLocaleDateString('ru', {day:'numeric', month:'long', year:'numeric'});

  function assessmentHistory(state, person) {
    return (state.assessments ?? []).filter(record => record.person === person.id).reverse()
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }

  function scoreSummary(skills) {
    const checked = skills.filter(skill => Number.isInteger(skill.rating));
    const total = checked.reduce((sum, skill) => sum + skill.rating, 0);
    const result = checked.length ? `${total} / ${checked.length * maxRating}` : '—';
    return `<strong>${result} <small>баллов</small></strong>
      <span>Проверено ${checked.length} из ${skills.length} навыков</span>`;
  }

  function scoreCard(skills) {
    return `<div class="personnel-score-total">${scoreSummary(skills)}</div>`;
  }

  function skillResults(skills, scale) {
    if (scale === pointsScale) {
      return scoreCard(skills) + `<dl class="personnel-score-rows">${skills.map(({label, rating}) => `<div>
        <dt>${esc(label)}</dt><dd class="personnel-score-badge" title="${ratingLabel(rating)}"
          aria-label="${ratingLabel(rating)}" ${rating === null ? 'data-unchecked' : ''}>${ratingValue(rating)}</dd>
        </div>`).join('')}</dl>`;
    }
    return `<dl>${skills.map(({label, rating}) => `<div><dt>${esc(label)}</dt>
      <dd data-rating="${esc(rating)}">${legacyRatings[rating]}</dd></div>`).join('')}</dl>`;
  }

  function skillsCard(state, person) {
    const history = assessmentHistory(state, person);
    const latest = history.find(record => record.role === person.role);
    const checked = latest ? assessmentDate(latest.date) + ' · ' + outcomes[latest.outcome] : 'Проверок пока нет';
    return `<section class="section-card personnel-skills"><h2>Последняя аттестация</h2>
      <p class="muted">${checked}</p>
      ${latest ? skillResults(latest.skills, latest.scale) : ''}
      ${person.archived ? '' : `<div class="personnel-actions">${button('assessment-start', 'Провести аттестацию', person.id, 'primary')}</div>`}</section>
      <details class="section-card section-history personnel-history"><summary>История аттестаций${history.length ? ' · ' + history.length : ''}</summary>
        ${history.length ? history.map(record => `<button type="button" class="note" data-personnel-action="assessment-view" data-value="${esc(record.id)}">
          <strong>${assessmentDate(record.date)} · ${outcomes[record.outcome]}</strong>
          <span class="muted">Лист ${roleForms[record.role]}</span></button>`).join('') : '<p class="muted">Аттестаций пока нет</p>'}</details>`;
  }

  function assessmentLists() {
    return `<div class="cards personnel-assessment-lists"><h2>Аттестационные листы</h2>
      ${Object.entries(roles).map(([role, name]) => `<section class="section-card">
        <h3>${name}</h3>
        <ul>${criteria[role].map(([, label]) => `<li>${esc(label)}</li>`).join('')}</ul>
        ${nav(assessmentRoute + '/' + role, 'Выбрать сотрудника', 'section-secondary personnel-assessment-select')}
      </section>`).join('')}</div>`;
  }

  function assessmentPeople(state, role) {
    const people = state.people.filter(person => !person.archived)
      .sort((a, b) => Number(b.role === role) - Number(a.role === role) || alphabetic(a, b));
    return `${nav(assessmentRoute, '‹ Аттестационные листы')}<h1>Лист ${roleForms[role]}</h1>
      <div class="cards"><h2>Выбери сотрудника</h2>
      ${people.length ? people.map(person => `<button type="button" class="note" data-personnel-action="assessment-start"
        data-value="${esc(person.id)}" data-assessment-role="${role}"><strong>${esc(person.name)}</strong>
        <span class="muted">${roles[person.role]}</span></button>`).join('') :
        `<p class="empty">Сначала добавь сотрудника в команду.</p>${nav(teamRoute, 'Открыть команду')}`}</div>`;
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
      ${skillsCard(state, person)}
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
    if (hash.startsWith(assessmentRoute + '/')) {
      const role = hash.slice(assessmentRoute.length + 1);
      if (Object.hasOwn(roles, role)) return assessmentPeople(state, role);
    }
    const team = hash === teamRoute;
    const assessments = hash === assessmentRoute;
    return `${nav('sections', '‹ Разделы')}<h1>Персонал</h1>
      <div class="personnel-tabs" aria-label="Экраны персонала">
        ${nav(route, 'График', 'personnel-tab', !team && !assessments)}
        ${nav(teamRoute, 'Команда', 'personnel-tab', team)}
        ${nav(assessmentRoute, 'Аттестации', 'personnel-tab', assessments)}</div>
      ${team ? teamView(state) : assessments ? assessmentLists() : scheduleView(state)}`;
  }

  const options = (items, selected) => items.map(([value, name]) =>
    `<option value="${esc(value)}" ${selected === value ? 'selected' : ''}>${esc(name)}</option>`).join('');
  const select = (label, name, items, selected, required = false) =>
    `<label><span id="personnel-field-${name}">${esc(label)}</span><select name="${name}" aria-labelledby="personnel-field-${name}" ${required ? 'required' : ''}>${options(items, selected)}</select></label>`;
  const input = (label, name, value, type = 'text', required = true) =>
    `<label>${label}<input type="${type}" name="${name}" value="${esc(value)}" ${required ? 'required' : ''} ${type === 'text' ? 'maxlength="80"' : ''}></label>`;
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

  function pointSlots(values) {
    const slots = {};
    for (const number of slotNumbers) {
      const start = values.get('start-' + number);
      const end = values.get('end-' + number);
      if (!start && !end) continue;
      if (!start || !end || start === end) throw Error('Укажи разное время начала и конца для слота ' + number + '.');
      slots[number] = {start, end};
    }
    return slots;
  }

  function editPoint(id) {
    const existing = byId(get().points, id);
    const slotFields = slotNumbers.map(number => {
      const slot = existing?.slots?.[number];
      return `<fieldset class="personnel-slot"><legend>Слот ${number}</legend><div class="times">
        ${input('Начало', 'start-' + number, slot?.start, 'time', false)}
        ${input('Конец', 'end-' + number, slot?.end, 'time', false)}
        </div></fieldset>`;
    }).join('');
    ui.edit(existing ? 'Редактировать точку' : 'Добавить точку', '',
      input('Название', 'name', existing?.name) +
      '<h3 class="personnel-form-heading">Стандартные слоты</h3>' + slotFields + checkArchive(existing),
      values => save(state => {
        const name = nameFrom(values);
        if (state.points.some(point => point.id !== id && point.name.toLocaleLowerCase('ru') === name.toLocaleLowerCase('ru'))) {
          throw Error('Точка с таким названием уже есть.');
        }
        updateRecord(state.points, existing, {name, archived:values.has('archived'), slots:pointSlots(values)});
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

  function overlappingShift(shifts, fields, id) {
    const start = fields.date + 'T' + fields.start;
    const end = shiftEnd(fields);
    return shifts.some(shift => shift.person === fields.person && shift.id !== id &&
      shift.date + 'T' + shift.start < end && start < shiftEnd(shift));
  }

  function timeFields(start, end, suffix = '') {
    return `<div class="times">${input('Начало', 'start' + suffix, start, 'time')}${input('Конец', 'end' + suffix, end, 'time')}</div>`;
  }

  const overnightNote = '<p class="muted">Если конец раньше начала, смена заканчивается на следующий день.</p>';

  function pointDayShifts(state, point, date) {
    return state.shifts.filter(shift => shift.point === point && shift.date === date);
  }

  function rosterRow(person, previous, slots) {
    const shift = previous.length === 1 ? previous[0] : null;
    const standard = shift && slots.find(([, times]) => times.start === shift.start && times.end === shift.end);
    return {person, previous, shift, selected:standard?.[0] ?? (previous.length ? savedSlot : '')};
  }

  function rosterField({person, previous, shift, selected}, slots) {
    const entries = [['', 'Без смены']];
    if (selected === savedSlot) entries.push([savedSlot, shift ? timeRange(shift) : `Сохранённые смены (${previous.length})`]);
    entries.push(...slots.map(([number, times]) => [number, `Слот ${number} · ${timeRange(times)}`]));
    entries.push([manualSlot, 'Указать время вручную']);
    return `<div class="personnel-roster-row" data-roster-row>
      ${select(person.name, 'slot-' + person.id, entries, selected)}
      ${previous.length > 1 ? `<p class="muted">${previous.map(timeRange).join(', ')}</p>` : ''}
      <div data-roster-times hidden>${timeFields(shift?.start, shift?.end, '-' + person.id)}${overnightNote}</div>
      </div>`;
  }

  function rosterChanges(values, rows, point, date) {
    return rows.flatMap(row => {
      const id = row.person.id;
      const selection = values.get('slot-' + id);
      if (selection === row.selected) return [];
      if (selection === '') return [{row}];
      const preset = point.slots?.[selection];
      const times = selection === manualSlot ? {start:values.get('start-' + id), end:values.get('end-' + id)} : preset;
      if (!times?.start || !times.end || times.start === times.end) {
        throw Error(row.person.name + ': укажи разное время начала и конца.');
      }
      return [{row, preset, selection, assignment:{date, point:point.id, person:id, ...times}}];
    });
  }

  function applyRoster(state, point, date, changes) {
    const currentPoint = byId(state.points, point.id);
    if (!currentPoint || currentPoint.archived) throw Error('Точка недоступна.');
    const savedShifts = pointDayShifts(state, point.id, date);
    const removeIds = new Set();
    for (const {row, preset, selection, assignment} of changes) {
      const person = byId(state.people, row.person.id);
      if (assignment && (!person || (person.archived && !row.previous.length))) {
        throw Error(row.person.name + ': сотрудник недоступен. Открой график заново.');
      }
      const current = savedShifts.filter(shift => shift.person === row.person.id);
      if (JSON.stringify(current) !== JSON.stringify(row.previous)) {
        throw Error(row.person.name + ': график изменился. Открой его заново.');
      }
      if (preset && (currentPoint.slots?.[selection]?.start !== preset.start ||
          currentPoint.slots?.[selection]?.end !== preset.end)) {
        throw Error('Время слота изменилось. Открой график заново.');
      }
      for (const shift of current) removeIds.add(shift.id);
    }
    const remaining = state.shifts.filter(shift => !removeIds.has(shift.id));
    const conflicts = changes.filter(({assignment}) => assignment && overlappingShift(remaining, assignment))
      .map(({row}) => row.person.name);
    if (conflicts.length) throw Error('Пересечение смен: ' + conflicts.join(', ') + '. Выбери другое время.');
    for (const {row, assignment} of changes) {
      if (assignment) remaining.push({id:row.previous[0]?.id ?? crypto.randomUUID(), ...assignment});
    }
    state.shifts = remaining;
  }

  function openPointDay(pointId) {
    const state = get();
    const point = byId(state.points, pointId);
    if (!point || point.archived) throw Error('Точка недоступна.');
    const date = day ?? ui.today();
    const shifts = pointDayShifts(state, point.id, date);
    const slots = Object.entries(point.slots ?? {});
    const primary = [];
    const others = [];
    for (const person of [...state.people].sort(alphabetic)) {
      const previous = shifts.filter(shift => shift.person === person.id);
      if (person.archived && !previous.length) continue;
      const row = rosterRow(person, previous, slots);
      (person.point === point.id || previous.length ? primary : others).push(row);
    }
    const fields = rows => rows.map(row => rosterField(row, slots)).join('');
    const formTitle = '<p class="muted">' + esc(ui.fullDate(date)) + '</p>';
    const emptyStaff = '<p class="empty">Укажи эту точку в карточках сотрудников, чтобы они появились здесь.</p>';
    ui.edit(point.name + ' · График на день', '',
      formTitle + (primary.length ? fields(primary) : emptyStaff) +
      (others.length ? `<details class="personnel-other-staff"><summary>Другие сотрудники</summary>${fields(others)}</details>` : ''),
      primary.length || others.length ? values => {
        const changes = rosterChanges(values, [...primary, ...others], point, date);
        if (changes.length) return save(current => applyRoster(current, point, date, changes));
      } : null);
    for (const row of document.querySelectorAll('#section-dialog [data-roster-row]')) {
      const select = row.querySelector('select');
      const times = row.querySelector('[data-roster-times]');
      const inputs = times.querySelectorAll('input');
      for (const field of inputs) field.disabled = true;
      select.addEventListener('change', () => {
        const manual = select.value === manualSlot;
        times.hidden = !manual;
        for (const field of inputs) field.disabled = !manual;
      });
    }
  }

  function editShift(id) {
    const state = get();
    const existing = byId(state.shifts, id);
    if (!existing) throw Error('Смена уже удалена.');
    editedShift = existing;
    ui.edit('Редактировать смену', '',
      input('Дата начала', 'date', existing.date, 'date') +
      select('Точка', 'point', choices(state.points, existing.point), existing.point, true) +
      select('Сотрудник', 'person', choices(state.people, existing.person), existing.person, true) +
      timeFields(existing.start, existing.end) + overnightNote,
      async values => {
        const fields = Object.fromEntries(values);
        await save(current => {
          const person = byId(current.people, fields.person);
          const point = byId(current.points, fields.point);
          if (!person || !point || (person.archived && person.id !== existing.person) ||
              (point.archived && point.id !== existing.point)) throw Error('Сотрудник или точка недоступны.');
          if (fields.start === fields.end) throw Error('Начало и конец смены должны различаться.');
          if (overlappingShift(current.shifts, fields, id)) throw Error('У сотрудника уже есть смена в это время.');
          updateRecord(current.shifts, existing, fields);
        });
        if (location.hash === '#' + route) day = fields.date;
      }, button('delete-shift', 'Удалить смену', existing.id, 'danger'));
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

  function showRatingPicker(skill, update) {
    const sheet = document.querySelector('#personnel-rating-dialog');
    const choices = ratingLabels.map((_, score) => score).reverse().concat(null);
    sheet.innerHTML = `<form method="dialog">
      <h2 id="personnel-rating-heading">${esc(skill.label)}</h2>
      <p class="muted">${esc(skill.description)}</p>
      <div class="personnel-rating-options">${choices.map(score => `<button value="${score ?? 'unchecked'}"
        aria-label="${score === null ? '' : score + ' · '}${ratingLabel(score)}"
        aria-pressed="${score === skill.rating}" ${score === skill.rating ? 'autofocus' : ''}>
        <span class="personnel-score-badge">${ratingValue(score)}</span><span>${ratingLabel(score)}</span>
        ${score === skill.rating ? '<span aria-hidden="true">✓</span>' : ''}</button>`).join('')}</div>
      <button value="" class="section-secondary personnel-rating-close">Закрыть</button>
      </form>`;
    sheet.querySelector('form').addEventListener('submit', event => {
      const value = event.submitter?.value;
      if (!value) return;
      skill.rating = value === 'unchecked' ? null : Number(value);
      update();
    });
    sheet.showModal();
  }

  function startAssessment(id, targetRole) {
    const state = get();
    const person = byId(state.people, id);
    if (!person || person.archived) throw Error('Сотрудник недоступен.');
    const role = targetRole ?? person.role;
    if (!Object.hasOwn(criteria, role)) throw Error('Аттестационный лист недоступен.');
    const mentor = byId(state.people, person.mentor);
    const assessorDefault = mentor && !mentor.archived ? mentor.name : '';
    const skills = criteria[role].map(([id, label, description]) => ({id, label, description, rating:null}));
    ui.edit('Аттестация', '',
      `<div class="top personnel-assessment-person"><strong>${esc(person.name)}</strong>
      <span class="finance-tag">Лист ${roleForms[role]}</span></div>
      <details class="personnel-assessment-details" ${assessorDefault ? '' : 'open'}>
        <summary><span data-assessment-details></span></summary>
        ${input('Дата', 'date', ui.today(), 'date', false)}
        ${input('Проверяет', 'assessor', assessorDefault, 'text', false)}
      </details>
      <div class="personnel-score-total" role="status" data-score-total>${scoreSummary(skills)}</div>
      <h3 class="personnel-form-heading">Оценки навыков</h3>
      <div class="personnel-score-rows">${skills.map(skill => `<button type="button" data-score-skill="${skill.id}">
        <span>${esc(skill.label)}</span><span class="personnel-score-badge">—</span><span aria-hidden="true">›</span>
      </button>`).join('')}</div>` +
      select('Итог', 'outcome', [['', 'Выбери итог'], ...Object.entries(outcomes)], '', true) +
      '<details class="personnel-assessment-details"><summary>Комментарий</summary><label>Комментарий<textarea name="comment" rows="3" maxlength="800"></textarea></label></details>',
      async values => {
        const assessor = values.get('assessor').trim();
        const date = values.get('date');
        if (!date || !assessor) {
          form.querySelector('.personnel-assessment-details').open = true;
          form.elements[date ? 'assessor' : 'date'].focus();
          throw Error('Укажи дату и кто проводил аттестацию.');
        }
        const outcome = values.get('outcome');
        if (!Object.hasOwn(outcomes, outcome)) throw Error('Проверь итог аттестации.');
        await save(current => {
          const employee = byId(current.people, person.id);
          if (!employee || employee.archived) throw Error('Сотрудник недоступен.');
          if (!targetRole && employee.role !== role) throw Error('Статус сотрудника изменился. Открой карточку заново.');
          (current.assessments ??= []).push({
            id:crypto.randomUUID(), person:person.id, role, date, createdAt:new Date().toISOString(),
            assessor, scale:pointsScale, skills:skills.map(({id, label, rating}) => ({id, label, rating})),
            outcome, comment:values.get('comment').trim()
          });
        });
        if (location.hash !== '#' + profileRoute(person.id)) location.hash = profileRoute(person.id);
      });
    const form = document.querySelector('#section-dialog form');
    const updateDetails = () => {
      const date = form.elements.date.value;
      const assessor = form.elements.assessor.value.trim();
      form.querySelector('[data-assessment-details]').textContent = [
        date ? assessmentDate(date) : 'Указать дату',
        assessor ? 'проверяет ' + assessor : 'указать проверяющего'
      ].join(' · ');
    };
    form.querySelectorAll('.personnel-assessment-details input').forEach(field => field.addEventListener('input', updateDetails));
    updateDetails();
    for (const row of form.querySelectorAll('[data-score-skill]')) {
      const skill = byId(skills, row.dataset.scoreSkill);
      const badge = row.querySelector('.personnel-score-badge');
      const update = () => {
        badge.textContent = ratingValue(skill.rating);
        badge.toggleAttribute('data-unchecked', skill.rating === null);
        row.setAttribute('aria-label', skill.label + ' · ' + ratingLabel(skill.rating));
      };
      row.addEventListener('click', () => showRatingPicker(skill, () => {
        update();
        form.querySelector('[data-score-total]').innerHTML = scoreSummary(skills);
      }));
      update();
    }
  }

  function viewAssessment(id) {
    const state = get();
    const record = byId(state.assessments ?? [], id);
    if (!record) throw Error('Аттестация недоступна.');
    const person = byId(state.people, record.person);
    ui.edit('Результат аттестации', '',
      `<div class="top personnel-assessment-person"><strong>${esc(person?.name)}</strong>
      <span class="finance-tag">Лист ${roleForms[record.role]}</span></div>
      <dl class="section-card personnel-details">
        <div><dt>Дата</dt><dd>${assessmentDate(record.date)}</dd></div>
        <div><dt>Проверяет</dt><dd>${esc(record.assessor)}</dd></div>
        <div><dt>Итог</dt><dd>${outcomes[record.outcome]}</dd></div>
      </dl>
      <section class="section-card personnel-skills"><h3>Оценки</h3>
        ${skillResults(record.skills, record.scale)}</section>
      ${record.comment ? `<section class="section-card"><h3>Комментарий</h3><p class="section-text">${esc(record.comment)}</p></section>` : ''}`, null);
  }

  function init(options) {
    ui = options;
    document.addEventListener('click', async event => {
      const target = event.target.closest('[data-personnel-action]');
      if (!target || ui.saving()) return;
      const {personnelAction:action, value} = target.dataset;
      try {
        if (action === 'assessment-start') return startAssessment(value, target.dataset.assessmentRole);
        if (action === 'assessment-view') return viewAssessment(value);
        if (action === 'point') return editPoint(value);
        if (action === 'person') return editPerson(value);
        if (action === 'point-day') return openPointDay(value);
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
