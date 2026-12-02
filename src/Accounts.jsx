import { useEffect, useMemo, useState } from 'react';
import { allUsers, ROLE_LABEL } from './data.js';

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

export default function Accounts({ db }) {
  const [accounts, setAccounts] = useState([]);
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [legacyId, setLegacyId] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetId, setResetId] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const loadAccounts = async () => {
    const data = await api('/api/admin/users');
    setAccounts(data.users || []);
  };

  useEffect(() => {
    loadAccounts().catch((err) => setError(err.message));
  }, []);

  const linkedIds = new Set(accounts.map((account) => account.LegacyKey));
  const availablePeople = useMemo(() => allUsers(db).filter((person) => !linkedIds.has(String(person.id))), [db, accounts]);
  const roleName = (person) => ROLE_LABEL[person.role] || person.role;

  const createAccount = async (event) => {
    event.preventDefault();
    setMessage(''); setError(''); setBusy(true);
    try {
      await api('/api/admin/users', { method: 'POST', body: JSON.stringify({ login, password, legacyId }) });
      setLogin(''); setPassword(''); setLegacyId('');
      setMessage('Учётная запись создана. Передай пользователю его логин и временный пароль безопасным способом.');
      await loadAccounts();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  const resetPassword = async (event) => {
    event.preventDefault();
    setMessage(''); setError(''); setBusy(true);
    try {
      await api(`/api/admin/users/${resetId}/password`, { method: 'PATCH', body: JSON.stringify({ password: newPassword }) });
      setNewPassword(''); setMessage('Пароль изменён. Пользователю нужно сообщить новый пароль.');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  const toggleActive = async (account) => {
    setMessage(''); setError('');
    try {
      await api(`/api/admin/users/${account.UserId}/status`, { method: 'PATCH', body: JSON.stringify({ active: !account.IsActive }) });
      await loadAccounts();
    } catch (err) { setError(err.message); }
  };

  return (
    <>
      <div className="section-head"><div><h2>Учётные записи</h2><p className="muted">Здесь создаются логины и пароли. Пароли не показываются после создания и не хранятся в открытом виде.</p></div><span className="counter">{accounts.length} записей</span></div>
      <section className="panel">
        <h3>Создать учётную запись</h3>
        {!availablePeople.length && <p className="muted">Сначала добавь сотрудника или ученика в соответствующий раздел либо проверь, не созданы ли уже для всех профилей учётные записи.</p>}
        <form className="account-form" onSubmit={createAccount}>
          <label>Профиль пользователя
            <select value={legacyId} onChange={(e) => setLegacyId(e.target.value)} required>
              <option value="">Выбери человека</option>
              {availablePeople.map((person) => <option key={person.id} value={person.id}>{person.name} — {roleName(person)}{person.cls ? `, ${person.cls}` : ''}</option>)}
            </select>
          </label>
          <label>Логин
            <input value={login} onChange={(e) => setLogin(e.target.value)} minLength={3} maxLength={32} pattern="[A-Za-z0-9._-]+" placeholder="Например, ivanov" required />
          </label>
          <label>Временный пароль
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={10} maxLength={128} autoComplete="new-password" placeholder="Минимум 10 символов" required />
          </label>
          <button disabled={busy || !availablePeople.length}>{busy ? 'Сохранение…' : 'Создать аккаунт'}</button>
        </form>
      </section>

      <section className="panel">
        <h3>Учётные записи школы</h3>
        <div className="sheet flush-sheet">
          <table>
            <thead><tr><th className="name-col">Пользователь</th><th>Логин</th><th>Роль</th><th>Состояние</th><th>Действие</th></tr></thead>
            <tbody>
              {accounts.map((account) => (
                <tr key={account.UserId}>
                  <td className="name-col">{account.DisplayName}</td>
                  <td>{account.Login}</td>
                  <td>{ROLE_LABEL[account.Role] || account.Role}</td>
                  <td><span className={`status-tag ${account.IsActive ? 'active' : 'inactive'}`}>{account.IsActive ? 'Активна' : 'Отключена'}</span></td>
                  <td><button type="button" className="ghost" onClick={() => toggleActive(account)}>{account.IsActive ? 'Отключить' : 'Включить'}</button></td>
                </tr>
              ))}
              {!accounts.length && <tr><td colSpan={5} className="empty">Учётных записей пока нет.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel">
        <h3>Сбросить пароль</h3>
        <form className="account-form" onSubmit={resetPassword}>
          <label>Пользователь
            <select value={resetId} onChange={(e) => setResetId(e.target.value)} required>
              <option value="">Выбери аккаунт</option>
              {accounts.map((account) => <option key={account.UserId} value={account.UserId}>{account.DisplayName} ({account.Login})</option>)}
            </select>
          </label>
          <label>Новый пароль
            <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} minLength={10} maxLength={128} autoComplete="new-password" required />
          </label>
          <button disabled={busy || !accounts.length}>Сменить пароль</button>
        </form>
      </section>
      {message && <div className="alert success-box">{message}</div>}
      {error && <div className="alert error-box" role="alert">{error}</div>}
    </>
  );
}
