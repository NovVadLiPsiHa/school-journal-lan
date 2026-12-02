import { useState } from "react";
import { api } from "./api.js";
import { nextClassName, fmt, QUARTERS, yearGrade, avg } from "./data.js";
import { studentStats, overallAvg } from "./stats.js";
import { Modal } from "./ui.jsx";

const ACTIONS = { skip: "Не менять (исключить из перевода)", promote: "Перевести в следующий класс", retain: "Оставить в прежнем классе" };
const nextYear = (y) => { const [a, b] = String(y).split("/").map(Number); return a && b ? `${a + 1}/${b + 1}` : ""; };

export default function YearEnd({ db, reload }) {
  const classes = Object.keys(db.classes);
  const [cls, setCls] = useState(classes[0] ?? "");
  const [newYear, setNewYear] = useState(nextYear(db.academicYear));
  const [moves, setMoves] = useState({});
  const [confirm, setConfirm] = useState(false);
  const [skipBackup, setSkipBackup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(null);
  const [histId, setHistId] = useState("");

  const all = classes.flatMap((c) => (db.classes[c] ?? []).map((s) => ({ ...s, cls: c })));
  const move = (s) => moves[s.id] ?? { action: "skip", to: nextClassName(s.cls) };
  const setMove = (s, patch) => setMoves((m) => ({ ...m, [s.id]: { ...move(s), ...patch } }));
  const setAll = (list, action) => setMoves((m) => ({ ...m, ...Object.fromEntries(list.map((s) => [s.id, { ...move(s), action }])) }));
  const list = db.classes[cls] ?? [];
  const planned = all.map((s) => ({ s, m: move(s) }));
  const count = (a) => planned.filter((p) => p.m.action === a).length;

  const apply = async () => {
    setBusy(true); setError("");
    try {
      const body = { newYear, skipBackup, moves: planned.map(({ s, m }) => ({ studentId: s.id, action: m.action, to: m.to })) };
      const r = await api("/api/admin/year-end", { method: "POST", body: JSON.stringify(body) });
      setDone(r); setMoves({}); setConfirm(false);
      await reload();
    } catch (e) { setError(e.message); setConfirm(false); }
    setBusy(false);
  };

  const hist = db.enrollments.filter((e) => e.studentId === histId);

  return (
    <>
      <div className="section-head"><div><h2>Завершение учебного года</h2>
        <p className="muted">Текущий учебный год: <b>{db.academicYear}</b>. Оценки, четвертные результаты и посещаемость прошлых лет НЕ удаляются: они остаются в журнале старого класса, а у ученика появляется запись в истории обучения. Перед переводом автоматически создаётся резервная копия, сам перевод выполняется одной транзакцией.</p></div></div>
      {done && <div className="alert ok-box">Готово. Переведено: {done.summary.promoted}, оставлено: {done.summary.retained}, пропущено: {done.summary.skipped}.{done.summary.newClasses.length ? ` Созданы классы: ${done.summary.newClasses.join(", ")} (назначьте им учителей на вкладке «Нагрузка» и составьте расписание).` : ""}{done.backup ? ` Резервная копия: ${done.backup}.` : ""}</div>}
      {error && <div className="alert error-box">{error}</div>}

      <div className="pickers">
        <label>Класс<select value={cls} onChange={(e) => setCls(e.target.value)}>{classes.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>Новый учебный год<input value={newYear} onChange={(e) => setNewYear(e.target.value)} placeholder="2027/2028" /></label>
        <div className="inline">
          <button type="button" className="ghost" onClick={() => setAll(list, "promote")}>Перевести весь класс</button>
          <button type="button" className="ghost" onClick={() => setAll(all.filter((s) => s.cls), "promote")}>Перевести всю школу</button>
          <button type="button" className="ghost" onClick={() => setMoves({})}>Сбросить выбор</button>
        </div>
      </div>

      <div className="sheet"><table>
        <thead><tr><th className="name-col">Ученик</th><th>Средний балл</th>{QUARTERS.map((q) => <th key={q}>{q} чет.</th>)}<th>Год (итог)</th><th>Действие</th><th>В класс</th></tr></thead>
        <tbody>
          {list.map((s) => {
            const rows = studentStats(db, cls, s.id);
            const m = move({ ...s, cls });
            const yearAvg = avg(rows.map((r) => r.year));
            return (
              <tr key={s.id}>
                <td className="name-col">{s.name}</td><td className="avg">{fmt(overallAvg(rows))}</td>
                {QUARTERS.map((q) => <td key={q}>{fmt(avg(rows.map((r) => r.q[q] ?? "")))}</td>)}
                <td className="avg">{fmt(yearAvg)}</td>
                <td><select value={m.action} onChange={(e) => setMove({ ...s, cls }, { action: e.target.value })}>{Object.entries(ACTIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></td>
                <td><input className="room-input" value={m.to} disabled={m.action !== "promote"} maxLength={12} onChange={(e) => setMove({ ...s, cls }, { to: e.target.value })} /></td>
              </tr>
            );
          })}
        </tbody>
      </table></div>

      <div className="panel">
        <p>К выполнению по всей школе: перевести <b>{count("promote")}</b>, оставить <b>{count("retain")}</b>, не менять <b>{count("skip")}</b>.</p>
        <button disabled={busy || (!count("promote") && !count("retain"))} onClick={() => setConfirm(true)}>Выполнить перевод…</button>
      </div>

      <h2>История обучения ученика</h2>
      <div className="pickers"><label>Ученик<select value={histId} onChange={(e) => setHistId(e.target.value)}><option value="">Выберите…</option>{all.map((s) => <option key={s.id} value={s.id}>{s.name}, {s.cls}</option>)}</select></label></div>
      {histId && <div className="sheet"><table><thead><tr><th>Учебный год</th><th>Класс</th><th>Статус</th></tr></thead>
        <tbody>{hist.map((e, i) => <tr key={i}><td>{e.year}</td><td>{e.cls}</td><td>{{ enrolled: "Учился", promoted: "Переведён", retained: "Оставлен" }[e.status] ?? e.status}</td></tr>)}
          {!hist.length && <tr><td colSpan={3} className="empty">Записей нет: ученик ещё не участвовал в переводе.</td></tr>}</tbody></table></div>}

      {confirm && (
        <Modal title="Подтвердите перевод" onClose={() => setConfirm(false)} footer={<><button className="ghost" onClick={() => setConfirm(false)}>Отмена</button><button onClick={apply} disabled={busy}>{busy ? "Выполняю…" : "Выполнить перевод"}</button></>}>
          <p>Учебный год изменится на <b>{newYear}</b>. Перевести: {count("promote")}, оставить: {count("retain")}.</p>
          <ul><li>Сначала будет создана и проверена резервная копия.</li><li>Если на любом шаге произойдёт ошибка, перевод полностью откатится.</li><li>Старые оценки и посещаемость сохранятся.</li></ul>
          <label className="check"><input type="checkbox" checked={skipBackup} onChange={(e) => setSkipBackup(e.target.checked)} /> Продолжить без резервной копии (не рекомендуется)</label>
        </Modal>
      )}
    </>
  );
}
