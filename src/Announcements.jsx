import { useState } from "react";
import { ANN_CATEGORIES, ROLE_LABEL, newId, todayISO } from "./data.js";
import { Modal, Field, Confirm } from "./ui.jsx";

const ROLES = ["teacher", "student", "parent"];
const audienceText = (a, db) => {
  const x = a.audience || {};
  if (x.all) return "Вся школа";
  const parts = [];
  if (x.roles?.length) parts.push(x.roles.map((r) => ROLE_LABEL[r]).join(", "));
  if (x.classes?.length) parts.push(`классы: ${x.classes.join(", ")}`);
  return parts.join("; ") || "—";
};

export default function Announcements({ db, update, user, editable }) {
  const [form, setForm] = useState(null);
  const [removing, setRemoving] = useState(null);
  const classes = Object.keys(db.classes);
  const today = todayISO();
  const list = [...db.announcements].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.createdAt.localeCompare(a.createdAt));

  const openNew = () => setForm({ title: "", text: "", category: ANN_CATEGORIES[0], expiresAt: "", pinned: false, all: true, roles: [], classes: [] });
  const save = () => {
    if (!form.title.trim() || !form.text.trim()) return;
    if (!form.all && !form.roles.length && !form.classes.length) { setForm({ ...form, error: "Выберите получателей." }); return; }
    update((d) => {
      d.announcements.push({
        id: newId("ann"), title: form.title.trim().slice(0, 150), text: form.text.trim().slice(0, 3000), category: form.category,
        pinned: form.pinned, createdAt: new Date().toISOString(), expiresAt: form.expiresAt, authorId: user.id, authorName: user.name,
        audience: form.all ? { all: true } : { roles: form.roles, classes: form.classes },
      });
    });
    setForm(null);
  };
  const toggle = (key, value) => setForm((f) => ({ ...f, [key]: f[key].includes(value) ? f[key].filter((v) => v !== value) : [...f[key], value] }));

  return (
    <>
      <div className="section-head">
        <div><h2>Объявления</h2><p className="muted">{editable ? "Публикуйте объявления для всей школы, классов или групп пользователей." : "Объявления школы для вас."}</p></div>
        {editable && <button onClick={openNew}>Новое объявление</button>}
      </div>
      <div className="cards">
        {list.map((a) => {
          const expired = a.expiresAt && a.expiresAt < today;
          return (
            <article key={a.id} className={`card${a.pinned ? " pinned" : ""}${expired ? " expired" : ""}`}>
              <div className="card-top">
                <span className="badge">{a.category}</span>
                {a.pinned && <span className="badge warn">Закреплено</span>}
                {expired && <span className="badge">Срок истёк</span>}
              </div>
              <h3>{a.title}</h3>
              <p className="pre">{a.text}</p>
              <p className="muted small">{a.authorName}, {new Date(a.createdAt).toLocaleDateString("ru-RU")}{a.expiresAt ? `, действует до ${a.expiresAt.split("-").reverse().join(".")}` : ""}</p>
              {editable && (
                <>
                  <p className="muted small">Получатели: {audienceText(a, db)}</p>
                  <div className="inline">
                    <button className="ghost" onClick={() => update((d) => { const x = d.announcements.find((i) => i.id === a.id); x.pinned = !x.pinned; })}>{a.pinned ? "Открепить" : "Закрепить"}</button>
                    <button className="ghost" onClick={() => setRemoving(a.id)}>Удалить</button>
                  </div>
                </>
              )}
            </article>
          );
        })}
        {!list.length && <p className="empty">Объявлений нет.</p>}
      </div>

      {form && (
        <Modal title="Новое объявление" wide onClose={() => setForm(null)} footer={<><button className="ghost" onClick={() => setForm(null)}>Отмена</button><button onClick={save}>Опубликовать</button></>}>
          {form.error && <div className="alert error-box">{form.error}</div>}
          <div className="form-grid">
            <Field label="Заголовок"><input value={form.title} maxLength={150} onChange={(e) => setForm({ ...form, title: e.target.value })} autoFocus /></Field>
            <Field label="Категория"><select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{ANN_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
            <Field label="Действует до (необязательно)"><input type="date" value={form.expiresAt} min={today} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} /></Field>
            <label className="check"><input type="checkbox" checked={form.pinned} onChange={(e) => setForm({ ...form, pinned: e.target.checked })} /> Закрепить</label>
          </div>
          <Field label="Текст"><textarea rows={5} value={form.text} maxLength={3000} onChange={(e) => setForm({ ...form, text: e.target.value })} /></Field>
          <fieldset className="fieldset">
            <legend>Получатели</legend>
            <label className="check"><input type="checkbox" checked={form.all} onChange={(e) => setForm({ ...form, all: e.target.checked })} /> Вся школа</label>
            {!form.all && (
              <>
                <div className="chips">{ROLES.map((r) => <label key={r} className="check"><input type="checkbox" checked={form.roles.includes(r)} onChange={() => toggle("roles", r)} /> {ROLE_LABEL[r]}ы</label>)}</div>
                <div className="chips">{classes.map((c) => <label key={c} className="check"><input type="checkbox" checked={form.classes.includes(c)} onChange={() => toggle("classes", c)} /> Класс {c}</label>)}</div>
                <p className="muted small">Выбранный класс получает объявление вместе с учениками, их родителями и учителями класса.</p>
              </>
            )}
          </fieldset>
        </Modal>
      )}
      {removing && <Confirm title="Удалить объявление" text="Объявление исчезнет у всех получателей." danger confirmLabel="Удалить" onConfirm={() => update((d) => { d.announcements = d.announcements.filter((a) => a.id !== removing); })} onClose={() => setRemoving(null)} />}
    </>
  );
}
