import { useState } from "react";
import {
  GRADES, HW_GRADES, FINAL_GRADES, QUARTERS, WORK_TYPES, yearGrade, avg, fmt, fmtShort, keyOf, entryOf, markOf,
} from "./data.js";
import { byWorkType, datesInQuarter } from "./stats.js";
import { Modal } from "./ui.jsx";

function Pick({ value, options, onChange, label, editable }) {
  const cls = `m-${value || "empty"}`;
  if (!editable) return <span className={`mark-pill ${cls}`}>{value || "·"}</span>;
  return (
    <select className={`mark ${cls}`} value={value} aria-label={label} onChange={(e) => onChange(e.target.value)}>
      {options.map((g) => <option key={g} value={g}>{g || "·"}</option>)}
    </select>
  );
}

function Grid({ db, update, cls, subject, editable }) {
  const entry = entryOf(db, cls, subject);
  const students = db.classes[cls] ?? [];
  const [newDate, setNewDate] = useState("");
  const [quarter, setQuarter] = useState("1");
  const [picked, setPicked] = useState([]);
  const [bulk, setBulk] = useState({ date: "", field: "g", grade: "5" });
  const [pending, setPending] = useState(null); // изменение существующей оценки ждёт причину
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState("");

  const edit = (fn, meta) =>
    update((d) => {
      const k = keyOf(cls, subject);
      d.journal[k] ??= { dates: [], hw: {}, marks: {}, quarters: {} };
      fn(d.journal[k]);
    }, meta);

  const applyMark = (sid, date, field, value, meta) =>
    edit((e) => {
      e.marks[sid] ??= {};
      const m = (e.marks[sid][date] ??= { g: "", h: "" });
      m[field] = value;
    }, meta);

  // Если оценка уже стояла и меняется, спрашиваем причину (необязательно). Сама запись в историю обязательна и делается сервером.
  const setMark = (sid, date, field, value) => {
    const old = markOf(entry, sid, date)[field];
    if (old && old !== value) { setPending({ sid, date, field, value, old }); setReason(""); return; }
    applyMark(sid, date, field, value);
  };

  const meta = (date) => entry.meta?.[date] ?? { type: "classwork", topic: "", comment: "" };
  const setMeta = (date, key, value) => edit((e) => { e.meta ??= {}; e.meta[date] = { ...{ type: "classwork", topic: "", comment: "" }, ...e.meta[date], [key]: value }; });
  const setHw = (date, text) => edit((e) => { if (text) e.hw[date] = text; else delete e.hw[date]; });
  const setFinal = (sid, q, value) => edit((e) => {
    e.quarters ??= {}; e.quarters[sid] ??= {};
    if (value) e.quarters[sid][q] = value; else delete e.quarters[sid][q];
  });

  const addDate = (ev) => {
    ev.preventDefault();
    if (!newDate || entry.dates.includes(newDate)) return;
    edit((e) => { e.dates.push(newDate); e.dates.sort(); e.meta ??= {}; e.meta[newDate] = { type: "classwork", topic: "", comment: "" }; });
    setNewDate("");
  };

  const applyBulk = () => {
    if (!bulk.date || !picked.length) { setNotice("Выберите дату и отметьте учеников галочками."); return; }
    let set = 0;
    edit((e) => {
      e.marks ??= {};
      for (const sid of picked) {
        const m = ((e.marks[sid] ??= {})[bulk.date] ??= { g: "", h: "" });
        if (!m[bulk.field]) { m[bulk.field] = bulk.grade; set += 1; }
      }
    });
    setNotice(`Готово. Уже стоявшие оценки не менялись.`);
  };

  const fillFromAverage = () => edit((e) => {
    e.quarters ??= {};
    const dates = datesInQuarter(db, quarter, e.dates);
    students.forEach((s) => {
      const a = avg(dates.map((d) => markOf(e, s.id, d).g));
      if (a == null || e.quarters[s.id]?.[quarter]) return;
      (e.quarters[s.id] ??= {})[quarter] = String(Math.floor(a + 0.5));
    });
  });

  const quarters = entry.quarters ?? {};
  const types = byWorkType(db, cls, subject);

  return (
    <>
      <div className="sheet">
        <table>
          <thead>
            <tr>
              {editable && <th rowSpan={2} aria-label="Выбор"><input type="checkbox" checked={picked.length === students.length && students.length > 0}
                onChange={(e) => setPicked(e.target.checked ? students.map((s) => s.id) : [])} aria-label="Выбрать всех" /></th>}
              <th rowSpan={2} className="name-col">Ученик</th>
              {entry.dates.map((d) => (
                <th key={d} colSpan={2} title={`${WORK_TYPES[meta(d).type]}${meta(d).topic ? `: ${meta(d).topic}` : ""}`}>{fmtShort(d)}</th>
              ))}
              <th rowSpan={2}>Ср. урок</th>
              <th rowSpan={2}>Ср. ДЗ</th>
            </tr>
            <tr className="sub">
              {entry.dates.flatMap((d) => [<th key={d + "g"}>урок</th>, <th key={d + "h"}>ДЗ</th>])}
            </tr>
          </thead>
          <tbody>
            {students.map((s) => {
              const ms = entry.dates.map((d) => markOf(entry, s.id, d));
              return (
                <tr key={s.id}>
                  {editable && <td><input type="checkbox" checked={picked.includes(s.id)} aria-label={`Выбрать ${s.name}`}
                    onChange={(e) => setPicked(e.target.checked ? [...picked, s.id] : picked.filter((x) => x !== s.id))} /></td>}
                  <td className="name-col">{s.name}</td>
                  {entry.dates.flatMap((d, i) => [
                    <td key={d + "g"}><Pick editable={editable} value={ms[i].g} options={GRADES} label={`${s.name}, ${fmtShort(d)}, урок`} onChange={(v) => setMark(s.id, d, "g", v)} /></td>,
                    <td key={d + "h"}><Pick editable={editable} value={ms[i].h} options={HW_GRADES} label={`${s.name}, ${fmtShort(d)}, домашнее задание`} onChange={(v) => setMark(s.id, d, "h", v)} /></td>,
                  ])}
                  <td className="avg">{fmt(avg(ms.map((m) => m.g)))}</td>
                  <td className="avg">{fmt(avg(ms.map((m) => m.h)))}</td>
                </tr>
              );
            })}
            {!entry.dates.length && <tr><td colSpan={4} className="empty">Уроков пока нет.{editable ? " Добавьте первый ниже." : ""}</td></tr>}
          </tbody>
        </table>
      </div>

      {editable && (
        <div className="panel">
          <div className="toolbar">
            <form className="inline" onSubmit={addDate}>
              <input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} aria-label="Дата урока" />
              <button>Добавить урок</button>
            </form>
            <div className="inline">
              <span className="muted small">Нескольким ученикам сразу:</span>
              <select value={bulk.date} onChange={(e) => setBulk({ ...bulk, date: e.target.value })} aria-label="Дата">
                <option value="">Дата…</option>
                {entry.dates.map((d) => <option key={d} value={d}>{fmtShort(d)}</option>)}
              </select>
              <select value={bulk.field} onChange={(e) => setBulk({ ...bulk, field: e.target.value, grade: "5" })} aria-label="Тип оценки">
                <option value="g">за урок</option><option value="h">за ДЗ</option>
              </select>
              <select value={bulk.grade} onChange={(e) => setBulk({ ...bulk, grade: e.target.value })} aria-label="Оценка">
                {(bulk.field === "g" ? GRADES : HW_GRADES).filter(Boolean).map((g) => <option key={g}>{g}</option>)}
              </select>
              <button type="button" onClick={applyBulk}>Поставить отмеченным ({picked.length})</button>
            </div>
          </div>
          {notice && <p className="muted small">{notice}</p>}
        </div>
      )}

      <h2>Уроки, работы и домашние задания</h2>
      <div className="sheet">
        <table>
          <thead><tr><th>Дата</th><th>Тип работы</th><th>Тема</th><th>Комментарий</th><th>Домашнее задание</th></tr></thead>
          <tbody>
            {entry.dates.map((d) => (
              <tr key={d}>
                <td className="nowrap">{fmtShort(d)}</td>
                <td>{editable ? (
                  <select value={meta(d).type} onChange={(e) => setMeta(d, "type", e.target.value)} aria-label="Тип работы">
                    {Object.entries(WORK_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>) : WORK_TYPES[meta(d).type]}</td>
                <td>{editable ? <input value={meta(d).topic} onChange={(e) => setMeta(d, "topic", e.target.value)} placeholder="Тема работы" maxLength={200} /> : meta(d).topic}</td>
                <td>{editable ? <input value={meta(d).comment} onChange={(e) => setMeta(d, "comment", e.target.value)} placeholder="Комментарий" maxLength={300} /> : meta(d).comment}</td>
                <td>{editable ? <input value={entry.hw[d] ?? ""} onChange={(e) => setHw(d, e.target.value)} placeholder="Что задано на дом" maxLength={500} /> : (entry.hw[d] || "не задано")}</td>
              </tr>
            ))}
            {!entry.dates.length && <tr><td colSpan={5} className="empty">Нет уроков.</td></tr>}
          </tbody>
        </table>
      </div>

      {types.length > 0 && (
        <>
          <h2>Успеваемость по типам работ</h2>
          <div className="sheet"><table>
            <thead><tr><th className="name-col">Тип работы</th><th>Оценок</th><th>Средний балл</th></tr></thead>
            <tbody>{types.map((t) => <tr key={t.type}><td className="name-col">{WORK_TYPES[t.type]}</td><td>{t.count}</td><td className="avg">{fmt(t.avg)}</td></tr>)}</tbody>
          </table></div>
        </>
      )}

      <h2>Итоговые оценки</h2>
      {editable && <p className="muted">Итог за четверть ставится вручную и не смешивается с текущими оценками. Средний балл (за даты выбранной четверти) показан как подсказка.</p>}
      {editable && (
        <div className="inline">
          <label className="inline-label">Четверть
            <select value={quarter} onChange={(e) => setQuarter(e.target.value)}>{QUARTERS.map((q) => <option key={q} value={q}>{q}-я</option>)}</select>
          </label>
          <button type="button" onClick={fillFromAverage}>Подставить по среднему (только пустые)</button>
        </div>
      )}
      <div className="sheet">
        <table>
          <thead><tr><th className="name-col">Ученик</th><th>Ср. балл</th>{QUARTERS.map((q) => <th key={q}>{q} чет.</th>)}<th>Год</th></tr></thead>
          <tbody>
            {students.map((s) => {
              const q = quarters[s.id] ?? {};
              return (
                <tr key={s.id}>
                  <td className="name-col">{s.name}</td>
                  <td className="avg">{fmt(avg(entry.dates.map((d) => markOf(entry, s.id, d).g)))}</td>
                  {QUARTERS.map((n) => (
                    <td key={n}><Pick editable={editable} value={q[n] ?? ""} options={FINAL_GRADES} label={`${s.name}, итог за ${n} четверть`} onChange={(v) => setFinal(s.id, n, v)} /></td>
                  ))}
                  <td className="avg">{yearGrade(q) || "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {pending && (
        <Modal title="Изменение оценки" onClose={() => setPending(null)} footer={<>
          <button type="button" className="ghost" onClick={() => setPending(null)}>Отмена</button>
          <button type="button" onClick={() => { applyMark(pending.sid, pending.date, pending.field, pending.value, { reason: reason.trim() }); setPending(null); }}>Сохранить изменение</button>
        </>}>
          <p>Оценка <strong>{pending.old}</strong> будет заменена на <strong>{pending.value || "пусто"}</strong>. Старое значение сохранится в истории оценок.</p>
          <label className="field">Причина изменения (необязательно)
            <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Например: исправлена ошибка при выставлении" autoFocus />
          </label>
        </Modal>
      )}
    </>
  );
}

export default function JournalTab({ db, update, user }) {
  const isTeacher = user.role === "teacher";
  const source = isTeacher ? db.assignments.filter((a) => a.teacher === user.id) : db.assignments;
  const pairs = source.map((a) => ({ key: keyOf(a.cls, a.subject), cls: a.cls, subject: a.subject }));
  const [sel, setSel] = useState(pairs[0]?.key ?? "");
  const cur = pairs.find((p) => p.key === sel) ?? pairs[0];
  if (!cur) return <p className="empty">Вам пока не назначены классы. Нагрузку назначает завуч.</p>;
  return (
    <>
      <div className="pickers">
        <label>Класс и предмет
          <select value={cur.key} onChange={(e) => setSel(e.target.value)}>
            {pairs.map((p) => <option key={p.key} value={p.key}>{p.cls}, {p.subject}</option>)}
          </select>
        </label>
        {!isTeacher && <p className="muted">Только просмотр: оценки выставляет учитель.</p>}
      </div>
      <Grid key={cur.key} db={db} update={update} cls={cur.cls} subject={cur.subject} editable={isTeacher} />
    </>
  );
}
