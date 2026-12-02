import { useCallback, useEffect, useRef, useState } from 'react';
import { STORAGE_KEY, initialDb, allUsers, ROLE_LABEL, APP_VERSION, normalizeDb as fillDefaults } from './data.js';
import { Icon } from './ui.jsx';
import Login from './Login.jsx';
import JournalTab from './Journal.jsx';
import Attendance from './Attendance.jsx';
import Schedule from './Schedule.jsx';
import Substitutions from './Substitutions.jsx';
import Calendar from './Calendar.jsx';
import Announcements from './Announcements.jsx';
import Comments from './Comments.jsx';
import Notifications from './Notifications.jsx';
import Analytics from './Analytics.jsx';
import Reports from './Reports.jsx';
import Excel from './Excel.jsx';
import YearEnd from './YearEnd.jsx';
import Parents from './Parents.jsx';
import Settings from './Settings.jsx';
import Staff from './Staff.jsx';
import StudentDiary from './StudentDiary.jsx';
import Students from './Students.jsx';
import Accounts from './Accounts.jsx';
import ChangePassword from './ChangePassword.jsx';
import History from './History.jsx';
import Audit from './Audit.jsx';
import Backups from './Backups.jsx';
import LessonPage from './LessonPage.jsx';

// Меню по ролям: [id страницы, название, значок]. Права дополнительно проверяет сервер.
const NAV = {
  director: [
    ['Обзор', [['summary', 'Аналитика', 'summary'], ['journals', 'Журналы', 'journals'], ['attendance', 'Посещаемость', 'attendance']]],
    ['Школа', [['schedule', 'Расписание', 'schedule'], ['substitutions', 'Замены', 'substitutions'], ['calendar', 'Календарь', 'calendar'], ['announcements', 'Объявления', 'announcements']]],
    ['Люди', [['staff', 'Сотрудники', 'staff'], ['students', 'Ученики', 'students'], ['parents', 'Родители', 'parents'], ['accounts', 'Учётные записи', 'accounts']]],
    ['Учёба', [['history', 'История оценок', 'history'], ['reports', 'Печать табелей', 'reports'], ['excel', 'Excel', 'excel'], ['yearend', 'Конец учебного года', 'yearend']]],
    ['Система', [['audit', 'Журнал действий', 'audit'], ['backups', 'Резервные копии', 'backups'], ['settings', 'Настройки', 'settings']]],
  ],
  deputy: [
    ['Обзор', [['summary', 'Аналитика', 'summary'], ['journals', 'Журналы', 'journals'], ['attendance', 'Посещаемость', 'attendance']]],
    ['Школа', [['schedule', 'Расписание', 'schedule'], ['substitutions', 'Замены', 'substitutions'], ['calendar', 'Календарь', 'calendar'], ['announcements', 'Объявления', 'announcements'], ['load', 'Нагрузка учителей', 'load']]],
    ['Учёба', [['history', 'История оценок', 'history'], ['reports', 'Печать табелей', 'reports'], ['excel', 'Excel', 'excel']]],
  ],
  teacher: [
    ['Работа', [['journals', 'Журнал', 'journals'], ['attendance', 'Посещаемость', 'attendance'], ['comments', 'Замечания', 'comments'], ['summary', 'Аналитика', 'summary'], ['history', 'История оценок', 'history']]],
    ['Школа', [['schedule', 'Расписание', 'schedule'], ['calendar', 'Календарь', 'calendar'], ['announcements', 'Объявления', 'announcements'], ['reports', 'Печать табелей', 'reports']]],
  ],
  student: [
    ['Учёба', [['diary', 'Дневник', 'diary'], ['summary', 'Графики', 'summary'], ['schedule', 'Расписание', 'schedule'], ['reports', 'Табель', 'reports']]],
    ['Школа', [['comments', 'Сообщения', 'comments'], ['calendar', 'Календарь', 'calendar'], ['announcements', 'Объявления', 'announcements']]],
  ],
  parent: [
    ['Мои дети', [['diary', 'Дневник', 'diary'], ['summary', 'Графики', 'summary'], ['schedule', 'Расписание', 'schedule'], ['reports', 'Табель', 'reports']]],
    ['Школа', [['comments', 'Сообщения', 'comments'], ['calendar', 'Календарь', 'calendar'], ['announcements', 'Объявления', 'announcements']]],
  ],
};

async function api(url, options = {}) {
  const response = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Ошибка запроса.');
  return data;
}

function normalizeDb(value) {
  const fresh = initialDb();
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fresh;
  return {
    ...fresh,
    ...value,
    staff: Array.isArray(value.staff) ? value.staff : fresh.staff,
    classes: value.classes && typeof value.classes === 'object' && !Array.isArray(value.classes) ? value.classes : fresh.classes,
    assignments: Array.isArray(value.assignments) ? value.assignments : fresh.assignments,
    schedule: value.schedule && typeof value.schedule === 'object' && !Array.isArray(value.schedule) ? value.schedule : fresh.schedule,
    journal: value.journal && typeof value.journal === 'object' && !Array.isArray(value.journal) ? value.journal : fresh.journal,
  };
}

function normalizeLocal(value) {
  return fillDefaults(normalizeDb(value));
}

export default function App() {
  const [boot, setBoot] = useState({ loading: true, needsFirstAdmin: false, error: '' });
  const [auth, setAuth] = useState(null);
  const [db, setDb] = useState(null);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState('');
  const [saveStatus, setSaveStatus] = useState('');
  const [conflict, setConflict] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [navOpen, setNavOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [versionWarning, setVersionWarning] = useState('');
  const [theme, setTheme] = useState(() => localStorage.getItem('sj-theme') || 'auto');
  const [selectedLesson, setSelectedLesson] = useState(null);
  const [selectedDate, setSelectedDate] = useState(null);
  const reasonRef = useRef('');
  const versionRef = useRef(0);
  const skipSaveRef = useRef(false);
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const saveTimerRef = useRef(null);
  const dbRef = useRef(null);
  const conflictRef = useRef(false);
  dbRef.current = db;

  // Тема оформления сохраняется в браузере пользователя
  useEffect(() => {
    if (theme === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem('sj-theme', theme); } catch {}
  }, [theme]);
  const toggleTheme = () => {
    const dark = theme === 'dark' || (theme === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    setTheme(dark ? 'light' : 'dark');
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const setup = await api('/api/setup');
        if (!active) return;
        if (setup.needsFirstAdmin) {
          setBoot({ loading: false, needsFirstAdmin: true, error: '' });
          return;
        }
        try {
          const me = await api('/api/me');
          if (active) setAuth(me.user);
        } catch (error) {
          if (error.message !== 'Сначала войдите в систему.' && error.message !== 'Сессия завершилась. Войдите снова.') {
            if (active) setBoot({ loading: false, needsFirstAdmin: false, error: error.message });
            return;
          }
        }
        if (active) setBoot({ loading: false, needsFirstAdmin: false, error: '' });
      } catch (error) {
        if (active) setBoot({ loading: false, needsFirstAdmin: false, error: error.message });
      }
    })();
    return () => { active = false; };
  }, []);

  const handleAuthenticated = useCallback((user) => {
    setBoot({ loading: false, needsFirstAdmin: false, error: '' });
    setAuth(user);
    setTab('');
  }, []);

  useEffect(() => {
    if (!auth) return undefined;
    let active = true;
    setReady(false);
    setDb(null);
    setLoadError('');
    (async () => {
      try {
        let remote = await api('/api/state');
        if (!remote.state) {
          const legacyRaw = localStorage.getItem(STORAGE_KEY);
          let candidate = initialDb();
          if (legacyRaw) {
            try {
              candidate = normalizeLocal(JSON.parse(legacyRaw));
              if (!localStorage.getItem(`${STORAGE_KEY}-auto-backup`)) {
                localStorage.setItem(`${STORAGE_KEY}-auto-backup`, legacyRaw);
              }
            } catch {
              throw new Error('Старое сохранение найдено, но его не удалось прочитать. Оно оставлено без изменений; проверь резервную копию браузера.');
            }
          }
          try {
            remote = await api('/api/state/import', { method: 'POST', body: JSON.stringify({ state: candidate }) });
          } catch (error) {
            if (error.message.includes('уже есть сохранение')) remote = await api('/api/state');
            else throw error;
          }
        }
        if (!active) return;
        skipSaveRef.current = true;
        dirtyRef.current = false;
        versionRef.current = remote.version;
        setDb(normalizeLocal(remote.state));
        setReady(true);
        setSaveStatus('Данные загружены с сервера');
      } catch (error) {
        if (active) setLoadError(error.message);
      }
    })();
    return () => { active = false; };
  }, [auth]);

  const update = useCallback((fn, meta) => {
    if (meta?.reason) reasonRef.current = meta.reason;
    dirtyRef.current = true;
    setSaveStatus('Есть несохранённые изменения');
    setDb((current) => {
      if (!current) return current;
      const copy = structuredClone(current);
      fn(copy);
      return copy;
    });
  }, []);

  useEffect(() => {
    if (!ready || !db || !auth) return undefined;
    if (skipSaveRef.current) {
      skipSaveRef.current = false;
      return undefined;
    }
    clearTimeout(saveTimerRef.current);
    dirtyRef.current = true;
    setSaveStatus('Сохранение…');

    const saveLatest = async () => {
      if (conflictRef.current || !dirtyRef.current) return;
      if (savingRef.current) {
        saveTimerRef.current = setTimeout(saveLatest, 250);
        return;
      }
      savingRef.current = true;
      const source = dbRef.current;
      const snapshot = structuredClone(source);
      try {
        const result = await api('/api/state', {
          method: 'PUT',
          body: JSON.stringify({ state: snapshot, expectedVersion: versionRef.current, reason: reasonRef.current || undefined }),
        });
        versionRef.current = result.version;
        reasonRef.current = '';
        if (dbRef.current === source) {
          dirtyRef.current = false;
          setLoadError('');
          setSaveStatus('Сохранено на сервере');
        } else {
          dirtyRef.current = true;
          setSaveStatus('Сохраняются последние изменения…');
        }
      } catch (error) {
        dirtyRef.current = false;
        if (error.message.includes('изменились на другом устройстве') || error.message.includes('успели измениться')) {
          conflictRef.current = true;
          setConflict(true);
          setSaveStatus('Конфликт сохранений');
        } else {
          setSaveStatus('Ошибка сохранения');
          setLoadError(error.message);
        }
      } finally {
        savingRef.current = false;
        if (dirtyRef.current && !conflictRef.current) {
          clearTimeout(saveTimerRef.current);
          saveTimerRef.current = setTimeout(saveLatest, 250);
        }
      }
    };

    saveTimerRef.current = setTimeout(saveLatest, 550);
    return () => clearTimeout(saveTimerRef.current);
  }, [db, ready, auth]);

  // Если сервер не перезапущен после обновления, показываем понятное предупреждение
  useEffect(() => {
    if (!auth) return;
    api('/api/health').then((h) => {
      if (h.version !== APP_VERSION) setVersionWarning(`Сервер работает на версии ${h.version || 'старой'}, а страница на ${APP_VERSION}. Закройте окно сервера и запустите его заново.`);
    }).catch(() => {});
  }, [auth]);

  useEffect(() => {
    if (!ready || !auth) return undefined;
    const load = () => api('/api/notifications?unread=1&limit=1').then((d) => setUnread(d.unread)).catch(() => {});
    load();
    const timer = setInterval(load, 20000);
    return () => clearInterval(timer);
  }, [ready, auth]);

  // Другие устройства видят изменения после короткого опроса сервера.
  useEffect(() => {
    if (!ready || !auth) return undefined;
    const timer = setInterval(async () => {
      if (dirtyRef.current || savingRef.current || conflict) return;
      try {
        const remote = await api('/api/state');
        if (remote.state && remote.version > versionRef.current) {
          versionRef.current = remote.version;
          skipSaveRef.current = true;
          setDb(normalizeLocal(remote.state));
          setSaveStatus('Получены изменения с сервера');
        }
      } catch (error) {
        if (error.message === 'Сначала войдите в систему.' || error.message === 'Сессия завершилась. Войдите снова.') {
          setAuth(null);
          setDb(null);
          setReady(false);
        }
        // Кратковременный обрыв сети не должен очищать данные на экране.
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [ready, auth, conflict]);

  const logout = async () => {
    try { await api('/api/auth/logout', { method: 'POST' }); } catch {}
    setAuth(null);
    setDb(null);
    setReady(false);
    conflictRef.current = false;
    setConflict(false);
    setLoadError('');
    setSaveStatus('');
  };

  const reloadLatest = async () => {
    try {
      const remote = await api('/api/state');
      skipSaveRef.current = true;
      dirtyRef.current = false;
      versionRef.current = remote.version;
      setDb(normalizeLocal(remote.state));
      conflictRef.current = false;
      setConflict(false);
      setLoadError('');
      setSaveStatus('Загружена последняя версия');
    } catch (error) { setLoadError(error.message); }
  };

  if (boot.loading) return <main className="app loading-page"><div className="spinner"/><p>Подключение к серверу журнала…</p></main>;
  if (!auth) return <Login needsFirstAdmin={boot.needsFirstAdmin} onAuthenticated={handleAuthenticated} serverError={boot.error} />;
  if (auth.mustChangePassword) return <ChangePassword onDone={() => setAuth((current) => ({ ...current, mustChangePassword: false }))} onLogout={logout} />;
  if (loadError && !db) return <main className="app"><section className="panel"><h2>Не удалось загрузить данные</h2><p className="error">{loadError}</p><button onClick={() => window.location.reload()}>Повторить</button><button className="ghost" onClick={logout}>Выйти</button></section></main>;
  if (!ready || !db) return <main className="app loading-page"><div className="spinner"/><p>Загрузка журнала из SQL Server…</p></main>;

  const user = allUsers(db).find((person) => String(person.id) === String(auth.id));
  if (!user) return <main className="app"><section className="panel"><h2>Профиль не найден</h2><p className="error">Учётная запись привязана к профилю, которого нет в сохранении журнала. Обратись к директору.</p><button onClick={logout}>Выйти</button></section></main>;
  const groups = NAV[user.role] || [];
  const tabIds = groups.flatMap(([, items]) => items.map(([id]) => id)).concat('notifications', 'lesson');
  const active = tabIds.includes(tab) ? tab : tabIds[0];
  const isEditor = user.role === 'director' || user.role === 'deputy';
  const props = { db, update, user };
  const go = (id) => { setTab(id); setNavOpen(false); window.scrollTo?.(0, 0); };
  const title = active === 'notifications' ? 'Уведомления' : active === 'lesson' ? 'Урок' : groups.flatMap(([, items]) => items).find(([id]) => id === active)?.[1];

  return (
    <div className={`shell${navOpen ? ' nav-open' : ''}`}>
      <aside className="sidebar" aria-label="Меню">
        <div className="brand"><span className="brand-mark">Ж</span><div><b>Электронный журнал</b><small>{db.school?.name || 'Школа'}</small></div></div>
        <nav>
          {groups.map(([group, items]) => (
            <div key={group} className="nav-group">
              <div className="nav-title">{group}</div>
              {items.map(([id, label, icon]) => (
                <button key={id} type="button" className={active === id ? 'nav-item on' : 'nav-item'} onClick={() => go(id)}><Icon name={icon} />{label}</button>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot"><span className={`save-dot ${saveStatus.includes('Ошибка') || conflict ? 'bad' : ''}`} />{saveStatus || 'Подключено к серверу'}<small>Версия {APP_VERSION}</small></div>
      </aside>
      {navOpen && <div className="scrim" onClick={() => setNavOpen(false)} />}

      <div className="main">
        <header className="topbar">
          <button type="button" className="icon-btn menu-btn" onClick={() => setNavOpen(true)} aria-label="Открыть меню"><Icon name="menu" /></button>
          <h1>{title}</h1>
          <div className="top-actions">
            <button type="button" className="icon-btn" onClick={toggleTheme} aria-label="Сменить тему оформления" title="Светлая или тёмная тема"><Icon name={theme === 'dark' ? 'sun' : 'moon'} /></button>
            <button type="button" className="icon-btn bell" onClick={() => go('notifications')} aria-label={`Уведомления, непрочитанных: ${unread}`}><Icon name="notifications" />{unread > 0 && <span className="bell-count">{unread > 99 ? '99+' : unread}</span>}</button>
            <div className="user-chip"><span className="avatar">{user.name.trim()[0]}</span><span className="user-meta"><b>{user.name}</b><small>{ROLE_LABEL[user.role]}</small></span></div>
            <button type="button" className="ghost" onClick={logout}>Выйти</button>
          </div>
        </header>

        <main className="content">
          {versionWarning && <div className="alert warning-box">{versionWarning}</div>}
          {conflict && <div className="alert warning-box"><div><strong>Сохранение изменилось на другом устройстве.</strong><p>Чтобы не затереть чужие изменения, автоматическая запись остановлена. Загрузи свежую версию и повтори своё действие.</p></div><button onClick={reloadLatest}>Загрузить последнюю версию</button></div>}
          {loadError && <div className="alert error-box">{loadError}</div>}

          {active === 'summary' && <Analytics {...props} />}
          {active === 'journals' && <JournalTab {...props} />}
          {active === 'attendance' && <Attendance {...props} />}
          {active === 'comments' && <Comments {...props} />}
          {active === 'schedule' && <Schedule {...props} editable={isEditor} onLessonClick={(lesson, date) => { setSelectedLesson(lesson); setSelectedDate(date); go('lesson'); }} />}
          {active === 'substitutions' && <Substitutions {...props} />}
          {active === 'calendar' && <Calendar {...props} editable={isEditor} />}
          {active === 'announcements' && <Announcements {...props} editable={isEditor} />}
          {active === 'notifications' && <Notifications onNavigate={go} onChanged={setUnread} />}
          {active === 'diary' && <StudentDiary db={db} user={user} />}
          {active === 'reports' && <Reports db={db} />}
          {active === 'excel' && <Excel db={db} update={update} canImport={user.role === 'director'} />}
          {active === 'staff' && <Staff db={db} update={update} mode="staff" />}
          {active === 'load' && <Staff db={db} update={update} mode="load" />}
          {active === 'students' && <Students db={db} update={update} />}
          {active === 'parents' && <Parents db={db} update={update} />}
          {active === 'accounts' && <Accounts db={db} />}
          {active === 'yearend' && <YearEnd db={db} reload={reloadLatest} />}
          {active === 'history' && <History db={db} user={user} />}
          {active === 'audit' && <Audit />}
          {active === 'backups' && <Backups />}
          {active === 'settings' && <Settings db={db} update={update} />}
          {active === 'lesson' && selectedLesson && selectedDate && (
            <LessonPage
              {...props}
              lesson={selectedLesson}
              date={selectedDate}
              onBack={() => { setTab('schedule'); setSelectedLesson(null); setSelectedDate(null); }}
            />
          )}
        </main>
      </div>
    </div>
  );
}
