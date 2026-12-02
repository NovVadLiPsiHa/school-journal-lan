import { useState } from "react";
import { QUARTERS, fmt, avg } from "./data.js";
import { studentStats, attendanceOf, overallAvg } from "./stats.js";

const Pill = ({ v }) => <span className={`mark-pill m-${v || "empty"}`}>{v || "—"}</span>;

function Report({ db, cls, student, period }) {
  const quarter = period === "year" ? null : period;
  const rows = studentStats(db, cls, student.id, quarter);
  const att = attendanceOf(rows);
  const title = quarter ? `Табель успеваемости за ${quarter} четверть` : "Годовой табель успеваемости";
  return (
    <section className="report">
      <header>
        <div className="report-school">{db.school?.name || "Школа"}</div>
        <h2>{title}</h2>
        <div className="report-meta">
          <span><b>Ученик:</b> {student.name}</span><span><b>Класс:</b> {cls}</span>
          <span><b>Учебный год:</b> {db.academicYear}</span><span><b>Сформирован:</b> {new Date().toLocaleDateString("ru-RU")}</span>
        </div>
      </header>
      <table>
        <thead>
          {quarter ? (
            <tr><th>Предмет</th><th>Оценок</th><th>Средний балл</th><th>Итог за {quarter} четверть</th><th>Пропусков</th><th>Опозданий</th></tr>
          ) : (
            <tr><th>Предмет</th>{QUARTERS.map((q) => <th key={q}>{q} чет.</th>)}<th>Годовая</th><th>Средний балл</th><th>Пропусков</th></tr>
          )}
        </thead>
        <tbody>
          {rows.map((r) => quarter ? (
            <tr key={r.subject}><td>{r.subject}</td><td>{r.gCount}</td><td>{fmt(r.g)}</td><td><Pill v={r.q[quarter]} /></td><td>{r.absent + r.excused}</td><td>{r.late}</td></tr>
          ) : (
            <tr key={r.subject}><td>{r.subject}</td>{QUARTERS.map((q) => <td key={q}><Pill v={r.q[q]} /></td>)}<td><Pill v={r.year} /></td><td>{fmt(r.g)}</td><td>{r.absent + r.excused}</td></tr>
          ))}
        </tbody>
      </table>
      <p className="report-sum">
        <b>Средний балл:</b> {fmt(overallAvg(rows))} · <b>Посещаемость:</b> {att.percent == null ? "—" : `${Math.round(att.percent)}%`} ·{" "}
        <b>Пропусков:</b> {att.absent + att.excused} (уважительных {att.excused}) · <b>Опозданий:</b> {att.late}
        {!quarter && <> · <b>Годовых оценок:</b> {rows.filter((r) => r.year).length} из {rows.length}</>}
      </p>
      <div className="sign"><span>Классный руководитель ____________</span><span>Директор ____________</span></div>
    </section>
  );
}

export default function Reports({ db }) {
  const classes = Object.keys(db.classes);
  const [cls, setCls] = useState(classes[0] ?? "");
  const [scope, setScope] = useState("student");
  const [sid, setSid] = useState("");
  const [period, setPeriod] = useState("year");
  const list = db.classes[cls] ?? [];
  const students = scope === "class" ? list : list.filter((s) => s.id === (sid || list[0]?.id));

  return (
    <>
      <div className="section-head no-print">
        <div><h2>Печать табелей</h2><p className="muted">Выберите ученика или класс и период. Для PDF нажмите «Печать» и выберите принтер «Сохранить как PDF».</p></div>
        <div className="inline"><button onClick={() => window.print()} disabled={!students.length}>Печать</button><button className="ghost" onClick={() => window.print()} disabled={!students.length}>Сохранить как PDF</button></div>
      </div>
      <div className="pickers no-print">
        <label>Класс<select value={cls} onChange={(e) => { setCls(e.target.value); setSid(""); }}>{classes.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>Что печатать<select value={scope} onChange={(e) => setScope(e.target.value)}><option value="student">Одного ученика</option><option value="class">Весь класс</option></select></label>
        {scope === "student" && <label>Ученик<select value={sid || list[0]?.id || ""} onChange={(e) => setSid(e.target.value)}>{list.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
        <label>Период<select value={period} onChange={(e) => setPeriod(e.target.value)}>{QUARTERS.map((q) => <option key={q} value={q}>{q} четверть</option>)}<option value="year">Учебный год</option></select></label>
      </div>
      <div className="print-area">
        {students.map((s) => <Report key={s.id} db={db} cls={cls} student={s} period={period} />)}
        {!students.length && <p className="empty">Нет учеников для печати.</p>}
      </div>
    </>
  );
}
