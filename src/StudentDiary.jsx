import { useState } from "react";
import { avg, fmt, fmtLong, entryOf, markOf, teacherFor, QUARTERS, yearGrade, ATT, attOf } from "./data.js";
import { subjectsOfClass, subjectStats, attendanceOf } from "./stats.js";

function Pill({ v, title }) {
  return <span className={`mark-pill m-${v || "empty"}`} title={title}>{v || "·"}</span>;
}

// Дневник ученика; родитель выбирает ребёнка. Данные других учеников сервер не присылает.
export default function StudentDiary({ db, user }) {
  const kids = Object.entries(db.classes).flatMap(([cls, list]) => list.map((s) => ({ ...s, cls })));
  const [sid, setSid] = useState(kids[0]?.id);
  const kid = kids.find((k) => k.id === sid) ?? kids[0];
  if (!kid) return <p className="empty">Данные ученика не найдены.</p>;

  const subjects = subjectsOfClass(db, kid.cls);
  const entries = subjects.map((s) => ({ subject: s, e: entryOf(db, kid.cls, s) }));
  const dates = [...new Set(entries.flatMap(({ e }) => e.dates))].sort().reverse();
  const rows = subjects.map((s) => subjectStats(db, kid.cls, kid.id, s));
  const att = attendanceOf(rows);

  // прошлые классы: записи журнала остаются доступными после перевода
  const past = [...new Set(db.enrollments.filter((e) => e.studentId === kid.id && e.cls !== kid.cls).map((e) => e.cls))];

  return (
    <>
      {kids.length > 1 && <div className="pickers"><label>Ребёнок<select value={kid.id} onChange={(e) => setSid(e.target.value)}>{kids.map((k) => <option key={k.id} value={k.id}>{k.name}, {k.cls}</option>)}</select></label></div>}
      <div className="stats">
        <div className="stat">Класс<strong>{kid.cls}</strong></div>
        <div className="stat">Средний балл<strong>{fmt(avg(rows.flatMap((r) => r.gAll)))}</strong></div>
        <div className="stat">Посещаемость<strong>{att.percent == null ? "—" : `${Math.round(att.percent)}%`}</strong></div>
        <div className="stat">Пропусков<strong>{att.absent}</strong></div>
      </div>

      <h2>Табель</h2>
      <div className="sheet"><table>
        <thead><tr><th className="name-col">Предмет</th><th>Ср. урок</th><th>Ср. ДЗ</th><th>Пропуски</th>{QUARTERS.map((q) => <th key={q}>{q} чет.</th>)}<th>Год</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.subject}><td className="name-col">{r.subject}</td><td className="avg">{fmt(r.g)}</td><td className="avg">{fmt(r.h)}</td><td>{r.absent}</td>
            {QUARTERS.map((n) => <td key={n}><Pill v={r.q[n]} title={`Итог за ${n} четверть`} /></td>)}
            <td><Pill v={yearGrade(r.q)} title="Итог за год" /></td></tr>))}</tbody>
      </table></div>

      <h2>Дневник</h2>
      <div className="diary">
        {dates.map((d) => (
          <section key={d} className="day">
            <h3>{fmtLong(d)}</h3>
            {entries.filter(({ e }) => e.dates.includes(d)).map(({ subject, e }) => {
              const m = markOf(e, kid.id, d);
              const a = attOf(e, kid.id, d);
              const meta = e.meta?.[d];
              return (
                <div className="lesson" key={subject}>
                  <span className="subj">{subject}<span className="muted small"> {teacherFor(db, kid.cls, subject)?.name}</span></span>
                  <span className="hw">
                    {e.hw[d] || "Домашнее задание не задано"}
                    {meta?.topic && <span className="muted small"> · тема: {meta.topic}</span>}
                    {meta?.comment && <span className="muted small"> · {meta.comment}</span>}
                    {a && a.s !== "p" && <span className={`badge att-${a.s}`}> {ATT[a.s]}{a.reason ? `: ${a.reason}` : ""}</span>}
                  </span>
                  <span className="pills"><Pill v={m.g} title="Оценка за урок" /><Pill v={m.h} title="Оценка за домашнее задание" /></span>
                </div>
              );
            })}
          </section>
        ))}
        {!dates.length && <p className="muted">Уроков пока нет.</p>}
      </div>

      {past.length > 0 && (
        <>
          <h2>Прошлые классы</h2>
          {past.map((c) => (
            <div key={c} className="sheet"><table>
              <thead><tr><th className="name-col">Класс {c}</th><th>Ср. урок</th>{QUARTERS.map((q) => <th key={q}>{q} чет.</th>)}<th>Год</th></tr></thead>
              <tbody>{subjectsOfClass(db, c).map((s) => { const r = subjectStats(db, c, kid.id, s); return (
                <tr key={s}><td className="name-col">{s}</td><td className="avg">{fmt(r.g)}</td>{QUARTERS.map((n) => <td key={n}><Pill v={r.q[n]} /></td>)}<td><Pill v={yearGrade(r.q)} /></td></tr>); })}</tbody>
            </table></div>
          ))}
        </>
      )}
    </>
  );
}
