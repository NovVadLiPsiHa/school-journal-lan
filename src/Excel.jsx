import { useState } from "react";
import { DAYS, SLOTS, SUBJECTS, ROLE_LABEL, QUARTERS, ATT, WORK_TYPES, attOf, newId, entryOf, markOf, yearGrade, fmt, avg } from "./data.js";
import { studentStats, attendanceOf } from "./stats.js";

// Защита от выполнения формул: строки, начинающиеся с = + - @, получают апостроф.
export const safe = (v) => (typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);

const SHEETS = {
  students: { name: "Ученики", head: ["Класс", "ФИО"] },
  teachers: { name: "Учителя", head: ["ФИО"] },
  assign: { name: "Назначения", head: ["Учитель", "Класс", "Предмет"] },
  schedule: { name: "Расписание", head: ["Класс", "День", "Урок", "Предмет", "Кабинет"] },
};

async function loadExcel() { return (await import("exceljs")).default; }

async function download(wb, file) {
  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: file });
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}

function addSheet(wb, name, head, rows) {
  const ws = wb.addWorksheet(name);
  ws.addRow(head).font = { bold: true };
  rows.forEach((r) => ws.addRow(r.map(safe)));
  ws.columns.forEach((c, i) => { c.width = Math.min(40, Math.max(head[i].length + 2, ...rows.map((r) => String(r[i] ?? "").length + 2))); });
  ws.views = [{ state: "frozen", ySplit: 1 }];
}

const exporters = {
  students: (db) => [["Ученики", SHEETS.students.head, Object.entries(db.classes).flatMap(([c, l]) => l.map((s) => [c, s.name]))]],
  teachers: (db) => [["Учителя", SHEETS.teachers.head, db.staff.filter((s) => s.role === "teacher").map((s) => [s.name])]],
  classes: (db) => [["Классы", ["Класс", "Учеников"], Object.entries(db.classes).map(([c, l]) => [c, l.length])]],
  assign: (db) => [["Назначения", SHEETS.assign.head, db.assignments.map((a) => [db.staff.find((s) => s.id === a.teacher)?.name ?? "", a.cls, a.subject])]],
  schedule: (db) => [["Расписание", SHEETS.schedule.head, Object.keys(db.schedule).flatMap((c) => DAYS.flatMap((_, d) => Array.from({ length: SLOTS }, (__, s) => {
    const subj = db.schedule[c]?.[d]?.[s]; return subj ? [c, DAYS[d], s + 1, subj, db.rooms?.[c]?.[d]?.[s] ?? ""] : null; }).filter(Boolean)))]],
  grades: (db) => [["Оценки", ["Класс", "Предмет", "Ученик", "Дата", "Тип работы", "Тема", "Оценка за урок", "Оценка за ДЗ"],
    Object.keys(db.journal).flatMap((k) => { const [c, subj] = [k.slice(0, k.indexOf("|")), k.slice(k.indexOf("|") + 1)]; const e = entryOf(db, c, subj);
      return (db.classes[c] ?? []).flatMap((s) => e.dates.map((d) => { const m = markOf(e, s.id, d); return (m.g || m.h) ? [c, subj, s.name, d, WORK_TYPES[e.meta?.[d]?.type] ?? "", e.meta?.[d]?.topic ?? "", m.g, m.h] : null; }).filter(Boolean)); })]],
  attendance: (db) => [["Посещаемость", ["Класс", "Предмет", "Ученик", "Дата", "Статус", "Причина", "Комментарий"],
    Object.keys(db.journal).flatMap((k) => { const [c, subj] = [k.slice(0, k.indexOf("|")), k.slice(k.indexOf("|") + 1)]; const e = entryOf(db, c, subj);
      return (db.classes[c] ?? []).flatMap((s) => e.dates.map((d) => { const a = attOf(e, s.id, d); return a && a.s !== "p" ? [c, subj, s.name, d, ATT[a.s], a.reason ?? "", a.note ?? ""] : null; }).filter(Boolean)); })]],
  finals: (db) => [["Итоговые оценки", ["Класс", "Предмет", "Ученик", ...QUARTERS.map((q) => `${q} четверть`), "Год"],
    Object.keys(db.journal).flatMap((k) => { const [c, subj] = [k.slice(0, k.indexOf("|")), k.slice(k.indexOf("|") + 1)]; const e = entryOf(db, c, subj);
      return (db.classes[c] ?? []).map((s) => { const q = e.quarters?.[s.id] ?? {}; return [c, subj, s.name, ...QUARTERS.map((n) => q[n] ?? ""), yearGrade(q)]; }); })]],
  analytics: (db) => [["Успеваемость", ["Класс", "Ученик", "Средний балл", "Посещаемость, %", "Пропусков", "Опозданий"],
    Object.entries(db.classes).flatMap(([c, l]) => l.map((s) => { const rows = studentStats(db, c, s.id); const a = attendanceOf(rows);
      return [c, s.name, Number(fmt(avg(rows.flatMap((r) => r.gAll))).replace("—", "")) || "", a.percent == null ? "" : Math.round(a.percent), a.absent, a.late]; }))]],
};

const EXPORTS = [
  ["students", "Ученики"], ["teachers", "Учителя"], ["classes", "Классы"], ["assign", "Назначения учителей"], ["schedule", "Расписание"],
  ["grades", "Оценки"], ["attendance", "Посещаемость"], ["finals", "Итоговые оценки"], ["analytics", "Аналитический отчёт"],
];

// ---------- Импорт: разбор и проверка файла до любых изменений ----------
const text = (cell) => String(cell?.text ?? cell?.value ?? "").trim();

async function parseFile(file, db) {
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const out = [];
  const classes = new Set(Object.keys(db.classes));
  const teacherNames = new Set(db.staff.filter((s) => s.role === "teacher").map((s) => s.name));
  const importedTeachers = new Set();
  const seen = new Set();

  const rowsOf = (key) => {
    const ws = wb.getWorksheet(SHEETS[key].name);
    if (!ws) return [];
    const head = SHEETS[key].head;
    const list = [];
    ws.eachRow((row, n) => { if (n === 1) return; list.push({ n, cells: head.map((_, i) => text(row.getCell(i + 1))) }); });
    return list.filter((r) => r.cells.some(Boolean));
  };
  const push = (sheet, n, status, message, data) => out.push({ sheet, n, status, message, data });
  const formula = (cells) => cells.some((c) => /^[=+@]/.test(c));

  for (const { n, cells: [name] } of rowsOf("teachers")) {
    if (!name) { push("Учителя", n, "error", "Не заполнено ФИО"); continue; }
    if (formula([name])) { push("Учителя", n, "error", "Значение похоже на формулу"); continue; }
    if (name.length > 120) { push("Учителя", n, "error", "ФИО длиннее 120 символов"); continue; }
    if (teacherNames.has(name) || importedTeachers.has(name)) { push("Учителя", n, "duplicate", "Такой учитель уже есть", { name }); continue; }
    importedTeachers.add(name); push("Учителя", n, "new", "Будет добавлен", { kind: "teacher", name });
  }
  for (const { n, cells: [cls, name] } of rowsOf("students")) {
    if (!cls || !name) { push("Ученики", n, "error", "Не заполнен класс или ФИО"); continue; }
    if (formula([cls, name])) { push("Ученики", n, "error", "Значение похоже на формулу"); continue; }
    if (!classes.has(cls)) { push("Ученики", n, "error", `Класса «${cls}» не существует`); continue; }
    if (name.length > 120) { push("Ученики", n, "error", "ФИО длиннее 120 символов"); continue; }
    const key = `${cls}|${name.toLowerCase()}`;
    if (seen.has(key) || (db.classes[cls] ?? []).some((s) => s.name.toLowerCase() === name.toLowerCase())) { push("Ученики", n, "duplicate", "Такой ученик уже есть в классе", { cls, name }); continue; }
    seen.add(key); push("Ученики", n, "new", "Будет добавлен", { kind: "student", cls, name });
  }
  for (const { n, cells: [teacher, cls, subject] } of rowsOf("assign")) {
    if (!teacher || !cls || !subject) { push("Назначения", n, "error", "Не заполнены поля"); continue; }
    if (!teacherNames.has(teacher) && !importedTeachers.has(teacher)) { push("Назначения", n, "error", `Учитель «${teacher}» не найден`); continue; }
    if (!classes.has(cls)) { push("Назначения", n, "error", `Класса «${cls}» не существует`); continue; }
    if (!SUBJECTS.includes(subject)) { push("Назначения", n, "error", `Неизвестный предмет «${subject}»`); continue; }
    const have = db.assignments.find((a) => a.cls === cls && a.subject === subject);
    const haveName = have && db.staff.find((s) => s.id === have.teacher)?.name;
    if (have && haveName === teacher) { push("Назначения", n, "duplicate", "Уже назначено", { teacher, cls, subject }); continue; }
    if (have) { push("Назначения", n, "overwrite", `Сейчас ведёт ${haveName}`, { kind: "assign", teacher, cls, subject }); continue; }
    push("Назначения", n, "new", "Будет добавлено", { kind: "assign", teacher, cls, subject });
  }
  for (const { n, cells: [cls, day, slot, subject, room] } of rowsOf("schedule")) {
    const d = DAYS.indexOf(day), s = Number(slot) - 1;
    if (!classes.has(cls) || d < 0 || !(s >= 0 && s < SLOTS)) { push("Расписание", n, "error", "Неверный класс, день или номер урока"); continue; }
    if (!subject || !SUBJECTS.includes(subject)) { push("Расписание", n, "error", `Неизвестный предмет «${subject}»`); continue; }
    if (formula([room]) || room.length > 12) { push("Расписание", n, "error", "Некорректный кабинет"); continue; }
    const cur = db.schedule[cls]?.[d]?.[s];
    if (cur === subject && (db.rooms?.[cls]?.[d]?.[s] ?? "") === room) { push("Расписание", n, "duplicate", "Без изменений", {}); continue; }
    push("Расписание", n, cur ? "overwrite" : "new", cur ? `Сейчас: ${cur}` : "Будет добавлено", { kind: "schedule", cls, d, s, subject, room });
  }
  if (!out.length) throw new Error("В файле нет листов «Ученики», «Учителя», «Назначения» или «Расписание» либо они пусты.");
  return out;
}

const LABEL = { new: "Новая", duplicate: "Повтор", error: "Ошибка", overwrite: "Заменит" };

export default function Excel({ db, update, canImport }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(null);
  const [replace, setReplace] = useState(false);
  const [message, setMessage] = useState("");

  const doExport = async (key, label) => {
    setBusy(key); setError("");
    try {
      const ExcelJS = await loadExcel();
      const wb = new ExcelJS.Workbook();
      exporters[key](db).forEach(([name, head, rows]) => addSheet(wb, name, head, rows));
      await download(wb, `${label}_${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch (e) { setError(`Не удалось создать файл: ${e.message}`); }
    setBusy("");
  };

  const doTemplate = async () => {
    const ExcelJS = await loadExcel();
    const wb = new ExcelJS.Workbook();
    Object.values(SHEETS).forEach((s) => addSheet(wb, s.name, s.head, []));
    await download(wb, "Шаблон_импорта.xlsx");
  };

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(""); setMessage(""); setPreview(null);
    if (file.size > 5 * 1024 * 1024) { setError("Файл больше 5 МБ."); return; }
    try { setPreview(await parseFile(file, db)); } catch (err) { setError(`Не удалось прочитать файл: ${err.message}`); }
  };

  const apply = () => {
    const rows = preview.filter((r) => r.status === "new" || (replace && r.status === "overwrite"));
    update((d) => {
      const idByName = (name) => d.staff.find((s) => s.role === "teacher" && s.name === name)?.id;
      rows.filter((r) => r.data.kind === "teacher").forEach((r) => d.staff.push({ id: newId("t"), name: r.data.name, role: "teacher" }));
      rows.filter((r) => r.data.kind === "student").forEach((r) => d.classes[r.data.cls].push({ id: newId("st"), name: r.data.name }));
      rows.filter((r) => r.data.kind === "assign").forEach((r) => {
        d.assignments = d.assignments.filter((a) => !(a.cls === r.data.cls && a.subject === r.data.subject));
        d.assignments.push({ teacher: idByName(r.data.teacher), cls: r.data.cls, subject: r.data.subject });
      });
      rows.filter((r) => r.data.kind === "schedule").forEach((r) => {
        const { cls, d: day, s, subject, room } = r.data;
        d.schedule[cls] ??= DAYS.map(() => Array(SLOTS).fill(""));
        d.rooms[cls] ??= DAYS.map(() => Array(SLOTS).fill(""));
        d.schedule[cls][day][s] = subject; d.rooms[cls][day][s] = room;
      });
    });
    setMessage(`Импортировано записей: ${rows.length}. Повторы, ошибки${replace ? "" : " и замены"} пропущены.`);
    setPreview(null);
  };

  const count = (st) => preview?.filter((r) => r.status === st).length ?? 0;
  return (
    <>
      <div className="section-head"><div><h2>Excel</h2><p className="muted">Выгрузка данных в .xlsx{canImport ? " и импорт списков с предварительным просмотром" : ""}. Значения, похожие на формулы, экранируются.</p></div></div>
      {error && <div className="alert error-box">{error}</div>}
      {message && <div className="alert ok-box">{message}</div>}
      <section className="panel">
        <h3>Экспорт</h3>
        <div className="chips">{EXPORTS.map(([k, l]) => <button key={k} className="ghost bordered" disabled={!!busy} onClick={() => doExport(k, l)}>{busy === k ? "Создаю…" : l}</button>)}</div>
      </section>
      {canImport && (
        <section className="panel">
          <h3>Импорт</h3>
          <p className="muted small">Листы: «Ученики» (Класс, ФИО), «Учителя» (ФИО), «Назначения» (Учитель, Класс, Предмет), «Расписание» (Класс, День, Урок, Предмет, Кабинет). Сначала вы увидите предварительный просмотр, данные не меняются до подтверждения.</p>
          <div className="inline"><input type="file" accept=".xlsx" onChange={onFile} aria-label="Файл Excel" /><button className="ghost bordered" onClick={doTemplate}>Скачать шаблон</button></div>
          {preview && (
            <>
              <div className="stats">
                <div className="stat">Новых<strong>{count("new")}</strong></div><div className="stat">Повторов<strong>{count("duplicate")}</strong></div>
                <div className="stat">Заменят существующее<strong>{count("overwrite")}</strong></div><div className="stat">Ошибок<strong>{count("error")}</strong></div>
              </div>
              <div className="sheet" style={{ maxHeight: 360, overflow: "auto" }}><table>
                <thead><tr><th>Лист</th><th>Строка</th><th>Результат</th><th>Пояснение</th></tr></thead>
                <tbody>{preview.map((r, i) => <tr key={i}><td>{r.sheet}</td><td>{r.n}</td><td><span className={`badge ${r.status === "new" ? "ok" : r.status === "error" ? "error" : r.status === "overwrite" ? "warn" : ""}`}>{LABEL[r.status]}</span></td><td>{r.message}</td></tr>)}</tbody>
              </table></div>
              {count("overwrite") > 0 && <label className="check"><input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} /> Заменить существующие значения ({count("overwrite")}). Без этой отметки они не изменятся.</label>}
              <div className="inline">
                <button onClick={apply} disabled={!count("new") && !(replace && count("overwrite"))}>Импортировать ({count("new") + (replace ? count("overwrite") : 0)})</button>
                <button className="ghost" onClick={() => setPreview(null)}>Отмена</button>
              </div>
            </>
          )}
        </section>
      )}
    </>
  );
}
