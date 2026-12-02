import { useState } from "react";
import { COMMENT_CATEGORIES, newId } from "./data.js";

const AUD = { student: "Ученику", parent: "Родителю", both: "Ученику и родителю" };

// Замечания и сообщения. Учитель пишет, ученик и родитель видят только адресованное им (проверяет сервер).
export default function Comments({ db, update, user }) {
  const isTeacher = user.role === "teacher";
  const [cls, setCls] = useState(Object.keys(db.classes)[0] ?? "");
  const [form, setForm] = useState({ studentId: "", category: "success", audience: "both", text: "" });
  const [filter, setFilter] = useState("");
  const [error, setError] = useState("");
  const students = Object.entries(db.classes).flatMap(([c, l]) => l.map((s) => ({ ...s, cls: c })));
  const nameOf = (id) => students.find((s) => s.id === id)?.name ?? "";

  const send = (e) => {
    e.preventDefault();
    const studentId = form.studentId || db.classes[cls]?.[0]?.id;
    if (!studentId || !form.text.trim()) { setError("Выберите ученика и напишите текст."); return; }
    setError("");
    update((d) => {
      d.comments.push({
        id: newId("cm"), authorId: user.id, authorName: user.name, authorRole: "teacher", studentId, cls,
        category: form.category, audience: form.audience, text: form.text.trim().slice(0, 2000), createdAt: new Date().toISOString(),
      });
    });
    setForm({ ...form, text: "" });
  };

  const list = [...db.comments].filter((c) => !filter || c.studentId === filter).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const choices = isTeacher || user.role === "director" || user.role === "deputy" ? students : students.filter((s) => db.comments.some((c) => c.studentId === s.id));

  return (
    <>
      <div className="section-head">
        <div><h2>{isTeacher ? "Замечания и комментарии" : "Сообщения от учителей"}</h2>
          <p className="muted">{isTeacher ? "Здесь ваши записи об учениках. Вы выбираете, кто их увидит: ученик, родитель или оба." : "Здесь только сообщения, адресованные вам."}</p></div>
      </div>

      {isTeacher && (
        <form className="panel" onSubmit={send}>
          <div className="form-grid">
            <label className="field">Класс<select value={cls} onChange={(e) => { setCls(e.target.value); setForm({ ...form, studentId: "" }); }}>{Object.keys(db.classes).map((c) => <option key={c}>{c}</option>)}</select></label>
            <label className="field">Ученик<select value={form.studentId || db.classes[cls]?.[0]?.id || ""} onChange={(e) => setForm({ ...form, studentId: e.target.value })}>{(db.classes[cls] ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            <label className="field">Категория<select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{Object.entries(COMMENT_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="field">Кому<select value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })}>{Object.entries(AUD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          </div>
          <label className="field">Текст<textarea rows={3} maxLength={2000} value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} placeholder="Например: отлично выступил на уроке" /></label>
          {error && <p className="error">{error}</p>}
          <button>Отправить</button>
        </form>
      )}

      {choices.length > 1 && (
        <div className="pickers"><label>Ученик<select value={filter} onChange={(e) => setFilter(e.target.value)}><option value="">Все</option>{choices.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label></div>
      )}
      <div className="cards">
        {list.map((c) => (
          <article key={c.id} className={`card cat-${c.category}`}>
            <div className="card-top"><span className="badge">{COMMENT_CATEGORIES[c.category]}</span><span className="muted small">{c.createdAt ? new Date(c.createdAt).toLocaleString("ru-RU") : ""}</span></div>
            <p className="pre">{c.text}</p>
            <p className="muted small">{c.authorName} об ученике {nameOf(c.studentId)}{isTeacher || user.role === "director" || user.role === "deputy" ? ` · видит: ${AUD[c.audience].toLowerCase()}` : ""}</p>
          </article>
        ))}
        {!list.length && <p className="empty">Сообщений пока нет.</p>}
      </div>
    </>
  );
}
