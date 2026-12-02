import { QUARTERS } from "./data.js";

export default function Settings({ db, update }) {
  return (
    <>
      <div className="section-head"><div><h2>Настройки школы</h2><p className="muted">Название используется в печатных табелях. Даты четвертей определяют, какие оценки попадают в средний балл четверти.</p></div></div>
      <section className="panel">
        <label className="field">Название школы
          <input value={db.school?.name ?? ""} maxLength={150} onChange={(e) => update((d) => { d.school = { ...d.school, name: e.target.value }; })} placeholder="Например: Школа №1" />
        </label>
        <p className="muted small">Текущий учебный год: <b>{db.academicYear}</b>. Он меняется только процедурой «Завершение учебного года».</p>
      </section>
      <section className="panel">
        <h3>Четверти</h3>
        <div className="sheet"><table>
          <thead><tr><th>Четверть</th><th>Начало</th><th>Конец</th></tr></thead>
          <tbody>{QUARTERS.map((q) => (
            <tr key={q}><td>{q}-я</td>
              {["from", "to"].map((k) => <td key={k}><input type="date" value={db.quarters?.[q]?.[k] ?? ""} onChange={(e) => update((d) => { d.quarters[q] = { ...d.quarters[q], [k]: e.target.value }; })} /></td>)}</tr>))}</tbody>
        </table></div>
      </section>
    </>
  );
}
