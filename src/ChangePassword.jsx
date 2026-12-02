import { useState } from 'react';

export default function ChangePassword({ onDone, onLogout }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) return setError('Новые пароли не совпадают.');
    if (newPassword.length < 10) return setError('Новый пароль должен содержать не менее 10 символов.');
    setBusy(true);
    try {
      const response = await fetch('/api/auth/change-password', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Не удалось изменить пароль.');
      onDone();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  return (
    <main className="app login-page">
      <section className="panel login-panel">
        <span className="eyebrow">ЗАЩИТА УЧЁТНОЙ ЗАПИСИ</span>
        <h2>Установи личный пароль</h2>
        <p className="muted">Для этой учётной записи выдан временный пароль. Перед продолжением замени его на свой.</p>
        <form className="login-form" onSubmit={submit}>
          <label>Временный пароль<input type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required /></label>
          <label>Новый пароль<input type="password" autoComplete="new-password" minLength={10} maxLength={128} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required /></label>
          <label>Повтори новый пароль<input type="password" autoComplete="new-password" minLength={10} maxLength={128} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required /></label>
          {error && <div className="alert error-box" role="alert">{error}</div>}
          <button className="primary-button" disabled={busy}>{busy ? 'Сохранение…' : 'Сохранить новый пароль'}</button>
          <button type="button" className="ghost" onClick={onLogout}>Выйти</button>
        </form>
      </section>
    </main>
  );
}
