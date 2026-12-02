(() => {
  'use strict';

  const settingsKey = 'paneli:03-rabota:google:v1';
  const dataKey = 'paneli:03-rabota:v1';
  const panelName = 'Работа';
  const sourceSettingsKey = 'paneli:01-lichnoe:google:v1';
  const credentialFields = ['clientId', 'project', 'apiKey'];
  const calendarListScope = 'https://www.googleapis.com/auth/calendar.calendarlist.readonly';
  const scopes = [
    'openid', 'email', 'https://www.googleapis.com/auth/calendar.events.owned',
    'https://www.googleapis.com/auth/drive.file'
  ];
  const dialog = document.querySelector('#google-dialog');
  const message = document.querySelector('#google-message');
  const settingsForm = document.querySelector('#google-form');
  const controls = settingsForm.elements;
  const connect = document.querySelector('#google-connect');
  const choose = document.querySelector('#google-folder');
  const run = document.querySelector('#google-run');
  const syncNow = document.querySelector('#sync-now');
  const disconnect = document.querySelector('#google-disconnect');
  let session, gis, pickerReady, libraries, busy = false, autoTimer;
  let hint = '';
  let damaged = false;

  function readSettings() {
    try {
      return JSON.parse(localStorage.getItem(settingsKey)) || {events:{}};
    } catch {
      damaged = true;
      return {events:{}};
    }
  }

  function store(settings) {
    localStorage.setItem(settingsKey, JSON.stringify(settings));
  }

  function inheritedSettings() {
    try {
      const source = JSON.parse(localStorage.getItem(sourceSettingsKey));
      if (!source || !credentialFields.every(field => source[field])) return {};
      return source;
    } catch {
      return {};
    }
  }

  function folderMatches(name) {
    return typeof name === 'string' &&
      name.trim().replace(/^03\s+/, '').toLocaleLowerCase('ru') === panelName.toLocaleLowerCase('ru');
  }

  function freshSession() {
    return session && session.expires > Date.now() + 15000;
  }

  function announce(text) {
    window.dispatchEvent(new CustomEvent('panel-sync-status', {detail:text}));
  }

  function paint() {
    syncNow.disabled = busy;
    syncNow.setAttribute('aria-busy', String(busy));
    const settings = readSettings();
    for (const name of ['clientId', 'project', 'apiKey']) {
      const field = controls.namedItem(name);
      field.readOnly = Boolean(settings.account);
    }
    const source = inheritedSettings();
    settingsForm.hidden = Boolean(settings.account || source.clientId);
    connect.textContent = 'Подключить Google и синхронизировать';
    document.querySelector('#google-flow').hidden = Boolean(settings.account);
    document.querySelector('#google-config-status').hidden = !source.clientId;
    const signedIn = freshSession();
    connect.disabled = damaged || busy || !gis || signedIn;
    choose.disabled = damaged || busy || !signedIn || !pickerReady || Boolean(settings.account);



    run.disabled = damaged || busy || !signedIn || !settings.folder || !settings.calendar;
    document.querySelector('#google-calendar-name').textContent =
      settings.calendar?.name || '03 ' + panelName.toLocaleUpperCase('ru');
    disconnect.hidden = !signedIn;
    disconnect.disabled = busy;
    document.querySelector('#google-account').textContent =
      session?.email || settings.email || 'Google не подключён';
    document.querySelector('#google-destination').textContent = settings.folder?.name || (settings.quickTarget ? '03 ' + panelName.toLocaleUpperCase('ru') : 'Папка не выбрана');
    document.querySelector('#google-last').textContent =
      settings.last ? new Date(settings.last).toLocaleString('ru') : 'Ещё не запускалась';
    message.textContent = damaged ? 'Настройки Google недоступны на этом устройстве.' : hint;
  }

  function report(text) {
    hint = text;
    paint();
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const timer = setTimeout(failed, 12000);
      function failed() {
        clearTimeout(timer);
        script.remove();
        reject(new Error('Google недоступен. Проверьте сеть и снова откройте настройки.'));
      }
      script.src = src;
      script.onload = () => { clearTimeout(timer); resolve(); };
      script.onerror = failed;
      document.head.append(script);
    });
  }

  async function prepareIdentity() {
    gis ||= loadScript('https://accounts.google.com/gsi/client').catch(() => { gis = null; });
    await gis;
    if (!window.google?.accounts?.oauth2) {
      gis = null;
      throw new Error('Вход Google недоступен. Проверьте сеть и повторите синхронизацию.');
    }
  }

  async function prepareLibraries() {
    try {
      await prepareIdentity();
      paint();
      if (!pickerReady) {
        await loadScript('https://apis.google.com/js/api.js');
        await new Promise((resolve, reject) => window.gapi.load('picker', {
          callback:resolve, onerror:reject, ontimeout:reject, timeout:12000
        }));
        pickerReady = Boolean(window.google?.picker);
      }
      paint();
    } catch (error) {
      report(error?.message || 'Выбор папки Google Диска недоступен. Попробуйте ещё раз.');
    }
  }

  async function request(url, options = {}, accepted = [], token = session?.token) {
    if (!token) throw new Error('Подключите Google снова.');
    const response = await fetch(url, {
      ...options,
      redirect:'error',
      headers:{...options.headers, Authorization:'Bearer ' + token},
      signal:AbortSignal.timeout(20000)
    });
    if (response.ok || accepted.includes(response.status)) return response;
    if (response.status === 401) {
      session = null;
      throw new Error('Сеанс Google закончился. Подключитесь снова.');
    }
    if (response.status === 403) throw new Error('Google отказал в доступе. Проверьте разрешения, подключённые API и доступ к папке.');
    throw new Error('Google вернул ошибку ' + response.status + '. Повторите синхронизацию.');
  }

  function openSettings() {
    const settings = readSettings();
    const source = inheritedSettings();
    const config = settings.clientId ? settings : source;
    for (const name of credentialFields) {
      controls.namedItem(name).value = config[name] || '';
    }

    paint();
    if (!dialog.open) dialog.showModal();
    libraries ||= prepareLibraries().finally(() => { libraries = undefined; });
  }

  document.addEventListener('click', event => {
    if (event.target.closest('[data-google-open]')) openSettings();
  });
  document.querySelector('#google-close').addEventListener('click', () => dialog.close());

  settingsForm.addEventListener('submit', event => {
    event.preventDefault();
    connect.click();
  });

  function connectGoogle(fromHeader = false) {
    if (busy || !window.google?.accounts?.oauth2) return;
    const settings = readSettings();
    const source = inheritedSettings();
    const sameProject = source.clientId && (!settings.clientId || settings.clientId === source.clientId);
    const expectedAccount = settings.account || (sameProject && source.account);
    const email = settings.email || (sameProject && source.email);
    const config = Object.fromEntries(credentialFields.map(
      key => [key, fromHeader ? settings[key] : controls.namedItem(key).value.trim()]
    ));
    if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(config.clientId) ||
        !/^\d+$/.test(config.project) || !/^[\w-]+$/.test(config.apiKey)) {
      hint = 'Укажите Client ID, номер проекта и API-ключ выбора папки.';
      message.textContent = hint;
      if (fromHeader) announce(hint);
      return;
    }
    if (config.clientId !== settings.clientId || config.project !== settings.project || config.apiKey !== settings.apiKey) {
      delete settings.folder;
      delete settings.calendar;

      session = null;
    }
    try {
      store({...settings,...config});
    } catch {
      report('Не удалось сохранить настройки Google в Chrome.');
      if (fromHeader) announce(hint);
      return;
    }
    busy = true;
    report('Вход в Google…');
    if (fromHeader) announce(hint);
    try {
      const client = window.google.accounts.oauth2.initTokenClient({
        client_id:config.clientId,
        scope:[...scopes, ...(!settings.quickTarget && !settings.calendar ? [calendarListScope] : [])].join(' '),
        include_granted_scopes:false,
        login_hint:email || undefined,
        callback:async response => {
          try {
            if (response.error || !response.access_token) throw new Error('Google не предоставил доступ. Попробуйте ещё раз.');
            if (!window.google.accounts.oauth2.hasGrantedAllScopes(response, ...scopes.slice(2))) {
              throw new Error('Для синхронизации нужны разрешения на Календарь и выбранные файлы Диска.');
            }
            const result = await request('https://openidconnect.googleapis.com/v1/userinfo', {}, [], response.access_token);
            const account = await result.json();
            if (!account.sub || !account.email) throw new Error('Google не подтвердил аккаунт.');
            const current = readSettings();
            if (expectedAccount && account.sub !== expectedAccount) {
              throw new Error('Выберите аккаунт, подключённый в «Личном»: ' + email);
            }
            if (current.folder && current.folder.account !== account.sub) delete current.folder;
            if (current.calendar && current.calendar.account !== account.sub) delete current.calendar;
            store(current);

            session = {token:response.access_token, expires:Date.now() + Number(response.expires_in) * 1000, account:account.sub, email:account.email};
            hint = current.folder && current.calendar ? 'Можно запустить синхронизацию.' :
              'Проверьте календарь и выберите папку на Диске.';
          } catch (error) {
            hint = error.message || 'Не удалось войти в Google.';
          } finally {
            busy = false;
            paint();
          }
          if (fromHeader) {
            if (freshSession()) await synchronize(false, true);
            else announce(hint);
          } else if (freshSession()) {
            await finishConnection(window.google.accounts.oauth2.hasGrantedAllScopes(response, calendarListScope));
          }
        },
        error_callback:() => {
          busy = false;
          report('Окно Google закрыто или заблокировано. Повторите вход в Chrome.');
          if (fromHeader) announce(hint);
        }
      });
      client.requestAccessToken({prompt:expectedAccount ? '' : 'select_account'});
    } catch {
      busy = false;
      report('Не удалось открыть окно Google.');
      if (fromHeader) announce(hint);
    }
  }

  connect.addEventListener('click', () => connectGoogle());
  disconnect.addEventListener('click', () => {
    session = null;
    report('Сеанс Google завершён.');
  });

  async function getFolder(id, acceptMissing = false) {
    const response = await request('https://www.googleapis.com/drive/v3/files/' +
      encodeURIComponent(id) + '?fields=id,name,mimeType,trashed,capabilities(canAddChildren)', {},
      acceptMissing ? [403, 404] : []);
    if (response.status === 403 || response.status === 404) return null;
    const folder = await response.json();
    if (folder.mimeType !== 'application/vnd.google-apps.folder' || folder.trashed ||
        !folder.capabilities?.canAddChildren || !folderMatches(folder.name)) {
      throw new Error('Выберите папку «' + panelName + '», в которой можно создавать файлы.');
    }
    return {id:folder.id, name:folder.name, account:session.account};
  }

  async function finishConnection(canFindCalendar) {
    const current = readSettings();
    if (current.account) {
      await synchronize();
      return;
    }
    busy = true;
    report('Проверяю календарь и папку…');
    try {
      if (!current.calendar) {
        const mirror = window.panelGoogleMirror;
        let calendar;
        if (current.quickTarget) {
          calendar = await mirror.verifyCalendar(request, current.quickTarget.calendar, panelName);
        } else {
          if (!canFindCalendar) throw new Error('Для поиска календаря разрешите Google доступ к списку календарей или откройте ссылку подключения.');
          calendar = await mirror.findCalendar(request, panelName);
        }
        current.calendar = {...calendar,account:session.account};
      }

      if (!current.folder && current.quickTarget) {
        const folder = await getFolder(current.quickTarget.folder, true);
        if (folder) current.folder = folder;
      }
      store(current);
      if (!current.folder) hint = 'Подтвердите доступ к папке «' + panelName + '» в окне Google.';
    } catch (error) {
      hint = error.message || 'Не удалось проверить календарь и папку.';
      return;
    } finally {
      busy = false;
      paint();
    }
    if (current.folder) {
      await synchronize();
    } else {
      await libraries;
      if (pickerReady && freshSession()) openPicker();
    }
  }

  function openPicker() {
    if (!freshSession() || busy || !pickerReady) return;
    const settings = readSettings();
    const picker = window.google.picker;
    try {
      const view = new picker.DocsView(picker.ViewId.FOLDERS)
        .setIncludeFolders(true).setSelectFolderEnabled(true);
      const selectedAccount = session.account;
      new picker.PickerBuilder()
        .setOAuthToken(session.token).setDeveloperKey(settings.apiKey)
        .setAppId(settings.project).setOrigin(location.origin).setLocale('ru')
        .addView(view)
        .setCallback(async result => {
          if (result.action !== picker.Action.PICKED && result.action !== picker.Action.CANCEL) return;
          if (!dialog.open) dialog.showModal();
          if (result.action === picker.Action.CANCEL) return;
          let selected = false;
          busy = true;
          report('Проверяю папку…');
          try {
            const id = result.docs?.[0]?.id;
            if (!id || session?.account !== selectedAccount) throw new Error('Выберите папку заново.');
            const current = readSettings();
            if (current.account) throw new Error('Папка уже закреплена в другом окне панели.');
            if (current.quickTarget && current.quickTarget.folder !== id) {
              throw new Error('Выберите папку «' + panelName + '», указанную для этого подключения.');
            }
            current.folder = await getFolder(id);
            store(current);
            selected = true;
            hint = current.calendar ? 'Папка выбрана. Запустите первую синхронизацию.' :
              'Папка выбрана. Проверьте календарь.';
          } catch (error) {
            hint = error.message || 'Не удалось выбрать папку.';
          } finally {
            busy = false;
            paint();
          }
          const current = readSettings();
          if (selected && current.calendar) await synchronize();
        }).build().setVisible(true);
      dialog.close();
    } catch {
      report('Google Диск не открыл выбор папки. Попробуйте в Chrome.');
    }
  }

  choose.addEventListener('click', openPicker);

  async function synchronize(automatic = false, fromHeader = false) {
    if (busy || !freshSession()) return;
    const token = session.token;
    busy = true;
    report('Синхронизация…');
    if (fromHeader) announce(hint);
    try {
      const work = async () => {
        if (!freshSession() || token !== session.token) throw new Error('Подключите Google снова.');
        const settings = readSettings();
        if (!settings.folder || settings.folder.account !== session.account ||
            settings.calendar?.account !== session.account ||
            (settings.account && settings.account !== session.account)) {
          throw new Error('Войдите в нужный аккаунт, проверьте календарь и выберите папку.');
        }
        // Read a fresh snapshot after taking the lock. Existing local entries are included.
        let raw;
        let data;
        let sections;
        do {
          raw = localStorage.getItem(dataKey);
          data = JSON.parse(raw) || {events:[],notes:[]};
          if (!Array.isArray(data.events) || !Array.isArray(data.notes)) {
            throw new Error('Не удалось прочитать локальные записи.');
          }
          sections = window.panelSections?.backupSnapshot() ?? null;
          if (sections) data.sections = JSON.parse(sections);
          settings.account = session.account;
          settings.email = session.email;
          const save = () => store(settings);
          save();
          const api = (url, opts, accepted) => request(url, opts, accepted, token);
          await window.panelGoogleMirror.mirrorCalendar(api, data.events, settings, save);
          await window.panelGoogleMirror.mirrorDrive(api, data, settings, save);
          settings.last = Date.now();
          save();
        } while (localStorage.getItem(dataKey) !== raw ||
          (window.panelSections?.backupSnapshot() ?? null) !== sections);
      };
      if (navigator.locks) await navigator.locks.request(settingsKey, work);
      else await work();
      hint = 'Календарь обновлён. На Диске сохранена новая копия.';
    } catch (error) {
      hint = error?.message ? 'Синхронизация прервана. ' + error.message : 'Синхронизация прервана. Повторите её.';
      if (automatic && !dialog.open) window.dispatchEvent(new CustomEvent('panel-google-error'));
    } finally {
      busy = false;
      paint();
      if (fromHeader) announce(hint);
    }
  }

  syncNow.addEventListener('click', async () => {
    if (busy) return;
    if (!navigator.onLine) {
      announce('Нет сети. Подключитесь к интернету и повторите синхронизацию.');
      return;
    }
    const settings = readSettings();
    if (freshSession() && settings.folder && settings.calendar) {
      await synchronize(false, true);
      return;
    }
    if (!settings.account || !settings.folder || !settings.calendar) {
      announce('Сначала подключите Google. Настройки Google находятся внизу «Обзора».');
      return;
    }
    if (!window.google?.accounts?.oauth2) {
      busy = true;
      report('Загрузка входа Google…');
      announce(hint);
      try {
        await prepareIdentity();
      } catch (error) {
        announce(error.message);
        return;
      } finally {
        busy = false;
        paint();
      }
    }
    connectGoogle(true);
  });

  if (readSettings().account) prepareIdentity().catch(() => {});

  run.addEventListener('click', () => synchronize());
  function schedule() {
    if (!readSettings().account || !freshSession() || !navigator.onLine) return;
    clearTimeout(autoTimer);
    autoTimer = setTimeout(() => synchronize(true), 500);
  }
  window.addEventListener('panel-data-changed', schedule);
  window.addEventListener('online', schedule);

  function acceptSetupLink() {
    const params = new URLSearchParams(location.hash.slice(1));
    if (params.get('google-setup') !== '03') return;
    const calendar = params.get('calendar') || '';
    const folder = params.get('folder') || '';
    history.replaceState(null, '', location.pathname + location.search + '#overview');
    const settings = readSettings();
    if (!settings.account && /^[^\s@]+@[^\s@]+$/.test(calendar) && /^[\w-]+$/.test(folder)) {
      try {
        if (settings.calendar?.id !== calendar) delete settings.calendar;
        if (settings.folder?.id !== folder) delete settings.folder;
        settings.quickTarget = {calendar,folder};
        store(settings);
      } catch {
        hint = 'Не удалось сохранить адреса календаря и папки.';
      }
    }
    openSettings();
  }

  window.addEventListener('hashchange', acceptSetupLink);
  acceptSetupLink();
})();
