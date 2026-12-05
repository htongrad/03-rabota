'use strict';

window.panelSections = (() => {
  const key = 'paneli:03-rabota:sections:v1';
  const routePrefix = 'section-';
  const finance = window.panelFinance;
  const personnel = window.panelPersonnel;
  const dialog = document.querySelector('#section-dialog');
  const helpDialog = document.querySelector('#section-help');
  const editor = dialog.querySelector('form');
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;
  let ui, period, onSave, saving = false;

  function read() {
    const raw = localStorage.getItem(key);
    if (!raw) return {version:2, sections:[structuredClone(finance.defaults)], entries:[], pay:null, schedule:{}};
    const stored = JSON.parse(raw);
    if (!Array.isArray(stored.sections) || !Array.isArray(stored.entries)) throw Error('Записи разделов недоступны.');
    if (stored.version !== 2) {
      const current = stored.sections.find(section => section.id === 'finance');
      if (current && !current.blocks.some(block => block.type === 'schedule')) {
        const calendar = finance.defaults.blocks.find(block => block.type === 'schedule');
        current.blocks.unshift({...calendar});
      }
      stored.version = 2;
      stored.schedule = {};
      delete stored.backup;
    }
    return stored;
  }

  function store(change) {
    const write = () => {
      const current = read();
      change(current);
      localStorage.setItem(key, JSON.stringify(current));
      window.dispatchEvent(new CustomEvent('panel-data-changed'));
    };
    return navigator.locks ? navigator.locks.request(key, write) : Promise.resolve().then(write);
  }

  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  }[char]));
  const id = () => crypto.randomUUID();
  const url = sectionId => routePrefix + sectionId;
  const isRoute = hash => hash === 'sections' || hash.startsWith(routePrefix);
  const sectionId = () => location.hash.slice(routePrefix.length + 1);
  const currentSection = (state, target) => {
    const section = state.sections.find(item => item.id === target);
    if (!section) throw Error('Раздел недоступен.');
    return section;
  };
  const enabled = item => Boolean(item && !item.archived);
  const forSection = (state, section) => state.entries.filter(entry => entry.section === section.id);
  const monthTitle = value => {
    const date = new Date(value + '-01T12:00');
    const month = date.toLocaleDateString('ru', {month:'long'});
    return month[0].toUpperCase() + month.slice(1) + ' ' + date.getFullYear();
  };

  function hint(title, description) {
    return `<button type="button" class="section-hint" data-section-hint="${esc(description)}" data-hint-title="${esc(title)}"
      aria-label="Подсказка: ${esc(title)}"><span aria-hidden="true">?</span></button>`;
  }

  function action(name, label, value = '', className = 'link', aria = '') {
    return `<button type="button" class="${className}" data-sections-action="${name}" data-value="${esc(value)}"
      ${aria ? `aria-label="${esc(aria)}"` : ''}>${esc(label)}</button>`;
  }

  const sectionIcons = {
    folder:{label:'Папка', path:'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'},
    wallet:{label:'Кошелёк', path:'M20 8H5a2 2 0 0 1 0-4h13v4M3 6v12a2 2 0 0 0 2 2h15V8m0 4h-5a2 2 0 0 0 0 4h5'},
    calendar:{label:'Календарь', path:'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm-2 5h18M8 3v4m8-4v4m-7 8h2'},
    team:{label:'Команда', path:'M15 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0zm-9 12v-2a6 6 0 0 1 12 0v2M5 7a2.5 2.5 0 0 0 0 5m14-5a2.5 2.5 0 0 1 0 5M3 15a4 4 0 0 0-1 3v1m19-4a4 4 0 0 1 1 3v1'},
    box:{label:'Запасы', path:'M4 8l8-5 8 5v9l-8 5-8-5zm0 0 8 5 8-5m-8 5v9M8 5.5l8 5'},
    cup:{label:'Чашка', path:'M4 7h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zm13 1h2a2 2 0 0 1 0 4h-2M3 21h16'},
    chart:{label:'Диаграмма', path:'M4 4v16h16M8 16v-3m5 3V9m5 7V5'}
  };
  const iconKey = section => section?.icon ?? (section?.id === 'finance' ? 'wallet' : 'folder');

  function sectionIcon(section) {
    const key = iconKey(section);
    const icon = Object.hasOwn(sectionIcons, key) ? sectionIcons[key] : sectionIcons.folder;
    return `<span class="section-tile-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="${icon.path}"/></svg></span>`;
  }

  function mainList(state) {
    return `<div class="top section-index-heading"><h1>Разделы</h1>${action('new-section', '+ Раздел', '', 'primary')}</div>
      <div class="section-grid">${[...state.sections, {id:'personnel', icon:'team', title:'Персонал'}].map(section =>
        `<button type="button" class="section-tile" data-nav="${url(section.id)}">
          ${sectionIcon(section)}<strong>${esc(section.title)}</strong></button>`).join('')}</div>`;
  }

  function renderOverview(today) {
    try {
      const state = read();
      const section = currentSection(state, 'finance');
      const month = today.slice(0, 7);
      const summary = finance.summarize(month, today, state.pay, forSection(state, section), state.schedule);
      const {actual, plan, shifts, salary, oldPay, paid} = summary;
      const hours = shifts.length ? finance.duration(actual) + ' из ' + finance.duration(plan) : 'План ' + finance.duration(plan);
      let pay = 'Настроить расчёт';
      if (state.pay) {
        pay = 'Часы не внесены';
        if (salary) pay = shifts.length ? finance.salaryComparison(state.pay.salary, oldPay) : 'Оклад ' + finance.money(state.pay.salary);
        else if (shifts.length && summary.active) pay = finance.money(oldPay) + ' по ставке';
      }
      const blocks = new Set(section.blocks.map(block => block.type));
      const rows = [
        ['hours', 'Часы за месяц', hours],
        ['pay', 'Оплата', pay],
        ['receipts', 'Поступило за месяц', finance.money(finance.sumReceipts(paid))]
      ].filter(([type]) => blocks.has(type));
      if (!rows.length) return '';
      return `<section class="section">
        <h2>${esc(section.title)}</h2>
        <button type="button" class="finance-overview note" data-sections-action="open-current">
          <span class="top"><strong>${monthTitle(month)}</strong><span class="finance-overview-link">Открыть ›</span></span>
          ${rows.map(([, label, value]) => `<span class="finance-overview-row"><span>${label}</span><strong>${value}</strong></span>`).join('')}
        </button>
      </section>`;
    } catch {
      return '';
    }
  }

  function entryValues(entry, form) {
    const fields = form.fields.map(field => {
      const value = entry.values[field.id];
      if (value === undefined || value === '') return '';
      const formatted = {
        date: () => value.split('-').reverse().join('.'),
        month: () => monthTitle(value),
        duration: () => finance.duration(value),
        money: () => finance.money(value),
        select: () => field.options.find(option => option.id === value)?.label ?? value
      }[field.type]?.() ?? value;
      return `<dt>${esc(field.label)}</dt><dd>${esc(formatted)}</dd>`;
    }).join('');
    const {kind, period, salaryHalf} = entry.values;
    const dates = entry.section === 'finance' && entry.form === 'receipt' && kind === 'salary'
      ? finance.salaryPeriodLabel(period, salaryHalf) : '';
    return fields + (dates ? `<dt>Период работы</dt><dd>${esc(dates)}</dd>` : '');
  }

  function entryList(entries, section) {
    if (!entries.length) return '<p class="empty">Записей пока нет.</p>';
    return entries.slice().sort((a, b) => String(b.values.date ?? '').localeCompare(a.values.date ?? '') || b.updated - a.updated).map(entry => {
      const form = section.forms.find(item => item.id === entry.form);
      if (!form) return '';
      return `<article class="section-entry"><div class="top"><strong>${esc(form.title)}</strong>
        ${enabled(form) ? action('edit-entry', 'Изменить', entry.id) : action('view-entry', 'Открыть', entry.id)}</div>
        <dl>${entryValues(entry, form)}</dl></article>`;
    }).join('');
  }

  function scheduleCalendar(state, summary, today) {
    const recorded = new Set(summary.shifts.map(entry => entry.values.date));
    const days = ui.monthDays(new Date(period + '-01T12:00'));
    const cells = days.map(day => {
      const date = ui.dateKey(day);
      if (date.slice(0, 7) !== period) return '<span aria-hidden="true"></span>';
      const planned = finance.scheduledMinutes(date, state.pay, state.schedule);
      const revised = planned !== finance.baseMinutes(date, state.pay);
      const label = ui.fullDate(date) + ' · ' + (planned ? 'план ' + finance.duration(planned) : 'выходной') +
        (recorded.has(date) ? ' · факт внесён' : '');
      const short = planned % 60 ? Math.floor(planned / 60) + ':' + String(planned % 60).padStart(2, '0') :
        planned ? planned / 60 + ' ч' : '—';
      return `<button type="button" class="day${planned ? '' : ' schedule-off'}${revised ? ' schedule-revised' : ''}${recorded.has(date) ? ' has-events' : ''}"
        data-sections-action="edit-day" data-value="${date}" aria-label="${esc(label)}" ${date === today ? 'aria-current="date"' : ''}>
        <strong>${day.getDate()}</strong><small>${short}</small></button>`;
    }).join('');
    return `<div class="month schedule-grid" aria-label="График · ${monthTitle(period)}">
      ${ui.weekdays.map(day => `<span class="weekday">${day}</span>`).join('')}${cells}</div>
      <p class="muted schedule-caption">Часы в клетке — план. Точка — факт внесён.</p>`;
  }

  function render(hash) {
    try {
      if (personnel.isRoute(hash)) return personnel.render(hash);
      const state = read();
      if (hash === 'sections') return mainList(state);
      const section = currentSection(state, hash.slice(routePrefix.length));
      const today = ui.today();
      period ??= today.slice(0, 7);
      const entries = forSection(state, section);
      const isFinance = section.id === 'finance';
      const totals = isFinance ? finance.summarize(period, today, state.pay, entries, state.schedule) : null;
      const monthPicker = isFinance ? `<div class="finance-month">
        ${action('month', '‹', '-1', 'month-arrow', 'Предыдущий месяц')}
        <strong>${monthTitle(period)}</strong>
        ${action('month', '›', '1', 'month-arrow', 'Следующий месяц')}
      </div>` : '';
      const visibleEntries = isFinance ? entries.filter(entry => entry.values.date?.slice(0, 7) === period ||
        (entry.form === 'receipt' && entry.values.period === period) ||
        (entry.form !== 'hours' && entry.form !== 'receipt')) : entries;
      const blocks = section.blocks.map(block => {
        const heading = `<div class="top"><h2>${esc(block.title)}</h2>${hint(block.title, block.hint)}</div>`;
        const details = block.type === 'text' ? `<p class="section-text">${esc(block.content)}</p>` :
          block.type === 'records' ? entryList(visibleEntries, section) :
          block.type === 'schedule' ? scheduleCalendar(state, totals, today) :
          finance.renderBlock(block.type, totals, state.pay, period, today);
        return `<section class="section-card${block.type === 'pay' ? ' finance-pay' : ''}">${heading}${details}</section>`;
      }).join('');
      const setup = isFinance && !state.pay ? `<div class="section-tools">${action('pay-settings', 'Настроить расчёт', '', 'primary')}</div>` : '';
      return `<h1>${esc(section.title)}</h1>${monthPicker}${setup}${blocks}
        <div class="section-form-actions">${section.forms.filter(enabled).map((form, index) =>
          action('add-entry', '+ ' + form.title, form.id, index ? 'section-secondary' : 'primary')).join('')}</div>
        ${!section.blocks.some(block => block.type === 'records') ? `<details class="section-card section-history">
          <summary>Записи${visibleEntries.length ? ' · ' + visibleEntries.length : ''}</summary>
          ${hint('Записи', 'Здесь можно открыть внесённые часы и выплаты. Поступление видно в месяце выплаты и в месяце, к которому оно относится.')}
          ${entryList(visibleEntries, section)}</details>` : ''}
        <div class="section-tools">${isFinance && state.pay ? action('pay-settings', 'Настройки расчёта') : ''}
          ${action('constructor', 'Конструктор раздела')}${action('section-list', 'Все разделы')}</div>`;
    } catch (error) {
      return `<h1>Разделы</h1><p class="empty">${esc(error.message || 'Разделы недоступны.')}</p>
        <button type="button" class="link" data-nav="sections">К списку разделов</button>`;
    }
  }

  function edit(title, description, body, save, extras = '', back = null) {
    onSave = save;
    const backButton = back ? action(back, 'Назад') : action('close', 'Закрыть');
    editor.innerHTML = `<div class="top"><h2 id="section-dialog-heading">${esc(title)}</h2>${backButton}</div>
      ${description ? `<div class="section-dialog-help">${hint(title, description)}</div>` : ''}
      ${body}<p class="error" data-section-error role="alert" hidden></p>
      ${extras || save ? `<div class="top actions">${extras}${save ? '<button class="primary">Сохранить</button>' : ''}</div>` : ''}`;
    if (!dialog.open) dialog.showModal();
    return true;
  }

  const fieldTypes = {text:'Короткий текст', textarea:'Длинный текст', number:'Число', date:'Дата', month:'Месяц'};
  const textBox = (label, name, value = '', limit = 80) =>
    `<label>${label}<input name="${name}" value="${esc(value)}" maxlength="${limit}" required></label>`;
  const textArea = (label, name, value = '') =>
    `<label>${label}<textarea name="${name}" rows="3" maxlength="800" required>${esc(value)}</textarea></label>`;
  const checkBox = (label, name, value) =>
    `<label class="check"><input type="checkbox" name="${name}" ${value ? 'checked' : ''}> ${label}</label>`;
  const option = (value, label, selected) =>
    `<option value="${esc(value)}" ${selected === value ? 'selected' : ''}>${esc(label)}</option>`;
  const selectBox = (label, name, options) => `<label>${label}<select name="${name}">${options}</select></label>`;
  const requiredText = (values, name) => {
    const text = String(values.get(name) ?? '').trim();
    if (!text) throw Error('Заполни название или текст подсказки.');
    return text;
  };

  function paymentSettings() {
    const settings = read().pay;
    edit('Настройки расчёта', 'Введи суммы, которые получаешь на руки. Укажи месяцы начала почасовой оплаты и оклада. График считает понедельник–пятницу, включая праздники.',
      `<label>Старая ставка на руки, ₽/ч<input name="rate" value="${settings ? settings.rate / 100 : ''}" inputmode="decimal" required></label>
       <label>Месяц начала почасовой оплаты<input type="month" name="hourlyStart" value="${esc(settings?.hourlyStart)}" required></label>
       <label>Оклад на руки, ₽/месяц<input name="salary" value="${settings ? settings.salary / 100 : ''}" inputmode="decimal" required></label>
       <label>Месяц перехода на оклад<input type="month" name="salaryStart" value="${esc(settings?.salaryStart)}" required></label>
       <label>Часов в рабочем дне<input type="number" name="hours" min="1" max="24" step="1" value="${settings ? settings.dailyMinutes / 60 : 12}" required></label>
       <p class="muted">Выходные — суббота и воскресенье.</p>`,
      async values => {
        const rate = finance.readKopecks(values.get('rate'));
        const salary = finance.readKopecks(values.get('salary'));
        const hourlyStart = values.get('hourlyStart');
        const salaryStart = values.get('salaryStart');
        const hours = Number(values.get('hours'));
        if (!rate || !salary) throw Error('Укажи положительные суммы, с точностью до копеек.');
        if (!monthPattern.test(hourlyStart) || !monthPattern.test(salaryStart) || salaryStart <= hourlyStart) {
          throw Error('Укажи месяц перехода на оклад позже начала почасовой оплаты.');
        }
        await store(state => { state.pay = {rate, salary, hourlyStart, salaryStart, dailyMinutes:hours * 60}; });
      });
  }

  function standardInput(field, value) {
    const {id, label, required, type} = field;
    const attrs = `name="${id}" ${required ? 'required' : ''}`;
    if (type === 'select') {
      return `<label>${esc(label)}<select ${attrs}><option value="">Выбери вид выплаты</option>
        ${field.options.map(item => option(item.id, item.label, value)).join('')}</select></label>`;
    }
    if (type === 'duration') {
      const hours = value === undefined ? '' : Math.floor(value / 60);
      const minutes = value === undefined ? 0 : value % 60;
      return `<fieldset><legend>${esc(label)}</legend><div class="times">
        <label>Часы<input type="number" name="${id}" min="0" max="24" step="1" value="${hours}" required></label>
        <label>Минуты<input type="number" name="${id}-part" min="0" max="59" step="1" value="${minutes}" required></label>
      </div></fieldset>`;
    }
    if (type === 'textarea') return `<label>${esc(label)}<textarea ${attrs} maxlength="2000" rows="3">${esc(value)}</textarea></label>`;
    const extras = {
      money:'type="text" inputmode="decimal"',
      text:'type="text" maxlength="200"',
      number:'type="number" step="any"',
      month:'type="month"',
      date:'type="date"'
    };
    return `<label>${esc(label)}<input ${attrs} ${extras[type]} value="${esc(type === 'money' && value !== undefined ? value / 100 : value)}"></label>`;
  }

  function validateField(field, values) {
    const raw = String(values.get(field.id) ?? '').trim();
    if (!raw && !field.required) return '';
    if (!raw) throw Error('Заполни поле «' + field.label + '».');
    if (field.type === 'duration') {
      const duration = Number(raw) * 60 + Number(values.get(field.id + '-part'));
      if (duration > 1440) throw Error('За день можно внести до 24 часов.');
      return duration;
    }
    if (field.type === 'money') {
      const amount = finance.readKopecks(raw);
      if (!amount) throw Error('Укажи положительную сумму, с точностью до копеек.');
      return amount;
    }
    if (field.type === 'number') return Number(raw);
    return raw;
  }

  function updateSchedule(date, minutes) {
    return store(state => {
      if (minutes === null || minutes === finance.baseMinutes(date, state.pay)) delete state.schedule[date];
      else state.schedule[date] = minutes;
    });
  }

  function editDay(date) {
    if (!datePattern.test(date)) return;
    const state = read();
    const planned = finance.scheduledMinutes(date, state.pay, state.schedule);
    const base = finance.baseMinutes(date, state.pay);
    const hoursForm = currentSection(state, 'finance').forms.find(form => form.id === 'hours');
    const fact = state.entries.find(entry => entry.section === 'finance' && entry.form === 'hours' && entry.values.date === date);
    const dateForFact = date <= ui.today() && (fact || enabled(hoursForm));
    const field = {id:'plan', label:'План смены', type:'duration', required:true};
    edit(ui.fullDate(date), 'Укажи длительность плановой смены или сделай день выходным. Кнопка «Вернуть 5/2» восстанавливает базовый график на эту дату.',
      `${standardInput(field, planned)}
      <p class="muted">По графику 5/2 — ${base ? finance.duration(base) : 'выходной'}.</p>
      ${fact ? `<p class="muted">Внесено по факту — ${finance.duration(fact.values.minutes)}.</p>` : ''}
      <div class="section-form-actions">
        ${planned ? action('day-off', 'Сделать выходным', date, 'section-secondary') : ''}
        ${Object.hasOwn(state.schedule, date) ? action('reset-day', 'Вернуть 5/2', date, 'section-secondary') : ''}
        ${dateForFact ? action('day-fact', fact ? 'Открыть факт' : 'Внести факт', date, 'section-secondary') : ''}
      </div>`, values => updateSchedule(date, validateField(field, values)));
  }

  function editFact(date) {
    const state = read();
    const entry = state.entries.find(item => item.section === 'finance' && item.form === 'hours' && item.values.date === date);
    return editEntry('hours', entry?.id, date);
  }

  async function saveDay(date, minutes) {
    if (!datePattern.test(date)) return;
    await updateSchedule(date, minutes);
    dialog.close();
    ui.render();
    ui.notify('График сохранён');
  }

  function bindSalaryPeriod(initial) {
    const {kind, date, period, salaryHalf} = editor.elements;
    const dates = editor.querySelector('[data-salary-dates]');
    let manualPeriod = false;
    let automaticPeriod = false;

    function refresh(suggest) {
      const isSalary = kind.value === 'salary';
      salaryHalf.closest('label').hidden = !isSalary;
      salaryHalf.disabled = !isSalary;
      if (suggest && !manualPeriod) {
        const suggestion = isSalary ? finance.salaryPeriodForDate(date.value) : null;
        if (suggestion || automaticPeriod) {
          period.value = suggestion?.period ?? initial.period;
          salaryHalf.value = suggestion?.salaryHalf ?? initial.salaryHalf ?? '';
        }
        automaticPeriod = Boolean(suggestion);
      }
      dates.textContent = isSalary ? finance.salaryPeriodLabel(period.value, salaryHalf.value) : '';
      dates.hidden = !dates.textContent;
    }

    for (const field of [kind, date]) field.addEventListener('change', () => refresh(true));
    for (const field of [period, salaryHalf]) field.addEventListener('change', () => {
      manualPeriod = true;
      refresh(false);
    });
    refresh(false);
  }

  function editEntry(formId, entryId, selectedDate) {
    const state = read();
    const section = currentSection(state, sectionId());
    const entry = entryId && forSection(state, section).find(item => item.id === entryId);
    if (entryId && !entry) throw Error('Запись уже удалена.');
    const form = section.forms.find(item => item.id === (entry?.form ?? formId));
    if (!enabled(form)) {
      return edit(form.title, form.hint, `<dl class="section-entry">${entryValues(entry, form)}</dl>`, null,
        action('delete-entry', 'Удалить запись', entry.id, 'danger'));
    }
    const today = ui.today();
    const initialDate = selectedDate ?? (period === today.slice(0, 7) ? today : period + '-01');
    const initial = entry?.values ?? (form.id === 'hours' ? {date:initialDate, minutes:finance.scheduledMinutes(initialDate, state.pay, state.schedule)} :
      form.id === 'receipt' ? {date:today, period} : {});
    const fields = form.fields.filter(enabled);
    const isReceipt = section.id === 'finance' && form.id === 'receipt';
    const salaryPeriod = isReceipt ? `<label hidden>Часть месяца
      <select name="salaryHalf">
        ${option('', 'Не указана', initial.salaryHalf)}
        ${option('first', 'С 1-го по 15-е', initial.salaryHalf)}
        ${option('second', 'С 16-го до конца месяца', initial.salaryHalf)}
      </select></label>
      <output data-salary-dates class="muted" aria-live="polite" hidden></output>` : '';
    const body = fields.map(field => standardInput(field, initial[field.id])).join('') + salaryPeriod;
    const description = isReceipt ? form.hint + ' Для зарплаты 5-го и 20-го период подставится автоматически. Месяц и его часть можно изменить.' : form.hint;
    edit(form.title, description, body || '<p class="empty">Добавь поля этой формы в конструкторе.</p>', fields.length ? async values => {
      const saved = Object.fromEntries(fields.map(field => [field.id, validateField(field, values)]));
      if (section.id === 'finance' && form.id === 'hours' && !datePattern.test(saved.date)) throw Error('Укажи дату работы.');
      if (isReceipt &&
        (!datePattern.test(saved.date) || !monthPattern.test(saved.period))) throw Error('Укажи дату выплаты и месяц начисления.');
      if (isReceipt) {
        const half = values.get('salaryHalf');
        saved.salaryHalf = saved.kind === 'salary' && ['first', 'second'].includes(half) ? half : '';
      }
      if (section.id === 'finance' && ['hours','receipt'].includes(form.id) && saved.date > ui.today()) {
        throw Error('Фактическую запись можно внести за сегодня или прошедшую дату.');
      }
      await store(current => {
        const activeForm = currentSection(current, section.id).forms.find(item => item.id === form.id);
        if (!activeForm || !enabled(activeForm) || JSON.stringify(activeForm) !== JSON.stringify(form)) {
          throw Error('Форма изменилась в другой вкладке. Открой её снова.');
        }
        const previous = current.entries.find(item => item.id === entryId);
        if (entryId && !previous) throw Error('Запись уже удалена.');
        if (form.id === 'hours' && current.entries.some(item =>
          item.section === section.id && item.form === 'hours' && item.id !== entryId && item.values.date === saved.date)) {
          throw Error('Часы за эту дату уже внесены. Их можно изменить в списке записей.');
        }
        const record = {id:entryId ?? id(), section:section.id, form:form.id, values:{...previous?.values, ...saved}, updated:Date.now()};
        current.entries = previous ? current.entries.map(item => item.id === record.id ? record : item) : [...current.entries, record];
      });
      if (section.id === 'finance' && form.id === 'hours') period = saved.date.slice(0, 7);
      if (isReceipt) period = saved.period;
    } : null, entry ? action('delete-entry', 'Удалить запись', entry.id, 'danger') : '');
    if (isReceipt) bindSalaryPeriod(initial);
  }

  function configure() {
    const section = currentSection(read(), sectionId());
    const list = (items, kind, archived = []) => items.map((item, index) =>
      `<div class="construct-row">${action(kind, item.title, item.id, 'construct-name')}
        ${index ? action('move-' + kind, '↑', item.id, 'link', 'Поднять: ' + item.title) : ''}</div>`).join('') +
      archived.map(item => `<div class="construct-row"><span>${esc(item.title)}</span>${action('restore-form', 'Вернуть', item.id)}</div>`).join('');
    return edit('Конструктор раздела', 'Меняй порядок и состав блоков, редактируй подсказки и формы. Скрытые формы сохраняют ранее внесённые записи.',
      `${action('rename-section', 'Название и иконка', '', 'section-secondary')}
        <section class="construct-list"><h3>Блоки</h3>${list(section.blocks, 'block')}${action('block', '+ Блок')}</section>
        <section class="construct-list"><h3>Формы</h3>${list(section.forms.filter(enabled), 'form', section.forms.filter(form => form.archived))}
        ${action('form', '+ Форма')}</section>`, null);
  }

  function editSection(existing) {
    const section = existing ? currentSection(read(), sectionId()) : null;
    edit(existing ? 'Название и иконка' : 'Новый раздел', 'Раздел появится в списке «Разделы». В конструкторе можно добавить блоки и формы.',
      textBox('Название', 'title', section?.title) +
      selectBox('Иконка', 'icon', Object.entries(sectionIcons).map(([key, info]) => option(key, info.label, iconKey(section))).join('')),
      async values => {
        const title = requiredText(values, 'title');
        const icon = values.get('icon');
        if (!Object.hasOwn(sectionIcons, icon)) throw Error('Выбери иконку.');
        const target = section?.id ?? id();
        await store(state => {
          if (section) Object.assign(currentSection(state, target), {title, icon});
          else state.sections.push({id:target, title, icon, forms:[],
            blocks:[{id:id(), type:'records', title:'Записи', hint:'Здесь видны записи, добавленные через формы этого раздела.'}]});
        });
        if (section) return configure();
        dialog.close();
        location.hash = url(target);
      }, '', existing ? 'constructor' : null);
  }

  function editBlock(blockId) {
    const section = currentSection(read(), sectionId());
    const block = section.blocks.find(item => item.id === blockId);
    const types = {
      text:{title:'Текст', hint:'Здесь можно оставить ориентиры для работы с разделом.'},
      records:{title:'Записи', hint:'Показывает записи, добавленные через формы этого раздела.'},
      ...(section.id === 'finance' ? finance.blockTypes : {})
    };
    const options = Object.keys(types).filter(type => type === block?.type || ['text','records'].includes(type) ||
      !section.blocks.some(item => item.type === type));
    const choice = option('', 'Выбери тип', '') + options.map(type => option(type, types[type].title, block?.type)).join('');
    edit(block ? 'Настроить блок' : 'Новый блок', 'Для блока можно задать своё название и подсказку. Расчётные блоки обновляются по записям раздела.',
      `${block ? '' : selectBox('Тип блока', 'type', choice)}
       ${textBox('Название', 'title', block?.title)}
       ${textArea('Подсказка', 'hint', block?.hint)}
       <label data-block-text ${block?.type === 'text' ? '' : 'hidden'}>Текст блока<textarea name="content" rows="4" maxlength="2000">${esc(block?.content)}</textarea></label>`,
      async values => {
        const type = block?.type ?? values.get('type');
        if (!options.includes(type)) throw Error('Выбери тип блока.');
        const replacement = {id:block?.id ?? id(), type, title:requiredText(values, 'title'), hint:requiredText(values, 'hint')};
        if (type === 'text') replacement.content = requiredText(values, 'content');
        await store(state => {
          const current = currentSection(state, section.id);
          if (block) current.blocks = current.blocks.map(item => item.id === blockId ? replacement : item);
          else current.blocks.push(replacement);
        });
        return configure();
      }, block ? action('remove-block', 'Убрать блок', blockId, 'danger') : '', 'constructor');
    editor.elements.type?.addEventListener('change', event => {
      const definition = types[event.target.value];
      if (!definition) return;
      editor.elements.title.value = definition.title;
      editor.elements.hint.value = definition.hint;
      editor.querySelector('[data-block-text]').hidden = event.target.value !== 'text';
    });
  }

  function editForm(formId) {
    const section = currentSection(read(), sectionId());
    const form = section.forms.find(item => item.id === formId);
    const fields = form ? `<section class="construct-list"><h3>Поля</h3>${form.fields.filter(enabled).map((field, index) =>
      `<div class="construct-row">${action('field', field.label + (field.core ? ' · расчёт' : ''), form.id + ' ' + field.id, 'construct-name')}
      ${index ? action('move-field', '↑', form.id + ' ' + field.id, 'link', 'Поднять: ' + field.label) : ''}</div>`).join('')}
      ${form.fields.filter(field => field.archived).map(field => `<div class="construct-row"><span>${esc(field.label)}</span>
      ${action('restore-field', 'Вернуть', form.id + ' ' + field.id)}</div>`).join('')}
      ${action('field', '+ Поле', form.id)}</section>` : '';
    return edit(form ? 'Настроить форму' : 'Новая форма', 'Меняй название, подсказку и поля. Поля с пометкой «расчёт» нужны формулам. Их можно переименовать и переставить.',
      textBox('Название', 'title', form?.title) + textArea('Подсказка', 'hint', form?.hint) + fields,
      async values => {
        const title = requiredText(values, 'title');
        const description = requiredText(values, 'hint');
        const target = form?.id ?? id();
        await store(state => {
          const current = currentSection(state, section.id);
          if (form) Object.assign(current.forms.find(item => item.id === target), {title, hint:description});
          else current.forms.push({id:target, title, hint:description, fields:[]});
        });
        return form ? configure() : editForm(target);
      }, form ? action('archive-form', 'Убрать форму', form.id, 'danger') : '', 'constructor');
  }

  function editField(value) {
    const [formId, fieldId] = value.split(' ');
    const section = currentSection(read(), sectionId());
    const form = section.forms.find(item => item.id === formId);
    const field = form.fields.find(item => item.id === fieldId);
    const kind = field ? '' : selectBox('Тип поля', 'type', Object.entries(fieldTypes).map(([type, label]) => option(type, label)).join(''));
    edit(field ? 'Настроить поле' : 'Новое поле', 'Название видно при вводе записи. Обязательное поле нужно заполнить перед сохранением.',
      textBox('Название', 'title', field?.label) + kind + (field?.core ? '<p class="muted">Это поле участвует в расчёте.</p>' : checkBox('Обязательное поле', 'required', field?.required)),
      async values => {
        const label = requiredText(values, 'title');
        const type = field?.type ?? values.get('type');
        if (!field && !Object.hasOwn(fieldTypes, type)) throw Error('Выбери тип поля.');
        const replacement = {...field, id:field?.id ?? id(), label, type, required:field?.core || values.has('required')};
        await store(state => {
          const activeForm = currentSection(state, section.id).forms.find(item => item.id === formId);
          if (field) activeForm.fields = activeForm.fields.map(item => item.id === fieldId ? replacement : item);
          else activeForm.fields.push(replacement);
        });
        return editForm(formId);
      }, field && !field.core ? action('archive-field', 'Убрать поле', value, 'danger') : '', 'back-form');
    editor.querySelector('[data-sections-action="back-form"]').dataset.value = formId;
  }

  function moveUp(items, target, visible = () => true) {
    const index = items.findIndex(item => item.id === target);
    if (index < 1) return;
    const previous = items.findLastIndex((item, position) => position < index && visible(item));
    if (previous >= 0) [items[previous], items[index]] = [items[index], items[previous]];
  }

  async function changeStructure(operation, value) {
    const [target, fieldId] = value.split(' ');
    const section = sectionId();
    await store(state => {
      const current = currentSection(state, section);
      const form = current.forms.find(item => item.id === target);
      const field = form?.fields.find(item => item.id === fieldId);
      ({
        'move-block': () => moveUp(current.blocks, target),
        'remove-block': () => { current.blocks = current.blocks.filter(item => item.id !== target); },
        'move-form': () => moveUp(current.forms, target, enabled),
        'archive-form': () => { form.archived = true; },
        'restore-form': () => { delete form.archived; },
        'move-field': () => moveUp(form.fields, fieldId, enabled),
        'archive-field': () => { if (!field.core) field.archived = true; },
        'restore-field': () => { delete field.archived; }
      })[operation]();
    });
    ui.render();
    return operation.endsWith('-field') ? editForm(target) : configure();
  }

  async function deleteEntry(entryId) {
    if (!confirm('Удалить эту запись?')) return;
    await store(state => {
      state.entries = state.entries.filter(entry => entry.id !== entryId || entry.section !== sectionId());
    });
    dialog.close();
    ui.render();
    ui.notify('Запись удалена');
  }

  function changeMonth(value) {
    const date = new Date(period + '-01T12:00');
    date.setMonth(date.getMonth() + Number(value));
    period = ui.dateKey(date).slice(0, 7);
    ui.render();
  }

  function report(error) {
    const output = editor.querySelector('[data-section-error]');
    if (!dialog.open || !output) return ui.notify(error.message || 'Не удалось сохранить изменения.');
    output.textContent = error.message || 'Не удалось сохранить изменения.';
    output.hidden = false;
  }

  function init(options) {
    ui = options;
    personnel.init({...ui, read, store, edit, report, close:() => dialog.close(), saving:() => saving});
    document.addEventListener('click', async event => {
      const button = event.target.closest('button');
      if (!button) return;
      if ('sectionHint' in button.dataset) {
        helpDialog.querySelector('h2').textContent = button.dataset.hintTitle;
        helpDialog.querySelector('p').textContent = button.dataset.sectionHint;
        return helpDialog.showModal();
      }
      const {sectionsAction:name, value} = button.dataset;
      if (!name || saving) return;
      const handlers = {
        close: () => dialog.close(),
        month: changeMonth,
        'open-current': () => { period = ui.today().slice(0, 7); location.hash = url('finance'); },
        'section-list': () => { location.hash = 'sections'; },
        'new-section': () => editSection(false),
        'rename-section': () => editSection(true),
        constructor: configure,
        'pay-settings': paymentSettings,
        'edit-day': editDay,
        'day-off': date => saveDay(date, 0),
        'reset-day': date => saveDay(date, null),
        'day-fact': editFact,
        'add-entry': editEntry,
        'edit-entry': entryId => editEntry(null, entryId),
        'view-entry': entryId => editEntry(null, entryId),
        'delete-entry': deleteEntry,
        block: editBlock,
        form: editForm,
        field: editField,
        'back-form': editForm
      };
      try {
        if (Object.hasOwn(handlers, name)) return await handlers[name](value);
        await changeStructure(name, value);
      } catch (error) { report(error); }
    });
    helpDialog.querySelector('button').addEventListener('click', () => helpDialog.close());
    editor.addEventListener('submit', async event => {
      event.preventDefault();
      if (!onSave || saving) return;
      const values = new FormData(editor);
      const submit = event.submitter;
      saving = true;
      if (submit) submit.disabled = true;
      try {
        const stay = await onSave(values);
        if (!stay && dialog.open) dialog.close();
        ui.render();
        ui.notify('Сохранено');
      } catch (error) { report(error); }
      finally {
        saving = false;
        if (submit?.isConnected) submit.disabled = false;
      }
    });
    window.addEventListener('storage', event => {
      if (event.key === key && !['#calendar', '#notes'].includes(location.hash)) ui.render();
    });
  }

  function backupSnapshot() {
    const state = read();
    return JSON.stringify({format:1, sections:state.sections, entries:state.entries, pay:state.pay,
      schedule:state.schedule, personnel:state.personnel ?? personnel.empty()});
  }

  return {isRoute, render, renderOverview, init, backupSnapshot};
})();
