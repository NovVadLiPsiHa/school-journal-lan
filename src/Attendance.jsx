import { useState } from "react";
import { ATT, ATT_SHORT, keyOf, entryOf, attOf, fmtShort } from "./data.js";

export default function Attendance({ db, update, user }) {
  const isTeacher = user.role === "teacher";
  const source = isTeacher ? db.assignments.filter((a) => a.teacher === user.id) : db.assignments;
  const pairs = source.map((a) => ({ key: keyOf(a.cls, a.subject), cls: a.cls, subject: a.subject }));
  const [sel, setSel] = useState(pairs[0]?.key ?? "");
  const cur = pairs.find((p) => p.key === sel) ?? pairs[0];
  const entry = cur ? entryOf(db, cur.cls, cur.subject) : null;
  const [date, setDate] = useState("");
  const day = entry?.dates.includes(date) ? date : entry?.dates.at(-1) ?? "";

  if (!cur) return <p className="empty">Нет доступных классов.</p>;
  const students = db.classes[cur.cls] ?? [];

  const set = (sid, patch) => update((d) => {
    const k = keyOf(cur.cls, cur.subject);
    d.journal[k] ??= { dates: [], hw: {}, marks: {}, quarters: {} };
    const e = d.journal[k];
    e.att ??= {};
    e.att[sid] ??= {};
    const old = attOf(e, sid, day) ?? { s: "p", reason: "", note: "" };
    e.att[sid][day] = { ...old, ...patch };
  });

  const stat = (sid) => {
    const list = entry.dates.map((d) => attOf(entry, sid, d)?.s ?? "p");
    const n = (c) => list.filter((x) => x === c).length;
    const total = list.length;
    return { a: n("a"), l: n("l"), e: n("e"), pct: total ? Math.round(((total - n("a") - n("e")) / total) * 100) : null };
  };

  return (
    <>
      <div className="pickers">
        <label>Класс и предмет
          <select value={cur.key} onChange={(e) => setSel(e.target.value)}>{pairs.map((p) => <option key={p.key} value={p.key}>{p.cls}, {p.subject}</option>)}</select>
        </label>
        <label>Урок (дата)
          <select value={day} onChange={(e) => setDate(e.target.value)}>
            {entry.dates.map((d) => <option key={d} value={d}>{fmtShort(d)}</option>)}
          </select>
        </label>
        {!isTeacher && <p className="muted">Только просмотр.</p>}
      </div>
      {!entry.dates.length ? <p className="empty">В журнале нет уроков. Сначала добавьте урок на вкладке «Журнал».</p> : (
        <div className="sheet">
          <table>
            <thead><tr><th className="name-col">Ученик</th><th>Статус на {fmtShort(day)}</th><th>Причина</th><th>Комментарий</th><th>Пропусков</th><th>Опозданий</th><th>Уважит.</th><th>Посещаемость</th></tr></thead>
            <tbody>
              {students.map((s) => {
                const a = attOf(entry, s.id, day) ?? { s: "p", reason: "", note: "" };
                const st = stat(s.id);
                return (
                  <tr key={s.id}>
                    <td className="name-col">{s.name}</td>
                    <td>{isTeacher ? (
                      <select value={a.s} className={`att att-${a.s}`} onChange={(e) => set(s.id, { s: e.target.value })} aria-label={`${s.name}: статус`}>
                        {Object.entries(ATT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>) : <span className={`badge att-${a.s}`}>{ATT[a.s]}</span>}</td>
                    <td>{isTeacher ? <input value={a.reason} onChange={(e) => set(s.id, { reason: e.target.value })} maxLength={200} placeholder={a.s === "p" ? "" : "Причина"} disabled={a.s === "p"} /> : a.reason}</td>
                    <td>{isTeacher ? <input value={a.note} onChange={(e) => set(s.id, { note: e.target.value })} maxLength={300} /> : a.note}</td>
                    <td>{st.a}</td><td>{st.l}</td><td>{st.e}</td>
                    <td className="avg">{st.pct == null ? "—" : `${st.pct}%`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted small">Знаки: {Object.entries(ATT_SHORT).map(([k, v]) => `${v} — ${ATT[k].toLowerCase()}`).join("; ")}. Все изменения посещаемости пишутся в историю.</p>
    </>
  );
}
