import { useState } from "react";
import { avg, fmt, entryOf, markOf, attOf, fmtShort, ATT, QUARTERS, WORK_TYPES } from "./data.js";
import { subjectsOfClass, studentStats, attendanceOf, overallAvg, distribution, classDynamics, byWorkType, quarterAverages } from "./stats.js";
import { BarChart, LineChart } from "./Charts.jsx";

const OK = ["2", "3", "4", "5"];
const pairGrades = (db, cls, subject) => {
  const e = entryOf(db, cls, subject);
  return (db.classes[cls] ?? []).flatMap((s) => e.dates.map((d) => markOf(e, s.id, d).g)).filter((g) => OK.includes(g));
};
const pairHw = (db, cls, subject) => {
  const e = entryOf(db, cls, subject);
  return (db.classes[cls] ?? []).flatMap((s) => e.dates.map((d) => markOf(e, s.id, d).h)).filter((g) => OK.includes(g));
};
const stat = (label, value, note) => <div className="stat" key={label}>{label}<strong>{value}</strong>{note && <span className="small muted">{note}</span>}</div>;

function Family({ db, user }) {
  const kids = Object.entries(db.classes).flatMap(([cls, l]) => l.map((s) => ({ ...s, cls })));
  const [sid, setSid] = useState(kids[0]?.id);
  const kid = kids.find((k) => k.id === sid) ?? kids[0];
  if (!kid) return <p className="empty">Нет данных ученика.</p>;
  const rows = studentStats(db, kid.cls, kid.id);
  const att = attendanceOf(rows);
  const hwAll = rows.flatMap((r) => r.hAll);
  const misses = subjectsOfClass(db, kid.cls).flatMap((subject) => {
    const e = entryOf(db, kid.cls, subject);
    return e.dates.map((d) => ({ d, subject, a: attOf(e, kid.id, d) })).filter((x) => x.a && x.a.s !== "p");
  }).sort((a, b) => b.d.localeCompare(a.d));
  const perQuarter = QUARTERS.map((q) => studentStats(db, kid.cls, kid.id, q));

  return (
    <>
      {kids.length > 1 && <div className="pickers"><label>Ребёнок<select value={kid.id} onChange={(e) => setSid(e.target.value)}>{kids.map((k) => <option key={k.id} value={k.id}>{k.name}, {k.cls}</option>)}</select></label></div>}
      <div className="stats">
        {stat("Средний балл", fmt(overallAvg(rows)))}
        {stat("Посещаемость", att.percent == null ? "—" : `${Math.round(att.percent)}%`, `${att.absent} пропусков, ${att.late} опозданий`)}
        {stat("Оценок за ДЗ", hwAll.length, `средний ${fmt(avg(hwAll))}`)}
        {stat("Двоек за ДЗ", hwAll.filter((g) => g === "2").length)}
      </div>
      <div className="grid-2">
        <section className="panel"><h3>Средний балл по предметам</h3><BarChart data={rows.map((r) => ({ label: r.subject, value: r.g }))} max={5} /></section>
        <section className="panel"><h3>Итоговые оценки по четвертям</h3><LineChart points={quarterAverages(rows).map((q) => ({ x: q.label, y: q.value }))} /></section>
      </div>
      <h2>Сравнение учебных периодов</h2>
      <div className="sheet"><table>
        <thead><tr><th className="name-col">Предмет</th>{QUARTERS.map((q) => <th key={q}>{q} чет.: средний</th>)}{QUARTERS.map((q) => <th key={"f" + q}>{q} чет.: итог</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => (
          <tr key={r.subject}><td className="name-col">{r.subject}</td>
            {QUARTERS.map((q, qi) => <td key={q}>{fmt(perQuarter[qi][i].g)}</td>)}
            {QUARTERS.map((q) => <td key={"f" + q} className="avg">{r.q[q] || "—"}</td>)}</tr>))}</tbody>
      </table></div>
      <h2>История посещаемости</h2>
      <div className="sheet"><table>
        <thead><tr><th>Дата</th><th className="name-col">Предмет</th><th>Статус</th><th>Причина</th><th>Комментарий учителя</th></tr></thead>
        <tbody>{misses.map((m, i) => <tr key={i}><td>{fmtShort(m.d)}</td><td className="name-col">{m.subject}</td><td><span className={`badge att-${m.a.s}`}>{ATT[m.a.s]}</span></td><td>{m.a.reason}</td><td>{m.a.note}</td></tr>)}
          {!misses.length && <tr><td colSpan={5} className="empty">Пропусков и опозданий нет.</td></tr>}</tbody>
      </table></div>
    </>
  );
}

function Teacher({ db, user }) {
  const pairs = db.assignments.filter((a) => a.teacher === user.id);
  const [sel, setSel] = useState(0);
  const cur = pairs[sel];
  if (!cur) return <p className="empty">Вам не назначены классы.</p>;
  const g = pairGrades(db, cur.cls, cur.subject);
  const rows = pairs.map((a) => { const gg = pairGrades(db, a.cls, a.subject); return { ...a, g: avg(gg), n: gg.length, dist: distribution(gg) }; });
  return (
    <>
      <div className="stats">
        {stat("Классов", new Set(pairs.map((p) => p.cls)).size)}
        {stat("Выставлено оценок", rows.reduce((a, r) => a + r.n, 0))}
        {stat("Средний балл", fmt(avg(rows.flatMap((r) => pairGrades(db, r.cls, r.subject)))))}
      </div>
      <section className="panel"><h3>Средняя успеваемость классов</h3><BarChart data={rows.map((r) => ({ label: `${r.cls} ${r.subject}`, value: r.g }))} max={5} /></section>
      <div className="pickers"><label>Класс и предмет<select value={sel} onChange={(e) => setSel(Number(e.target.value))}>{pairs.map((p, i) => <option key={i} value={i}>{p.cls}, {p.subject}</option>)}</select></label></div>
      <div className="grid-2">
        <section className="panel"><h3>Количество оценок (5, 4, 3, 2)</h3><BarChart data={distribution(g).map((d, i) => ({ ...d, tone: i }))} /></section>
        <section className="panel"><h3>Динамика среднего балла класса</h3><LineChart points={classDynamics(db, cur.cls, cur.subject).map((p) => ({ x: fmtShort(p.x), y: p.y }))} /></section>
      </div>
      <div className="sheet"><table>
        <thead><tr><th className="name-col">Класс и предмет</th><th>Средний</th><th>Пятёрок</th><th>Четвёрок</th><th>Троек</th><th>Двоек</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.cls + r.subject}><td className="name-col">{r.cls}, {r.subject}</td><td className="avg">{fmt(r.g)}</td>{r.dist.map((d) => <td key={d.label}>{d.value}</td>)}</tr>)}</tbody>
      </table></div>
      {byWorkType(db, cur.cls, cur.subject).length > 0 && (
        <><h2>По типам работ: {cur.cls}, {cur.subject}</h2>
        <div className="sheet"><table><thead><tr><th className="name-col">Тип</th><th>Оценок</th><th>Средний</th></tr></thead>
          <tbody>{byWorkType(db, cur.cls, cur.subject).map((t) => <tr key={t.type}><td className="name-col">{WORK_TYPES[t.type]}</td><td>{t.count}</td><td className="avg">{fmt(t.avg)}</td></tr>)}</tbody></table></div></>
      )}
    </>
  );
}

function School({ db }) {
  const classes = Object.keys(db.classes);
  const perClass = classes.map((cls) => {
    const rows = (db.classes[cls] ?? []).flatMap((s) => studentStats(db, cls, s.id));
    return { cls, avg: overallAvg(rows), att: attendanceOf(rows) };
  });
  const bySubject = {};
  db.assignments.forEach((a) => (bySubject[a.subject] ??= []).push(...pairGrades(db, a.cls, a.subject)));
  const teachers = db.staff.filter((s) => s.role === "teacher").map((t) => {
    const mine = db.assignments.filter((a) => a.teacher === t.id);
    const g = mine.flatMap((a) => pairGrades(db, a.cls, a.subject));
    return { name: t.name, avg: avg(g), n: g.length, classes: [...new Set(mine.map((m) => m.cls))].join(", ") };
  });
  const all = Object.values(bySubject).flat();
  const totalAtt = attendanceOf(perClass.map((c) => ({ lessons: c.att.total, absent: c.att.absent, late: c.att.late, excused: c.att.excused })));
  const weak = classes.flatMap((cls) => (db.classes[cls] ?? []).map((s) => ({ name: s.name, cls, avg: overallAvg(studentStats(db, cls, s.id)) }))).filter((s) => s.avg != null && s.avg < 3.5).sort((a, b) => a.avg - b.avg);
  const sn = (s) => s.split(" ").slice(0, 2).join(" ");

  return (
    <>
      <div className="stats">
        {stat("Средний балл школы", fmt(avg(all)))}
        {stat("Общая посещаемость", totalAtt.percent == null ? "—" : `${Math.round(totalAtt.percent)}%`)}
        {stat("Оценок в журнале", all.length)}
        {stat("Учеников", classes.reduce((a, c) => a + (db.classes[c]?.length ?? 0), 0))}
      </div>
      <div className="grid-2">
        <section className="panel"><h3>Средний балл классов</h3><BarChart data={perClass.map((c) => ({ label: c.cls, value: c.avg }))} max={5} /></section>
        <section className="panel"><h3>Посещаемость классов, %</h3><BarChart data={perClass.map((c) => ({ label: c.cls, value: c.att.percent == null ? null : Math.round(c.att.percent) }))} max={100} unit="%" /></section>
        <section className="panel"><h3>Средний балл по предметам</h3><BarChart data={Object.entries(bySubject).map(([label, g]) => ({ label, value: avg(g) }))} max={5} /></section>
        <section className="panel"><h3>Средний балл по учителям</h3><BarChart data={teachers.map((t) => ({ label: sn(t.name), value: t.avg }))} max={5} /></section>
      </div>
      <h2>Учителя и предметы</h2>
      <div className="sheet"><table>
        <thead><tr><th className="name-col">Учитель</th><th>Классы</th><th>Оценок</th><th>Средний балл</th></tr></thead>
        <tbody>{teachers.map((t) => <tr key={t.name}><td className="name-col">{t.name}</td><td>{t.classes}</td><td>{t.n}</td><td className="avg">{fmt(t.avg)}</td></tr>)}</tbody>
      </table></div>
      <h2>Ученики со средним баллом ниже 3,5</h2>
      {weak.length ? <div className="sheet"><table><tbody>{weak.map((s) => <tr key={s.name}><td className="name-col">{s.name}, {s.cls}</td><td className="avg">{fmt(s.avg)}</td></tr>)}</tbody></table></div> : <p className="muted">Таких учеников нет.</p>}
    </>
  );
}

export default function Analytics({ db, user }) {
  return (
    <>
      <div className="section-head"><div><h2>Аналитика</h2><p className="muted">Все показатели считаются по реальным данным журнала на сервере.</p></div></div>
      {user.role === "student" || user.role === "parent" ? <Family db={db} user={user} /> : user.role === "teacher" ? <Teacher db={db} user={user} /> : <School db={db} />}
    </>
  );
}
