import { useCallback, useEffect, useState } from 'react';
import { api, toQuery, fmtDateTime } from './api.js';

const ACTIONS = {
  'auth.login': 'Вход', 'auth.logout': 'Выход',
  'user.create': 'Создание учётной записи', 'user.password.reset': 'Сброс пароля директором',
  'user.password.change': 'Смена пароля', 'user.status': 'Включение или отключение учётной записи',
  'grades.change': 'Изменение оценок', 'students.add': 'Добавление учеников', 'students.remove': 'Удаление учеников',
  'students.move': 'Перевод учеников', 'staff.add': 'Добавление сотрудников', 'staff.remove': 'Удаление сотрудников',
  'classes.add': 'Создание класса', 'classes.remove': 'Удаление класса', 'schedule.change': 'Изменение расписания',
  'assignments.change': 'Изменение нагрузки учителей', 'announcements.add': 'Создание объявления', 'substitutions.change': 'Замена учителя',
  'events.add': 'Событие календаря', 'parents.add': 'Добавление родителя', 'year.transfer': 'Перевод в следующий класс',
  'backup.create': 'Создание резервной копии', 'backup.verify': 'Проверка резервной копии', 'backup.download': 'Скачивание резервной копии',
};
const RESULT = { ok: 'Успешно', denied: 'Отказ', error: 'Ошибка' };
const empty = { action: '', user: '', result: '', from: '', to: '', q: '' };

// Журнал действий: только чтение. В базе стоит запрет на изменение и удаление записей.
export default function Audit() {
  const [filters, setFilters] = useState(empty);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const set = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }));

  const load = useCallback(async (f) => {
    setLoading(true);
    setError('');
    try {
      setRows((await api(`/api/admin/audit?${toQuery(f)}`)).rows);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(empty); }, [load]);

  const details = (text) => {
    if (!text) return '';
    try {
      return Object.entries(JSON.parse(text)).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join('; ');
    } catch { return text; }
  };

  return (
    <>
      <div className="section-head">
        <div>
          <h2>Журнал действий</h2>
          <p className="muted">Входы, неудачные попытки входа, пользователи, оценки, расписание и резервные копии. Записи нельзя изменить или удалить.</p>
        </div>
      </div>
      <form className="filters" onSubmit={(e) => { e.preventDefault(); load(filters); }}>
        <label>Поиск<input value={filters.q} onChange={set('q')} placeholder="Любой текст" /></label>
        <label>Пользователь<input value={filters.user} onChange={set('user')} placeholder="Имя или логин" /></label>
        <label>Действие
          <select value={filters.action} onChange={set('action')}>
            <option value="">Все</option>
            {Object.entries(ACTIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label>Результат
          <select value={filters.result} onChange={set('result')}>
            <option value="">Все</option>
            {Object.entries(RESULT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label>С даты<input type="date" value={filters.from} onChange={set('from')} /></label>
        <label>По дату<input type="date" value={filters.to} onChange={set('to')} /></label>
        <div className="filter-actions">
          <button>Применить</button>
          <button type="button" className="ghost" onClick={() => { setFilters(empty); load(empty); }}>Сбросить</button>
        </div>
      </form>
      {error && <div className="alert error-box">{error}</div>}
      <div className="sheet">
        <table>
          <thead><tr><th>Когда</th><th>Пользователь</th><th>Действие</th><th>Объект</th><th>Результат</th><th>Подробности</th><th>IP</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.AuditId}>
                <td className="nowrap">{fmtDateTime(r.CreatedAt)}</td>
                <td>{r.UserName || r.UserLogin || '—'}{r.UserLogin && r.UserName ? <span className="muted small"> {r.UserLogin}</span> : null}</td>
                <td>{ACTIONS[r.Action] || r.Action}</td>
                <td>{[r.ObjectType, r.ObjectId].filter(Boolean).join(' ')}</td>
                <td><span className={`badge ${r.Result}`}>{RESULT[r.Result] || r.Result}</span></td>
                <td className="muted small">{details(r.Details)}</td>
                <td className="muted small">{r.IpAddress}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={7} className="empty">{loading ? 'Загрузка…' : 'Записей не найдено.'}</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="muted small">Показаны последние {rows.length} записей (максимум 200).</p>
    </>
  );
}
