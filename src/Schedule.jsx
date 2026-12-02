import { useState, useMemo } from "react";
import {
  DAYS, SLOTS, addDays, mondayOf, todayISO, fmtShort, fmtDayLong, timeOf, isShortDay
} from "./data.js";
import { lessonsOn, regularConflicts, describeConflict, minutes } from "./sched-logic.js";
import Bells from "./Bells.jsx";

const nameOf = (db, id) => db.staff.find((s) => s.id === id)?.name ?? "";
const surname = (n) => n.split(" ").slice(0, 2).join(" ");

function Lesson({ l, db, showClass, onClick }) {
  return (
    <button
      type="button"
      className={`lesson-chip${l.substituted ? " sub" : ""}${l.moved ? " moved" : ""}${onClick ? " clickable" : ""}`}
      onClick={onClick}
      aria-label={onClick ? `Открыть журнал урока: ${l.subject}, класс ${l.cls}` : undefined}
    >
      <strong>{showClass && `${l.cls}, `}{l.subject}</strong>
      <span className="muted small">{surname(nameOf(db, l.teacher))}{l.room ? ` · каб. ${l.room}` : ""}</span>
      {l.substituted && <span className="badge warn">Замена</span>}
      {l.moved && <span className="badge warn">Перенесён сюда</span>}
    </button>
  );
}

function Template({ db, update, cls }) {
  const [error, setError] = useState("");
  const subjects = [...new Set(db.assignments.filter((a) => a.cls === cls).map((a) => a.subject))];

  const apply = (mutate) => {
    const next = structuredClone(db);
    next.schedule[cls] ??= DAYS.map(() => Array(SLOTS).fill(""));
    next.rooms ??= {};
    next.rooms[cls] ??= DAYS.map(() => Array(SLOTS).fill(""));
    mutate(next);
    const known = new Set(regularConflicts(db).map((c) => c.key));
    const fresh = regularConflicts(next).find((c) => !known.has(c.key));
    if (fresh) { setError(`Не сохранено: ${describeConflict(next, fresh)}.`); return; }
    setError("");
    update((d) => { mutate(d); }, undefined);
  };
  const ensure = (d) => {
    d.schedule[cls] ??= DAYS.map(() => Array(SLOTS).fill(""));
    d.rooms ??= {};
    d.rooms[cls] ??= DAYS.map(() => Array(SLOTS).fill(""));
  };
  const setSubject = (day, slot, v) => apply((d) => { ensure(d); d.schedule[cls][day][slot] = v; });
  const setRoom = (day, slot, v) => apply((d) => { ensure(d); d.rooms[cls][day][slot] = v.slice(0, 12); });
  const confl = regularConflicts(db).filter((c) => c.a.cls === cls || c.b.cls === cls);

  return (
    <>
      <p className="muted small">Это недельный шаблон расписания класса {cls}. Конфликты учителя, кабинета и класса не сохраняются.</p>
      {error && <div className="alert error-box">{error}</div>}
      {confl.length > 0 && <div className="alert warning-box">В расписании есть накладки: {confl.map((c) => describeConflict(db, c)).join("; ")}.</div>}
      <div className="sheet">
        <table className="schedule">
          <thead><tr><th>Урок</th>{DAYS.map((d) => <th key={d}>{d}</th>)}</tr></thead>
          <tbody>
            {Array.from({ length: SLOTS }, (_, slot) => (
              <tr key={slot}>
                <td className="muted">{slot + 1}<div className="small">{timeOf(db, slot, false).join("–")}</div></td>
                {DAYS.map((_, day) => {
                  const subj = db.schedule[cls]?.[day]?.[slot] ?? "";
                  const has = regularConflicts(db).some((c) => [c.a, c.b].some((l) => l.cls === cls && l.slot === slot && c.key.includes(`|d${day}|`)));
                  return (
                    <td key={day} className={has ? "conflict" : ""}>
                      <select value={subj} onChange={(e) => setSubject(day, slot, e.target.value)} aria-label={`${DAYS[day]}, урок ${slot + 1}`}>
                        <option value="">—</option>
                        {[...new Set([...subjects, subj].filter(Boolean))].map((s) => <option key={s}>{s}</option>)}
                      </select>
                      <input className="room-input" value={db.rooms?.[cls]?.[day]?.[slot] ?? ""} onChange={(e) => setRoom(day, slot, e.target.value)} placeholder="каб." aria-label="Кабинет" disabled={!subj} />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default function Schedule({ db, update, user, editable, onLessonClick }) {
  const classNames = Object.keys(db.classes);
  const personal = user.role === "teacher";
  const [mode, setMode] = useState("week");
  const [cls, setCls] = useState(classNames[0] ?? "");
  const [date, setDate] = useState(todayISO());
  const monday = mondayOf(date);
  const week = DAYS.map((_, i) => addDays(monday, i));

  const lessonsFor = (d) => {
    const all = lessonsOn(db, d);
    return personal ? all.filter((l) => l.teacher === user.id) : all.filter((l) => l.cls === cls);
  };
  const events = (d) => db.events.filter((e) => d >= e.date && d <= (e.endDate || e.date) && (!e.cls || e.cls === "all" || personal || e.cls === cls));

  const tabs = [["week", "Неделя"], ["day", "День"], ...(editable ? [["template", "Редактор расписания"], ["bells", "Звонки"]] : [])];

  // Добавляем currentUserId в db для проверки прав
  const dbWithUser = { ...db, currentUserId: user.id };

  return (
    <>
      <div className="pickers">
        {!personal && classNames.length > 1 && (
          <label>Класс<select value={cls} onChange={(e) => setCls(e.target.value)}>{classNames.map((c) => <option key={c}>{c}</option>)}</select></label>
        )}
        <div className="segmented" role="tablist">
          {tabs.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={mode === id} className={mode === id ? "on" : ""} onClick={() => setMode(id)}>{label}</button>)}
        </div>
        {(mode === "week" || mode === "day") && (
          <div className="inline">
            <button type="button" className="ghost" onClick={() => setDate(addDays(date, mode === "week" ? -7 : -1))} aria-label="Назад">‹</button>
            <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Дата" />
            <button type="button" className="ghost" onClick={() => setDate(addDays(date, mode === "week" ? 7 : 1))} aria-label="Вперёд">›</button>
            <button type="button" className="ghost" onClick={() => setDate(todayISO())}>Сегодня</button>
          </div>
        )}
      </div>

      {mode === "template" && editable && <Template db={db} update={update} cls={cls} />}
      {mode === "bells" && editable && <Bells db={db} update={update} />}

      {mode === "week" && (
        <div className="sheet">
          <table className="schedule">
            <thead>
              <tr><th>Урок</th>{week.map((d, i) => (
                <th key={d} className={d === todayISO() ? "today" : ""}>{DAYS[i]} {fmtShort(d)}{isShortDay(db, d) && <div className="badge warn">сокращённый</div>}
                  {events(d).map((e) => <div key={e.id} className="small muted">{e.title}</div>)}</th>
              ))}</tr>
            </thead>
            <tbody>
              {Array.from({ length: SLOTS }, (_, slot) => (
                <tr key={slot}>
                  <td className="muted">{slot + 1}</td>
                  {week.map((d) => {
                    const items = lessonsFor(d).filter((l) => l.slot === slot);
                    return (
                      <td key={d} className={d === todayISO() ? "today" : ""}>
                        {items.map((l, i) => <Lesson key={i} l={l} db={dbWithUser} showClass={personal} onClick={() => onLessonClick?.(l, d)} />)}
                        {items.length > 0 && <div className="small muted">{timeOf(db, slot, isShortDay(db, d)).join("–")}</div>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {mode === "day" && (() => {
        const items = lessonsFor(date).sort((a, b) => a.slot - b.slot);
        const short = isShortDay(db, date);
        return (
          <div className="panel">
            <h3 style={{ textTransform: "capitalize" }}>{fmtDayLong(date)}{short && <span className="badge warn"> сокращённый день</span>}</h3>
            {events(date).map((e) => <div key={e.id} className="alert ok-box">{e.title}{e.note ? `. ${e.note}` : ""}</div>)}
            {!items.length && <p className="muted">В этот день уроков нет.</p>}
            {items.map((l, i) => {
              const [s, e] = timeOf(db, l.slot, short);
              const next = items[i + 1];
              const gap = next ? minutes(timeOf(db, next.slot, short)[0]) - minutes(e) : 0;
              return (
                <div key={i}>
                  <div className="day-row">
                    <div className="time">{s}<br /><span className="muted small">{e}</span></div>
                    <Lesson l={l} db={dbWithUser} showClass={personal} onClick={() => onLessonClick?.(l, date)} />
                  </div>
                  {next && gap > 0 && <div className="break">{gap >= 20 ? "Длинная перемена" : "Перемена"}, {gap} мин</div>}
                </div>
              );
            })}
          </div>
        );
      })()}
    </>
  );
}
