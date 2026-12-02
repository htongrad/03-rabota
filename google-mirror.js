(() => {
  'use strict';

  const calendarEvents = id => 'https://www.googleapis.com/calendar/v3/calendars/' +
    encodeURIComponent(id) + '/events';
  const drive = 'https://www.googleapis.com/drive/v3/files';
  const upload = 'https://www.googleapis.com/upload/drive/v3/files';
  const label = '03-rabota';
  const json = (method, body) => ({
    method,
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify(body)
  });

  function calendarBody(event) {
    const nextDay = new Date(event.date + 'T00:00:00Z');
    nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    const dateTime = time => new Date(event.date + 'T' + time).toISOString();
    return {
      summary: event.title,
      description: event.body || '',
      start: event.allDay ? {date:event.date} : {dateTime:dateTime(event.start)},
      end: event.allDay ? {date:nextDay.toISOString().slice(0, 10)} : {dateTime:dateTime(event.end)},
      extendedProperties: {private:{panel:label}}
    };
  }

  function matchesCalendar(summary, expectedName) {
    return typeof summary === 'string' &&
      summary.trim().replace(/^03\s+/, '').toLocaleLowerCase('ru') === expectedName.toLocaleLowerCase('ru');
  }

  async function findCalendar(api, expectedName) {
    const matches = [];
    let pageToken;
    do {
      const query = new URLSearchParams({
        minAccessRole:'owner', maxResults:'250', showHidden:'true',
        fields:'nextPageToken,items(id,summary,primary)'
      });
      if (pageToken) query.set('pageToken', pageToken);
      const response = await api('https://www.googleapis.com/calendar/v3/users/me/calendarList?' + query);
      const page = await response.json();
      for (const item of page.items || []) {
        if (!item.primary && item.id && matchesCalendar(item.summary, expectedName)) matches.push(item);
      }
      pageToken = page.nextPageToken;
    } while (pageToken);
    if (matches.length !== 1) {
      throw new Error(matches.length ? 'Найдено несколько одноимённых календарей. Используйте ссылку подключения.' :
        'Google не нашёл календарь «' + expectedName + '» в подключённом аккаунте.');
    }
    return verifyCalendar(api, matches[0].id, expectedName);
  }

  async function verifyCalendar(api, id, expectedName) {
    if (!/^[^\s@]+@[^\s@]+$/.test(id)) throw new Error('Вставьте идентификатор календаря из настроек Google Календаря.');
    const response = await api(calendarEvents(id) + '?maxResults=1&fields=summary%2CaccessRole', {}, [404]);
    if (response.status === 404) throw new Error('Календарь с этим идентификатором недоступен.');
    const {summary, accessRole} = await response.json();
    if (!matchesCalendar(summary, expectedName) || accessRole !== 'owner') {
      throw new Error('Выберите собственный календарь «' + expectedName + '» в подключённом аккаунте.');
    }
    return {id, name:summary};
  }

  async function mirrorCalendar(api, events, state, save) {
    const calendar = calendarEvents(state.calendar.id);
    const current = new Map(events.map(item => [item.id, item]));
    for (const [id, tracked] of Object.entries(state.events)) {
      if (current.has(id)) continue;
      await api(calendar + '/' + tracked.googleId + '?sendUpdates=none', {method:'DELETE'}, [404, 410]);
      delete state.events[id];
      save();
    }
    for (const event of events) {
      // The local UUID gives retries the same Google-compatible ID.
      const googleId = 'l03' + event.id.replaceAll('-', '').toLowerCase();
      const body = calendarBody(event);
      const signature = JSON.stringify(body);
      const tracked = state.events[event.id];
      if (tracked?.signature === signature) continue;
      const itemUrl = calendar + '/' + googleId + '?sendUpdates=none';
      if (!tracked) {
        state.events[event.id] = {googleId};
        save();
      }
      let needsInsert = !tracked?.signature;
      if (!needsInsert) {
        const response = await api(itemUrl, json('PATCH', body), [404, 410]);
        needsInsert = response.status === 404 || response.status === 410;
      }
      if (needsInsert) {
        const response = await api(calendar + '?sendUpdates=none', json('POST', {id:googleId,...body}), [409]);
        if (response.status === 409) {
          await api(itemUrl, json('PATCH', {...body,status:'confirmed'}));
        }
      }
      state.events[event.id] = {googleId, signature};
      save();
    }
  }

  async function mirrorDrive(api, data, state, save) {
    const contents = {format:1,panel:label,events:data.events,notes:data.notes};
    if (data.sections) contents.sections = data.sections;
    const bytes = new TextEncoder().encode(JSON.stringify(contents));
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const signature = Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('');

    let pending = state.pendingBackup;
    if (!pending || pending.signature !== signature) {
      const response = await api(drive + '/generateIds?count=1&space=drive');
      const [id] = (await response.json()).ids;
      if (!id) throw new Error('Google Диск не выдал идентификатор файла.');
      pending = {id,createdAt:new Date().toISOString(),signature};
      state.pendingBackup = pending;
      save();
    }

    const filenameDate = pending.createdAt.replaceAll(':', '-');
    const snapshot = JSON.stringify({...contents,createdAt:pending.createdAt}, null, 2) + '\n';
    const metadata = {
      id:pending.id,
      name:label + '-' + filenameDate + '.json',
      mimeType:'application/json',
      parents:[state.folder.id]
    };
    const boundary = 'panel_' + crypto.randomUUID();
    // A conflict on the same generated ID means the previous upload succeeded.
    await api(upload + '?uploadType=multipart', {
      method:'POST',
      headers:{'Content-Type':'multipart/related; boundary=' + boundary},
      body:'--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' +
        JSON.stringify(metadata) + '\r\n--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' +
        snapshot + '\r\n--' + boundary + '--\r\n'
    }, [409]);
    delete state.pendingBackup;
    delete state.fileId;
    delete state.backupReady;
    save();
  }

  window.panelGoogleMirror = {findCalendar,verifyCalendar,mirrorCalendar,mirrorDrive};
})();
