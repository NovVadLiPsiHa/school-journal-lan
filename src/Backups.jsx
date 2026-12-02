import { useCallback, useEffect, useState } from 'react';
import { api, fmtDateTime } from './api.js';

const size = (n) => (n == null ? '—' : n > 1048576 ? `${(n / 1048576).toFixed(1)} МБ` : `${Math.ceil(n / 1024)} КБ`);

export default function Backups() {
  const [rows, setRows] = useState([]);
  const [folder, setFolder] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await api('/api/admin/backups');
      setRows(data.rows);
      setFolder(data.folder);
    } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const create = async (e) => {
    e.preventDefault();
    setBusy('create'); setError(''); setMessage('');
    try {
      await api('/api/admin/backups', { method: 'POST', body: JSON.stringify({ reason }) });
      setReason('');
      setMessage('Резервная копия создана и проверена.');
    } catch (err) { setError(err.message); }
    setBusy('');
    load();
  };

  const verify = async (id) => {
    setBusy(`v${id}`); setError(''); setMessage('');
    try {
      const r = await api(`/api/admin/backups/${id}/verify`, { method: 'POST' });
      if (r.ok) setMessage('Проверка пройдена: файл читается, контрольные суммы совпадают.');
      else setError(`Проверка не пройдена: ${r.error}`);
    } catch (err) { setError(err.message); }
    setBusy('');
    load();
  };

  return (
    <>
      <div className="section-head">
        <div>
          <h2>Резервные копии</h2>
          <p className="muted">Полные копии базы SchoolJournal. Копия также создаётся автоматически перед обновлением структуры базы.</p>
        </div>
      </div>
      <form className="inline panel" onSubmit={create}>
        <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="Причина (необязательно)" />
        <button disabled={busy === 'create'}>{busy === 'create' ? 'Создаю…' : 'Создать резервную копию'}</button>
      </form>
      {message && <div className="alert ok-box">{message}</div>}
      {error && <div className="alert error-box">{error}</div>}
      <div className="sheet">
        <table>
          <thead><tr><th>Создана</th><th>Кем</th><th>Причина</th><th>Размер</th><th>Проверка</th><th>Файл</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.BackupId}>
                <td className="nowrap">{fmtDateTime(r.CreatedAt)}</td>
                <td>{r.CreatedByName || '—'}</td>
                <td className="muted">{r.Reason || ''}</td>
                <td>{size(r.SizeBytes)}</td>
                <td>
                  {r.Verified ? <span className="badge ok">Пройдена</span> : <span className="badge error" title={r.VerifyError || ''}>Не пройдена</span>}
                  {r.VerifiedAt && <div className="muted small">{fmtDateTime(r.VerifiedAt)}</div>}
                </td>
                <td className="small">{r.FileExists ? r.FileName : <span className="error">Файл не найден</span>}</td>
                <td className="actions">
                  <button className="ghost" disabled={!r.FileExists || busy === `v${r.BackupId}`} onClick={() => verify(r.BackupId)}>Проверить</button>
                  {r.FileExists && <a className="link-button" href={`/api/admin/backups/${r.BackupId}/download`}>Скачать</a>}
                </td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={7} className="empty">Копий пока нет.</td></tr>}
          </tbody>
        </table>
      </div>
      <section className="panel">
        <h3>Как восстановить базу</h3>
        <p className="muted">Автоматическое восстановление из браузера пока не включено: оно перезаписывает рабочую базу, и ошибка здесь стоила бы всех данных. Безопасный порядок вручную:</p>
        <ol>
          <li>Остановите сервер (закройте окно с <code>npm run dev</code>).</li>
          <li>Сначала создайте свежую копию текущей базы, чтобы можно было вернуться.</li>
          <li>В SQL Server Management Studio подключитесь к <code>(localdb)\MSSQLLocalDB</code>, нажмите правой кнопкой на базе SchoolJournal, затем «Tasks», «Restore», «Database».</li>
          <li>Выберите «Device», укажите нужный файл <code>.bak</code> из папки <code>{folder || 'backups'}</code>.</li>
          <li>На вкладке Options отметьте «Overwrite the existing database», затем OK и запустите сервер заново.</li>
        </ol>
        <p className="muted small">Проверка копии подтверждает, что файл цел. Полным тестом остаётся восстановление в базу с другим именем, например SchoolJournal_test.</p>
      </section>
    </>
  );
}
