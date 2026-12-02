import { useState } from "react";
import { EVENT_TYPES, newId, todayISO, addDays, mondayOf, fmtDayLong, fmtShort } from "./data.js";
import { lessonsOn } from "./sched-logic.js";
import { Modal, Field, Confirm } from "./ui.jsx";

const MONTHS = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
const WD = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const iso = (y, m, d) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

export default function Calendar({ db, update, user, editable }) {
  const [view, setView] = useState("month");
  const [date, setDate] = useState(todayISO());
  const [form, setForm] = useState(null);
  const [removing, setRemoving] = useState(null);
  const classes = Object.keys(db.classes);
  const y = Number(date.slice(0, 4)), m = Number(date.slice(5, 7)) - 1;

  const eventsOn = (d) => db.events.filter((e) => d >= e.date && d <= (e.endDate || e.date));
  const shift = (n) => setDate(view === "month" ? iso(y + Math.floor((m + n) / 12), ((m + n) % 12 + 12) % 12, 1) : addDays(date, view === "week" ? n * 7 : n));

  const openNew = (d = date) => setForm({ title: "", type: "event", date: d, endDate: "", cls: "all", note: "" });
  const save = () => {
    if (!form.title.trim()) return;
    update((d) => { d.events.push({ id: newId("ev"), title: form.title.trim().slice(0, 150), type: form.type, date: form.date, endDate: form.endDate && form.endDate > form.date ? form.endDate : "", cls: form.cls, note: form.note.trim().slice(0, 500), createdBy: user.id }); });
    setForm(null);
  };

  const Chip = ({ e }) => <div className={`ev ev-${e.type}`} title={`${EVENT_TYPES[e.type]}${e.note ? `: ${e.note}` : ""}`}>{e.title}</div>;

  const first = new Date(y, m, 1);
  const offset = (first.getDay() + 6) % 7;
  const days = new Date(y, m + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((offset + days) / 7) * 7 }, (_, i) => (i >= offset && i < offset + days ? i - offset + 1 : null));
  const week = Array.from({ length: 7 }, (_, i) => addDays(mondayOf(date), i));

  return (
    <>
      <div className="section-head">
        <div><h2>Календарь школы</h2><p className="muted">Каникулы, праздники, контрольные, экзамены, собрания и мероприятия.</p></div>
        {editable && <button onClick={() => openNew()}>Добавить событие</button>}
      </div>
      <div className="pickers">
        <div className="segmented">{[["month", "Месяц"], ["week", "Неделя"], ["day", "День"]].map(([id, l]) => <button key={id} type="button" className={view === id ? "on" : ""} onClick={() => setView(id)}>{l}</button>)}</div>
        <div className="inline">
          <button className="ghost" onClick={() => shift(-1)} aria-label="Назад">‹</button>
          <strong>{view === "month" ? `${MONTHS[m]} ${y}` : view === "week" ? `${fmtShort(week[0])} – ${fmtShort(week[6])}` : fmtDayLong(date)}</strong>
          <button className="ghost" onClick={() => shift(1)} aria-label="Вперёд">›</button>
          <button className="ghost" onClick={() => setDate(todayISO())}>Сегодня</button>
        </div>
      </div>

      {view === "month" && (
        <div className="cal">
          {WD.map((d) => <div key={d} className="cal-head">{d}</div>)}
          {cells.map((d, i) => {
            const id = d ? iso(y, m, d) : "";
            return (
              <div key={i} className={`cal-cell${!d ? " off" : ""}${id === todayISO() ? " today" : ""}`} onClick={() => d && (setDate(id), setView("day"))}>
                {d && <span className="cal-num">{d}</span>}
                {d && eventsOn(id).slice(0, 3).map((e) => <Chip key={e.id} e={e} />)}
                {d && eventsOn(id).length > 3 && <div className="small muted">ещё {eventsOn(id).length - 3}</div>}
              </div>
            );
          })}
        </div>
      )}

      {view === "week" && (
        <div className="cal week">
          {week.map((d, i) => (
            <div key={d} className={`cal-cell tall${d === todayISO() ? " today" : ""}`} onClick={() => { setDate(d); setView("day"); }}>
              <span className="cal-num">{WD[i]} {fmtShort(d)}</span>{eventsOn(d).map((e) => <Chip key={e.id} e={e} />)}
            </div>
          ))}
        </div>
      )}

      {view === "day" && (
        <div className="panel">
          <h3 style={{ textTransform: "capitalize" }}>{fmtDayLong(date)}</h3>
          {eventsOn(date).map((e) => (
            <div key={e.id} className="day-row">
              <Chip e={e} />
              <span className="muted small">{EVENT_TYPES[e.type]}{e.cls && e.cls !== "all" ? `, ${e.cls}` : ""}{e.note ? ` · ${e.note}` : ""}</span>
              {editable && <button className="ghost" onClick={() => setRemoving(e.id)}>Удалить</button>}
            </div>
          ))}
          {!eventsOn(date).length && <p className="muted">Событий нет.</p>}
          <h4>Уроки в этот день</h4>
          {(user.role === "teacher" ? lessonsOn(db, date).filter((l) => l.teacher === user.id) : lessonsOn(db, date)).sort((a, b) => a.cls.localeCompare(b.cls) || a.slot - b.slot)
            .map((l, i) => <div key={i} className="small">{l.cls}: {l.slot + 1}. {l.subject}{l.substituted ? " (замена)" : ""}</div>)}
          {!lessonsOn(db, date).length && <p className="muted small">Уроков по расписанию нет.</p>}
          {editable && <button onClick={() => openNew(date)}>Добавить событие на этот день</button>}
        </div>
      )}

      {form && (
        <Modal title="Новое событие" onClose={() => setForm(null)} footer={<><button className="ghost" onClick={() => setForm(null)}>Отмена</button><button onClick={save}>Сохранить</button></>}>
          <div className="form-grid">
            <Field label="Название"><input value={form.title} maxLength={150} onChange={(e) => setForm({ ...form, title: e.target.value })} autoFocus /></Field>
            <Field label="Тип"><select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>{Object.entries(EVENT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            <Field label="Дата"><input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
            <Field label="Дата окончания (если несколько дней)"><input type="date" value={form.endDate} min={form.date} onChange={(e) => setForm({ ...form, endDate: e.target.value })} /></Field>
            <Field label="Для кого"><select value={form.cls} onChange={(e) => setForm({ ...form, cls: e.target.value })}><option value="all">Вся школа</option>{classes.map((c) => <option key={c}>{c}</option>)}</select></Field>
            <Field label="Примечание"><input value={form.note} maxLength={500} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
      {removing && <Confirm title="Удалить событие" text="Событие исчезнет из календаря." danger confirmLabel="Удалить" onConfirm={() => update((d) => { d.events = d.events.filter((e) => e.id !== removing); })} onClose={() => setRemoving(null)} />}
    </>
  );
}
