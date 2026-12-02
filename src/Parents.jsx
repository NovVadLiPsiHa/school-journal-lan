import { useState } from "react";
import { newId } from "./data.js";
import { Modal, Field, Confirm } from "./ui.jsx";

// Родители: директор создаёт профиль и привязывает детей. Логин и пароль выдаются на вкладке «Учётные записи».
export default function Parents({ db, update }) {
  const [form, setForm] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [q, setQ] = useState("");
  const students = Object.entries(db.classes).flatMap(([cls, l]) => l.map((s) => ({ ...s, cls })));
  const nameOf = (id) => { const s = students.find((x) => x.id === id); return s ? `${s.name} (${s.cls})` : "—"; };

  const save = () => {
    const name = form.name.trim();
    if (name.length < 3 || !form.children.length) { setForm({ ...form, error: "Укажите ФИО и выберите хотя бы одного ребёнка." }); return; }
    update((d) => {
      if (form.id) { const p = d.parents.find((x) => x.id === form.id); p.name = name; p.children = form.children; }
      else d.parents.push({ id: newId("par"), name, children: form.children });
    });
    setForm(null);
  };
  const toggle = (id) => setForm((f) => ({ ...f, children: f.children.includes(id) ? f.children.filter((c) => c !== id) : [...f.children, id] }));
  const shown = students.filter((s) => !q || `${s.name} ${s.cls}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <>
      <div className="section-head">
        <div><h2>Родители</h2><p className="muted">Один родитель может быть связан с несколькими детьми. Родитель видит только своих детей.</p></div>
        <button onClick={() => setForm({ name: "", children: [], error: "" })}>Добавить родителя</button>
      </div>
      <div className="sheet"><table>
        <thead><tr><th className="name-col">Родитель</th><th>Дети</th><th /></tr></thead>
        <tbody>
          {db.parents.map((p) => (
            <tr key={p.id}><td className="name-col">{p.name}</td><td>{p.children.map(nameOf).join("; ")}</td>
              <td className="actions"><button className="ghost" onClick={() => setForm({ id: p.id, name: p.name, children: [...p.children], error: "" })}>Изменить</button>
                <button className="ghost" onClick={() => setRemoving(p.id)}>Удалить</button></td></tr>
          ))}
          {!db.parents.length && <tr><td colSpan={3} className="empty">Родителей пока нет.</td></tr>}
        </tbody>
      </table></div>
      <p className="muted small">После добавления родителя откройте «Учётные записи» и создайте ему логин и пароль с ролью «Родитель».</p>

      {form && (
        <Modal title={form.id ? "Изменить родителя" : "Новый родитель"} wide onClose={() => setForm(null)} footer={<><button className="ghost" onClick={() => setForm(null)}>Отмена</button><button onClick={save}>Сохранить</button></>}>
          {form.error && <div className="alert error-box">{form.error}</div>}
          <Field label="ФИО родителя"><input value={form.name} maxLength={120} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus /></Field>
          <Field label="Дети"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск по фамилии или классу" /></Field>
          <div className="pick-list">
            {shown.map((s) => <label key={s.id} className="check"><input type="checkbox" checked={form.children.includes(s.id)} onChange={() => toggle(s.id)} /> {s.name}, {s.cls}</label>)}
          </div>
          <p className="muted small">Выбрано детей: {form.children.length}</p>
        </Modal>
      )}
      {removing && <Confirm title="Удалить родителя" danger confirmLabel="Удалить" text="Профиль будет удалён. Если у родителя есть учётная запись, отключите её на вкладке «Учётные записи»." onConfirm={() => update((d) => { d.parents = d.parents.filter((p) => p.id !== removing); })} onClose={() => setRemoving(null)} />}
    </>
  );
}
