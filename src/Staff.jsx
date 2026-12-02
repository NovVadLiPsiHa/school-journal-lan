import { useState } from "react";
import { ROLE_LABEL, SUBJECTS } from "./data.js";

// mode="staff": директор управляет сотрудниками; mode="load": завуч распределяет нагрузку
export default function Staff({ db, update, mode }) {
  const teachers = db.staff.filter((s) => s.role === "teacher");
  const [name, setName] = useState("");
  const [role, setRole] = useState("teacher");
  const [a, setA] = useState({ teacher: teachers[0]?.id ?? "", cls: Object.keys(db.classes)[0], subject: SUBJECTS[0] });
  const [error, setError] = useState("");

  const addStaff = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    update((d) => d.staff.push({ id: "t" + Date.now(), name: name.trim(), role }));
    setName("");
  };

  const removeStaff = (id) => {
    if (!confirm("Удалить сотрудника и его нагрузку?")) return;
    update((d) => {
      d.staff = d.staff.filter((s) => s.id !== id);
      d.assignments = d.assignments.filter((x) => x.teacher !== id);
    });
  };

  const addLoad = (e) => {
    e.preventDefault();
    if (!a.teacher) return setError("Сначала добавьте учителя.");
    if (db.assignments.some((x) => x.cls === a.cls && x.subject === a.subject))
      return setError("Этот предмет в этом классе уже ведёт другой учитель.");
    setError("");
    update((d) => d.assignments.push({ ...a }));
  };

  if (mode === "staff")
    return (
      <>
        <div className="sheet">
          <table>
            <thead>
              <tr><th className="name-col">Сотрудник</th><th>Должность</th><th aria-label="Действия" /></tr>
            </thead>
            <tbody>
              {db.staff.map((s) => (
                <tr key={s.id}>
                  <td className="name-col">{s.name}</td>
                  <td>{ROLE_LABEL[s.role]}</td>
                  <td>
                    {s.role !== "director" && (
                      <button className="ghost" onClick={() => removeStaff(s.id)}>Удалить</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <form className="inline" onSubmit={addStaff}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Фамилия Имя Отчество" />
          <select value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="teacher">Учитель</option>
            <option value="deputy">Завуч</option>
          </select>
          <button>Добавить сотрудника</button>
        </form>
      </>
    );

  return (
    <>
      <div className="sheet">
        <table>
          <thead>
            <tr><th className="name-col">Учитель</th><th>Класс</th><th>Предмет</th><th aria-label="Действия" /></tr>
          </thead>
          <tbody>
            {db.assignments.map((x, i) => (
              <tr key={i}>
                <td className="name-col">{db.staff.find((s) => s.id === x.teacher)?.name}</td>
                <td>{x.cls}</td>
                <td>{x.subject}</td>
                <td>
                  <button className="ghost" onClick={() => update((d) => d.assignments.splice(i, 1))}>
                    Снять
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form className="inline" onSubmit={addLoad}>
        <select value={a.teacher} onChange={(e) => setA({ ...a, teacher: e.target.value })}>
          {teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <select value={a.cls} onChange={(e) => setA({ ...a, cls: e.target.value })}>
          {Object.keys(db.classes).map((c) => <option key={c}>{c}</option>)}
        </select>
        <select value={a.subject} onChange={(e) => setA({ ...a, subject: e.target.value })}>
          {SUBJECTS.map((s) => <option key={s}>{s}</option>)}
        </select>
        <button>Назначить</button>
      </form>
      {error && <p className="error">{error}</p>}
    </>
  );
}
