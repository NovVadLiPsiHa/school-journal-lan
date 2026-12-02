import { useState } from "react";
import { SLOTS, todayISO, fmtShort } from "./data.js";
import { minutes } from "./sched-logic.js";

// Расписание звонков: обычные и сокращённые дни, длинные и короткие перемены
export default function Bells({ db, update }) {
  const [day, setDay] = useState("");
  const set = (kind, slot, idx, v) => update((d) => { d.lessonTimes[kind][slot][idx] = v; });
  const brk = (kind, slot) => {
    const a = db.lessonTimes[kind][slot]?.[1], b = db.lessonTimes[kind][slot + 1]?.[0];
    if (!a || !b) return "";
    const m = minutes(b) - minutes(a);
    return m > 0 ? `${m} мин${m >= 20 ? " (длинная)" : ""}` : "ошибка";
  };
  const valid = (kind) => db.lessonTimes[kind].every(([s, e], i, all) => s < e && (!all[i + 1] || e <= all[i + 1][0]));
  return (
    <>
      <p className="muted small">Перемена после урока длиной 20 минут и больше считается длинной.</p>
      {["normal", "short"].some((k) => !valid(k)) && <div className="alert warning-box">Время уроков указано неверно: урок должен заканчиваться позже начала и до начала следующего.</div>}
      <div className="sheet">
        <table>
          <thead><tr><th>Урок</th><th colSpan={2}>Обычный день</th><th>Перемена</th><th colSpan={2}>Сокращённый день</th><th>Перемена</th></tr></thead>
          <tbody>
            {Array.from({ length: SLOTS }, (_, i) => (
              <tr key={i}>
                <td>{i + 1}</td>
                {["normal"].map((k) => [0, 1].map((x) => <td key={k + x}><input type="time" value={db.lessonTimes[k][i][x]} onChange={(e) => set(k, i, x, e.target.value)} /></td>))}
                <td className="muted small">{brk("normal", i)}</td>
                {["short"].map((k) => [0, 1].map((x) => <td key={k + x}><input type="time" value={db.lessonTimes[k][i][x]} onChange={(e) => set(k, i, x, e.target.value)} /></td>))}
                <td className="muted small">{brk("short", i)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3>Сокращённые учебные дни</h3>
      <form className="inline" onSubmit={(e) => { e.preventDefault(); if (day && !db.shortDays.includes(day)) update((d) => { d.shortDays.push(day); d.shortDays.sort(); }); setDay(""); }}>
        <input type="date" value={day} onChange={(e) => setDay(e.target.value)} aria-label="Дата" />
        <button>Добавить сокращённый день</button>
      </form>
      <div className="chips">
        {db.shortDays.map((d) => (
          <span key={d} className="chip">{fmtShort(d)}.{d.slice(0, 4)}<button type="button" className="ghost" onClick={() => update((x) => { x.shortDays = x.shortDays.filter((v) => v !== d); })} aria-label="Убрать">×</button></span>
        ))}
        {!db.shortDays.length && <span className="muted small">Сокращённых дней нет.</span>}
      </div>
    </>
  );
}
