import { useEffect, useState } from 'react';

async function postJson(url, body) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Не удалось выполнить запрос.');
  return data;
}

export default function Login({ needsFirstAdmin, onAuthenticated, serverError }) {
  const [login, setLogin] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(serverError || '');

  useEffect(() => setError(serverError || ''), [serverError]);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const endpoint = needsFirstAdmin ? '/api/setup/first-admin' : '/api/auth/login';
      const payload = needsFirstAdmin
        ? { login, displayName, password }
        : { login, password };
      const data = await postJson(endpoint, payload);
      onAuthenticated(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="app login-page">
      <div className="login-brand">
        <div className="brand-mark">Ш</div>
        <div><h1>Электронный журнал</h1><p className="muted">Локальная школьная система</p></div>
      </div>
      <section className="panel login-panel">
        <span className="eyebrow">ДОСТУП В СИСТЕМУ</span>
        <h2>{needsFirstAdmin ? 'Создание учётной записи директора' : 'Вход в электронный журнал'}</h2>
        <p className="muted">
          {needsFirstAdmin
            ? 'Это первый запуск серверной версии. Создай главную учётную запись. Она сможет создавать учётные записи сотрудников и учеников.'
            : 'Введи логин и пароль, которые выдал администратор журнала.'}
        </p>
        <form className="login-form" onSubmit={submit}>
          <label>Логин
            <input autoComplete="username" value={login} onChange={(e) => setLogin(e.target.value)} minLength={3} maxLength={32} required placeholder="Например, director" />
          </label>
          {needsFirstAdmin && <label>Имя директора
            <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={200} required placeholder="Фамилия Имя Отчество" />
          </label>}
          <label>Пароль
            <input type="password" autoComplete={needsFirstAdmin ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} minLength={10} maxLength={128} required placeholder="Не менее 10 символов" />
          </label>
          {needsFirstAdmin && <p className="field-hint">Пароль хранится на сервере только в виде криптографического хеша.</p>}
          {error && <div className="alert error-box" role="alert">{error}</div>}
          <button className="primary-button" disabled={busy}>{busy ? 'Проверка…' : needsFirstAdmin ? 'Создать администратора' : 'Войти'}</button>
        </form>
      </section>
      <p className="login-foot muted"><span className="secure-dot"/> Сервер доступен только в локальной сети. Данные находятся на компьютере администратора.</p>
    </main>
  );
}
