'use strict';

window.panelFinance = (() => {
  const formatMoney = new Intl.NumberFormat('ru', {style:'currency', currency:'RUB', maximumFractionDigits:2, minimumFractionDigits:0});
  const formatChange = new Intl.NumberFormat('ru', {style:'currency', currency:'RUB', minimumFractionDigits:2});
  const money = kopecks => (kopecks % 100 ? formatChange : formatMoney).format(kopecks / 100);
  const duration = minutes => {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return [hours ? hours + ' ч' : '', rest || !hours ? rest + ' мин' : ''].filter(Boolean).join(' ');
  };
  const payouts = [
    {id:'salary', name:'Зарплата', timing:'Обычно 5 и 20 числа'},
    {id:'tips', name:'Чаевые', timing:'В день смены или вместе с зарплатой'},
    {id:'plan', name:'Мотивация за план', timing:'Отдельным платежом в день зарплаты'},
    {id:'bar', name:'Мотивация за план бара', timing:'Раз в месяц'}
  ];
  const blockTypes = {
    schedule:{title:'График работы', hint:'Нажми дату, чтобы поменять длительность смены, отметить выходной или внести факт. Для переноса выходного сделай один день выходным и назначь смену на другой. Точка под датой означает, что факт уже внесён.'},
    hours:{title:'Факт и норма часов', hint:'Норма 5/2 — будни, включая праздники. План учитывает смены и выходные из «Графика работы». Для прошедшего рабочего дня отметь факт, даже если отработал 0 часов.'},
    pay:{title:'Оклад и старая ставка', hint:'Суммы сравниваются на руки. Умножаем фактические часы на старую ставку и сравниваем с окладом. Чаевые и мотивация идут в поступления.'},
    receipts:{title:'Поступления', hint:'По дате выплаты считаем, сколько пришло в выбранном месяце. По периоду видно, за какой месяц заплатили. Если зарплата и чаевые пришли вместе, внеси их отдельными суммами.'}
  };
  const defaults = {
    id:'finance',
    title:'Личные финансы',
    blocks:Object.entries(blockTypes).map(([type, definition]) => ({id:type, type, ...definition})),
    forms:[
      {id:'hours', title:'Часы', hint:'Запиши фактически отработанное время за дату. Если не работал, укажи 0. Дата может быть будним или выходным днём. За день сохраняется одна запись.', fields:[
        {id:'date', label:'Дата работы', type:'date', required:true, core:true},
        {id:'minutes', label:'Отработанное время', type:'duration', required:true, core:true}
      ]},
      {id:'receipt', title:'Поступление', hint:'Укажи полученную сумму на руки, день поступления денег и месяц, за который они выплачены.', fields:[
        {id:'kind', label:'Вид выплаты', type:'select', options:payouts.map(item => ({id:item.id, label:item.name})), required:true, core:true},
        {id:'amount', label:'Сумма на руки, ₽', type:'money', required:true, core:true},
        {id:'date', label:'Дата поступления', type:'date', required:true, core:true},
        {id:'period', label:'Месяц, за который заплатили', type:'month', required:true, core:true}
      ]}
    ]
  };

  function salaryPeriodForDate(date) {
    const match = /^(\d{4})-(0[1-9]|1[0-2])-(05|20)$/.exec(date);
    if (!match) return null;
    const [, year, month, day] = match;
    if (day === '20') return {period:date.slice(0, 7), salaryHalf:'first'};
    const previous = month === '01'
      ? String(Number(year) - 1).padStart(4, '0') + '-12'
      : year + '-' + String(Number(month) - 1).padStart(2, '0');
    return {period:previous, salaryHalf:'second'};
  }

  function salaryPeriodLabel(period, salaryHalf) {
    if (!period || !['first', 'second'].includes(salaryHalf)) return '';
    const [year, month] = period.split('-').map(Number);
    const endOfMonth = new Date(0);
    endOfMonth.setUTCFullYear(year, month, 0);
    const lastDay = endOfMonth.getUTCDate();
    const dateSuffix = period.slice(5) + '.' + period.slice(0, 4);
    return salaryHalf === 'first' ? '1–15.' + dateSuffix : '16–' + lastDay + '.' + dateSuffix;
  }

  function readKopecks(text) {
    const normalized = String(text).trim().replace(/[ \u00a0\u202f]/g, '').replace(',', '.');
    if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(normalized)) return null;
    const [rubles, change = ''] = normalized.split('.');
    return Number(rubles) * 100 + Number(change.padEnd(2, '0'));
  }

  function baseMinutes(date, settings) {
    if (settings && date.slice(0, 7) < settings.hourlyStart) return 0;
    const weekday = new Date(date + 'T12:00Z').getUTCDay();
    return weekday >= 1 && weekday <= 5 ? (settings?.dailyMinutes ?? 720) : 0;
  }

  const scheduledMinutes = (date, settings, schedule) => schedule[date] ?? baseMinutes(date, settings);

  function summarize(period, today, settings, entries, schedule = {}) {
    const active = Boolean(settings && period >= settings.hourlyStart);
    const salary = active && period >= settings.salaryStart;
    const [year, month] = period.split('-').map(Number);
    const count = new Date(year, month, 0).getDate();
    const dates = Array.from({length:count}, (_, index) => period + '-' + String(index + 1).padStart(2, '0'));
    const shifts = entries.filter(entry => entry.form === 'hours' && entry.values.date?.slice(0, 7) === period);
    const recorded = new Set(shifts.map(entry => entry.values.date));
    const actual = shifts.reduce((sum, entry) => sum + entry.values.minutes, 0);
    let periodNorm = 0;
    let normToDate = 0;
    let revised = false;
    let plan = 0;
    let planToDate = 0;
    let forecast = actual;
    let missed = 0;
    for (const date of dates) {
      const base = baseMinutes(date, settings);
      const minutes = schedule[date] ?? base;
      revised ||= minutes !== base;
      periodNorm += base;
      plan += minutes;
      if (date <= today) {
        normToDate += base;
        planToDate += minutes;
      }
      if (!recorded.has(date)) {
        forecast += minutes;
        if (date <= today && minutes > 0) missed += 1;
      }
    }
    const oldPay = active ? Math.round(actual * settings.rate / 60) : 0;
    const threshold = salary ? settings.salary * 60 / settings.rate : 0;
    const receipts = entries.filter(entry => entry.form === 'receipt');
    const paid = receipts.filter(entry => entry.values.date?.slice(0, 7) === period);
    const attributed = receipts.filter(entry => entry.values.period === period);
    return {active, salary, actual, periodNorm, normToDate, plan, planToDate, revised, forecast, oldPay, threshold, missed, shifts, paid, attributed};
  }

  function difference(value, against) {
    if (value === 0) return against === 'план' ? 'Ровно по плану' : 'Ровно по норме';
    const target = against === 'план' ? 'плана' : 'нормы';
    return duration(Math.abs(value)) + (value > 0 ? ' сверх ' : ' до ') + target;
  }

  const sumReceipts = entries => entries.reduce((total, entry) => total + entry.values.amount, 0);

  function salaryComparison(salary, oldPay) {
    const difference = salary - oldPay;
    return difference === 0 ? 'Суммы равны' :
      `Оклад ${difference > 0 ? 'выше' : 'ниже'} на ${money(Math.abs(difference))}`;
  }

  function renderBlock(type, summary, settings, period, today) {
    const {active, salary, actual, periodNorm, normToDate, plan, planToDate, revised, forecast, oldPay, threshold, missed, shifts, paid, attributed} = summary;
    if (type === 'receipts') {
      return `<strong class="finance-value">${paid.length ? money(sumReceipts(paid)) : 'Поступлений нет'}</strong>
        <p class="muted">Получено в выбранном месяце</p>
        <dl class="finance-payouts">${payouts.map(payout => {
          const matching = paid.filter(entry => entry.values.kind === payout.id);
          return `<div><dt>${payout.name}<small class="muted">${payout.timing}</small></dt>
            <dd>${matching.length ? money(sumReceipts(matching)) : '—'}</dd></div>`;
        }).join('')}</dl>
        <p class="muted">Получено за этот месяц по периоду начисления: ${money(sumReceipts(attributed))}</p>`;
    }
    if (!active) return `<p class="muted">${settings ? 'Месяц до начала работы.' : 'Заполни настройки расчёта.'}</p>`;
    const currentPeriod = period === today.slice(0, 7);
    if (type === 'hours') {
      const differenceText = difference(actual - planToDate, revised ? 'план' : 'норма');
      return `<strong class="finance-value">${shifts.length ? duration(actual) + ' <small>из ' + duration(plan) + ' за месяц</small>' :
        `${duration(plan)} <small>${revised ? 'план' : 'норма'} за месяц</small>`}</strong>
        ${revised ? `<p class="muted">Норма 5/2 за месяц — ${duration(periodNorm)}.${
          shifts.length && planToDate !== normToDate ? ` По 5/2${currentPeriod ? ' на сегодня' : ''} — ${difference(actual - normToDate, 'норма').toLowerCase()}.` : ''}</p>` : ''}
        ${shifts.length ? `<span class="finance-tag">${currentPeriod ? 'На сегодня · ' : ''}${differenceText}</span>` :
          '<p class="muted">Часы ещё не внесены.</p>'}
        ${currentPeriod ? `<p class="muted">${revised ? 'План' : 'Норма'} на сегодня — ${duration(planToDate)}. Прогноз по графику — ${duration(forecast)}.</p>` : ''}
        ${missed ? `<p class="muted">Смен без отметки — ${missed}. ${currentPeriod ? 'В прогнозе учтена плановая длительность.' : 'Итог по часам предварительный.'}</p>` : ''}`;
    }
    if (!salary) {
      return `<strong class="finance-value">${shifts.length ? money(oldPay) : '—'}</strong>
        <p class="muted">По внесённым часам при ставке ${money(settings.rate)}/ч на руки.</p>`;
    }
    const thresholdLabel = Number.isInteger(threshold) ? duration(threshold) : '≈ ' + duration(Math.round(threshold));
    return `<strong class="finance-value">${money(settings.salary)} <small>оклад на руки</small></strong>
      <p class="muted">${shifts.length ? `По ${money(settings.rate)}/ч за ${duration(actual)}: ${money(oldPay)}.` : `Старая ставка: ${money(settings.rate)}/ч на руки. Сравнение появится после ввода часов.`}</p>
      ${shifts.length ? `<span class="finance-tag">${salaryComparison(settings.salary, oldPay)}</span>` : ''}
      <p class="finance-threshold">Часы для равенства сумм: <strong>${thresholdLabel}</strong>.</p>
      ${currentPeriod ? `<p class="muted">По прогнозу часов старая ставка дала бы ${money(Math.round(forecast * settings.rate / 60))}.</p>` : ''}`;
  }

  return {blockTypes, defaults, duration, money, readKopecks, baseMinutes, scheduledMinutes, summarize, sumReceipts, salaryComparison, salaryPeriodForDate, salaryPeriodLabel, renderBlock};
})();
