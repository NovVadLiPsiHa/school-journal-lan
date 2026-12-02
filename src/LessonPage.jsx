import { useState, useEffect } from "react";
import {
  DAYS, SLOTS, fmtDayLong, timeOf, isShortDay,
  GRADES, HW_GRADES, ATT, ATT_SHORT, keyOf, entryOf, markOf, attOf
} from "./data.js";
import { Icon } from "./ui.jsx";

const nameOf = (db, id) => db.staff.find((s) => s.id === id)?.name ?? "";

export default function LessonPage({ db, update, user, lesson, date, onBack }) {
  const { cls, subject, slot, teacher, room } = lesson;
  const entry = entryOf(db, cls, subject);
  const students = db.classes[cls] ?? [];
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  // Проверяем права: может ли пользователь редактировать этот урок
  const canEdit = user.role === "director" || user.role === "deputy" ||
    (user.role === "teacher" && db.assignments.some((a) => a.cls === cls && a.subject === subject && a.teacher === user.id));

  // Автоматически добавляем дату в журнал, если её нет
  useEffect(() => {
    if (!entry.dates.includes(date)) {
      update((d) => {
        const k = keyOf(cls, subject);
        d.journal[k] ??= { dates: [], hw: {}, marks: {}, quarters: {}, att: {} };
        const e = d.journal[k];
        if (!e.dates.includes(date)) {
          e.dates.push(date);
          e.dates.sort();
          e.meta ??= {};
          e.meta[date] = { type: "classwork", topic: "", comment: "" };
        }
        e.att ??= {};
      });
    }
  }, [db, update, cls, subject, date, entry.dates]);

  const setAttendance = (sid, patch) => {
    if (!canEdit) return;
    setSaving(true);
    update((d) => {
      const k = keyOf(cls, subject);
      const e = d.journal[k];
      e.att[sid] ??= {};
      const old = attOf(e, sid, date) ?? { s: "p", reason: "", note: "" };
      e.att[sid][date] = { ...old, ...patch };
    });
    setNotice("Сохранено");
    setTimeout(() => { setNotice(""); setSaving(false); }, 1000);
  };

  const setGrade = (sid, field, value) => {
    if (!canEdit) return;
    setSaving(true);
    update((d) => {
      const k = keyOf(cls, subject);
      const e = d.journal[k];
      e.marks[sid] ??= {};
      const m = (e.marks[sid][date] ??= { g: "", h: "" });
      m[field] = value;
    });
    setNotice("Сохранено");
    setTimeout(() => { setNotice(""); setSaving(false); }, 1000);
  };

  const [s, e] = timeOf(db, slot, isShortDay(db, date));
  const teacherName = nameOf(db, teacher);
  const dayName = new Date(`${date}T12:00:00`).toLocaleDateString("ru-RU", { weekday: "long" });

  return (
    <div className="lesson-page">
      <header className="lesson-page-header">
        <button type="button" className="icon-btn" onClick={onBack} aria-label="Назад к расписанию">
          <Icon name="menu" />
        </button>
        <div className="lesson-page-title">
          <h1>{subject}</h1>
          <div className="lesson-page-meta">
            <span>{cls}</span>
            <span>{dayName}, {fmtDayLong(date)}</span>
            <span>Урок {slot + 1} · {s}–{e}</span>
            <span>Учитель: {teacherName}{room ? `, каб. ${room}` : ""}</span>
          </div>
        </div>
        {saving && <div className="saving-indicator">Сохранение…</div>}
      </header>

      {notice && <div className="alert ok-box lesson-page-notice">{notice}</div>}

      <main className="lesson-page-content">
        {!canEdit && (
          <div className="alert warning-box" style={{ marginBottom: 16 }}>
            <Icon name="audit" /> Только просмотр. Редактировать может учитель этого предмета, завуч или директор.
          </div>
        )}

        <div className="sheet">
          <table className="lesson-page-table">
            <thead>
              <tr>
                <th className="name-col">Ученик</th>
                <th style={{ width: "140px" }}>Посещаемость</th>
                <th style={{ minWidth: "180px" }}>Причина</th>
                <th style={{ minWidth: "200px" }}>Комментарий</th>
                <th style={{ width: "120px" }}>Оценка за урок</th>
                <th style={{ width: "120px" }}>Оценка за ДЗ</th>
              </tr>
            </thead>
            <tbody>
              {students.map((st) => {
                const a = attOf(entry, st.id, date) ?? { s: "p", reason: "", note: "" };
                const m = markOf(entry, st.id, date);
                return (
                  <tr key={st.id}>
                    <td className="name-col">{st.name}</td>
                    <td>
                      <select
                        value={a.s}
                        className={`att att-${a.s}`}
                        onChange={(ev) => setAttendance(st.id, { s: ev.target.value })}
                        aria-label={`${st.name}: статус посещаемости`}
                        disabled={!canEdit}
                      >
                        {Object.entries(ATT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    </td>
                    <td>
                      <input
                        value={a.reason}
                        onChange={(ev) => setAttendance(st.id, { reason: ev.target.value })}
                        maxLength={200}
                        placeholder={a.s === "p" ? "—" : "Причина отсутствия/опоздания"}
                        disabled={!canEdit || a.s === "p"}
                        aria-label={`${st.name}: причина`}
                      />
                    </td>
                    <td>
                      <input
                        value={a.note}
                        onChange={(ev) => setAttendance(st.id, { note: ev.target.value })}
                        maxLength={300}
                        placeholder="Комментарий"
                        disabled={!canEdit}
                        aria-label={`${st.name}: комментарий`}
                      />
                    </td>
                    <td>
                      <select
                        value={m.g}
                        className={`mark m-${m.g || "empty"}`}
                        onChange={(ev) => setGrade(st.id, "g", ev.target.value)}
                        aria-label={`${st.name}: оценка за урок`}
                        disabled={!canEdit}
                      >
                        {GRADES.map((g) => <option key={g} value={g}>{g || "·"}</option>)}
                      </select>
                    </td>
                    <td>
                      <select
                        value={m.h}
                        className={`mark m-${m.h || "empty"}`}
                        onChange={(ev) => setGrade(st.id, "h", ev.target.value)}
                        aria-label={`${st.name}: оценка за ДЗ`}
                        disabled={!canEdit}
                      >
                        {HW_GRADES.map((g) => <option key={g} value={g}>{g || "·"}</option>)}
                      </select>
                    </td>
                  </tr>
                );
              })}
              {!students.length && <tr><td colSpan={6} className="empty">В классе нет учеников.</td></tr>}
            </tbody>
          </table>
        </div>

        <div className="lesson-page-footer">
          <p className="muted small">
            Знаки посещаемости: {Object.entries(ATT_SHORT).map(([k, v]) => `${v} — ${ATT[k].toLowerCase()}`).join("; ")}.
            Изменения автоматически сохраняются на сервере и попадают в историю оценок и журнал действий.
          </p>
        </div>
      </main>
    </div>
  );
}