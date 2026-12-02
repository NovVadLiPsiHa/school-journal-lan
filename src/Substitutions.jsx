import { useState } from "react";
import { DAYS, SLOTS, newId, todayISO, fmtShort } from "./data.js";
import { checkSubstitution, teacherOf, weekdayIndex } from "./sched-logic.js";
import { Modal, Field, Confirm } from "./ui.jsx";

const STATUS = { active: "Действует", cancelled: "Отменена", moved: "Урок перенесён" };
const nameOf = (db, id) => db.staff.find((s) => s.id === id)?.name ?? "—";

// Замены учителей: назначение, отмена, перенос урока. Записи не удаляются, только меняют статус (история замен).
export default function Substitutions({ db, update, user }) {
  const [form, setForm] = useState(null);
  const [moving, setMoving] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const [error, setError] = useState("");
  const classes = Object.keys(db.classes);
  const teachers = db.staff.filter((s) => s.role === "teacher");

  const openNew = () => { setError(""); setForm({ date: todayISO(), cls: classes[0] ?? "", slot: 0, newTeacher: "", room: "", note: "" }); };
  const lessonAt = (f) => {
    const wd = weekdayIndex(f.date);
    return wd >= 0 && wd <= 4 ? db.schedule[f.cls]?.[wd]?.[f.slot] ?? "" : "";
  };

  const save = () => {
    const subject = lessonAt(form);
    const sub = {
      id: newId("sub"), date: form.date, cls: form.cls, slot: Number(form.slot), subject, status: "active",
      oldTeacher: teacherOf(db, form.cls, subject), newTeacher: form.newTeacher, room: form.room.trim().slice(0, 12), note: form.note.trim().slice(0, 300),
      createdBy: user.id, createdAt: new Date().toISOString(),
    };
    if (!subject) return setError("У этого класса нет урока в выбранное время.");
    if (!sub.newTeacher) return setError("Выберите заменяющего учителя.");
    if (sub.newTeacher === sub.oldTeacher) return setError("Заменяющий учитель совпадает с основным.");
    const problem = checkSubstitution(db, sub);
    if (problem) return setError(`Конфликт расписания: ${problem}.`);
    update((d) => { d.substitutions.push(sub); });
    setForm(null);
  };

  const cancel = (id) => update((d) => { const s = d.substitutions.find((x) => x.id === id); if (s) { s.status = "cancelled"; s.cancelledAt = new Date().toISOString(); } });

  const saveMove = () => {
    const base = db.substitutions.find((s) => s.id === moving.id);
    const next = { ...base, status: "moved", moveTo: { date: moving.date, slot: Number(moving.slot) }, newTeacher: base.newTeacher || base.oldTeacher };
    const problem = checkSubstitution(db, next);
    if (problem) return setError(`Конфликт расписания: ${problem}.`);
    update((d) => { const s = d.substitutions.find((x) => x.id === moving.id); Object.assign(s, { status: "moved", moveTo: next.moveTo }); });
    setMoving(null);
  };

  const rows = [...db.substitutions].sort((a, b) => (b.date + b.slot).localeCompare(a.date + a.slot));
  return (
    <>
      <div className="section-head">
        <div><h2>Замены</h2><p className="muted">Конфликты по учителю, кабинету и классу проверяются до сохранения и ещё раз на сервере. Об изменениях уведомляются класс, родители и учителя.</p></div>
        <button onClick={openNew}>Назначить замену</button>
      </div>
      <div className="sheet">
        <table>
          <thead><tr><th>Дата</th><th>Класс</th><th>Урок</th><th>Предмет</th><th>Кто вёл</th><th>Кто заменяет</th><th>Кабинет</th><th>Статус</th><th /></tr></thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.id} className={s.status === "cancelled" ? "muted" : ""}>
                <td className="nowrap">{fmtShort(s.date)} {DAYS[weekdayIndex(s.date)] ?? ""}</td><td>{s.cls}</td><td>{Number(s.slot) + 1}</td><td>{s.subject}</td>
                <td>{nameOf(db, s.oldTeacher)}</td><td>{nameOf(db, s.newTeacher)}</td><td>{s.room || "—"}</td>
                <td><span className={`badge ${s.status === "active" ? "ok" : s.status === "moved" ? "warn" : ""}`}>{STATUS[s.status]}</span>
                  {s.moveTo && <div className="small muted">на {fmtShort(s.moveTo.date)}, урок {s.moveTo.slot + 1}</div>}</td>
                <td className="actions">
                  {s.status === "active" && <>
                    <button className="ghost" onClick={() => { setError(""); setMoving({ id: s.id, date: s.date, slot: s.slot }); }}>Перенести</button>
                    <button className="ghost" onClick={() => setCancelling(s.id)}>Отменить</button>
                  </>}
                </td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={9} className="empty">Замен пока не было.</td></tr>}
          </tbody>
        </table>
      </div>

      {form && (
        <Modal title="Назначить замену" onClose={() => setForm(null)} footer={<><button className="ghost" onClick={() => setForm(null)}>Отмена</button><button onClick={save}>Назначить</button></>}>
          {error && <div className="alert error-box">{error}</div>}
          <div className="form-grid">
            <Field label="Дата"><input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
            <Field label="Класс"><select value={form.cls} onChange={(e) => setForm({ ...form, cls: e.target.value })}>{classes.map((c) => <option key={c}>{c}</option>)}</select></Field>
            <Field label="Урок">
              <select value={form.slot} onChange={(e) => setForm({ ...form, slot: Number(e.target.value) })}>
                {Array.from({ length: SLOTS }, (_, i) => <option key={i} value={i}>{i + 1}{lessonAt({ ...form, slot: i }) ? `: ${lessonAt({ ...form, slot: i })}` : " (нет урока)"}</option>)}
              </select>
            </Field>
            <Field label="Заменяющий учитель"><select value={form.newTeacher} onChange={(e) => setForm({ ...form, newTeacher: e.target.value })}><option value="">Выберите…</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
            <Field label="Кабинет (необязательно)"><input value={form.room} maxLength={12} onChange={(e) => setForm({ ...form, room: e.target.value })} /></Field>
            <Field label="Комментарий"><input value={form.note} maxLength={300} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
      {moving && (
        <Modal title="Перенести урок" onClose={() => setMoving(null)} footer={<><button className="ghost" onClick={() => setMoving(null)}>Отмена</button><button onClick={saveMove}>Перенести</button></>}>
          {error && <div className="alert error-box">{error}</div>}
          <div className="form-grid">
            <Field label="Новая дата"><input type="date" value={moving.date} onChange={(e) => setMoving({ ...moving, date: e.target.value })} /></Field>
            <Field label="Новый урок"><select value={moving.slot} onChange={(e) => setMoving({ ...moving, slot: Number(e.target.value) })}>{Array.from({ length: SLOTS }, (_, i) => <option key={i} value={i}>{i + 1}</option>)}</select></Field>
          </div>
        </Modal>
      )}
      {cancelling && <Confirm title="Отменить замену" text="Урок вернётся к основному учителю. Запись останется в истории замен." confirmLabel="Отменить замену" onConfirm={() => cancel(cancelling)} onClose={() => setCancelling(null)} />}
    </>
  );
}
