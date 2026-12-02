import { useCallback, useEffect, useState } from 'react';
import { api, toQuery, fmtDateTime } from './api.js';
import { SUBJECTS, fmtShort } from './data.js';

const KIND = { lesson: 'Урок', homework: 'ДЗ', quarter: 'Четверть', attendance: 'Посещаемость' };
const ATT_CODE = { p: '+', a: 'н', l: 'оп', e: 'у' };
const empty = { student: '', teacher: '', subject: '', cls: '', kind: '', from: '', to: '', q: '' };

const Pill = ({ v, kind }) => (kind === 'attendance'
  ? <span className="badge">{ATT_CODE[v] || '—'}</span>
  : <span className={`mark-pill m-${v || 'empty'}`}>{v || '—'}</span>);
const period = (row) => (row.Kind === 'quarter' ? `${row.PeriodKey} четверть` : fmtShort(row.PeriodKey));

// История всех изменений оценок. Записи неизменяемы: их нельзя править или удалять даже директору.
export default function History({ db, user }) {
  const [filters, setFilters] = useState(empty);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const set = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }));

  const load = useCallback(async (f) => {
    setLoading(true);
    setError('');
    try {
      const data = await api(`/api/history?${toQuery(f)}`);
      setRows(data.rows);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(empty); }, [load]);

  const teachers = db.staff.filter((s) => s.role === 'teacher');
  const classes = Object.keys(db.classes);
  const subjects = [...new Set([...SUBJECTS, ...db.assignments.map((a) => a.subject)])];

  return (
    <>
      <div className="section-head">
        <div>
          <h2>История оценок</h2>
          <p className="muted">
            Каждое изменение оценки записывается сервером: кто, когда, что было и что стало. Записи нельзя изменить или удалить.
            {user.role === 'teacher' && ' Вы видите историю только своих классов и предметов.'}
          </p>
        </div>
      </div>
      <form className="filters" onSubmit={(e) => { e.preventDefault(); load(filters); }}>
        <label>Поиск<input value={filters.q} onChange={set('q')} placeholder="Ученик, предмет, причина" /></label>
        <label>Ученик<input value={filters.student} onChange={set('student')} placeholder="Фамилия" /></label>
        {user.role !== 'teacher' && (
          <label>Кто изменил
            <select value={filters.teacher} onChange={set('teacher')}>
              <option value="">Все</option>
              {db.staff.filter((s) => s.role !== 'student').map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}
            </select>
          </label>
        )}
        <label>Класс
          <select value={filters.cls} onChange={set('cls')}>
            <option value="">Все</option>
            {classes.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label>Предмет
          <select value={filters.subject} onChange={set('subject')}>
            <option value="">Все</option>
            {subjects.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <label>Тип
          <select value={filters.kind} onChange={set('kind')}>
            <option value="">Все</option>
            {Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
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
          <thead>
            <tr><th>Когда</th><th>Кто изменил</th><th>Класс</th><th>Предмет</th><th className="name-col">Ученик</th><th>Тип</th><th>Период</th><th>Было</th><th>Стало</th><th>Причина</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.HistoryId}>
                <td className="nowrap">{fmtDateTime(r.ChangedAt)}</td>
                <td>{r.ChangedByName}</td>
                <td>{r.ClassName}</td>
                <td>{r.Subject}</td>
                <td className="name-col">{r.StudentName}</td>
                <td>{KIND[r.Kind]}</td>
                <td>{period(r)}</td>
                <td><Pill v={r.OldValue} kind={r.Kind} /></td>
                <td><Pill v={r.NewValue} kind={r.Kind} /></td>
                <td className="muted">{r.Reason || ''}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={10} className="empty">{loading ? 'Загрузка…' : 'Изменений оценок не найдено.'}</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="muted small">Показаны последние {rows.length} записей (максимум 200). Сузьте фильтры, чтобы найти нужные.</p>
    </>
  );
}
