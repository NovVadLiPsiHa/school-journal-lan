import { useCallback, useEffect, useState } from "react";
import { api, fmtDateTime } from "./api.js";

const ICON = { grade: "★", grade_changed: "✎", attendance: "✓", homework: "✎", comment: "✉", announcement: "📣", schedule: "🗓", substitution: "⇄", event: "★" };

export default function Notifications({ onNavigate, onChanged }) {
  const [rows, setRows] = useState([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await api("/api/notifications?limit=100");
      setRows(data.rows); setUnread(data.unread); onChanged?.(data.unread);
    } catch (e) { setError(e.message); }
    setLoading(false);
  }, [onChanged]);
  useEffect(() => { load(); }, [load]);

  const readAll = async () => { await api("/api/notifications/read", { method: "POST", body: JSON.stringify({ all: true }) }); load(); };
  const open = async (n) => {
    if (!n.IsRead) { try { await api("/api/notifications/read", { method: "POST", body: JSON.stringify({ ids: [n.NotificationId] }) }); } catch {} }
    if (n.Link) onNavigate(n.Link); else load();
  };

  return (
    <>
      <div className="section-head">
        <div><h2>Уведомления</h2><p className="muted">Непрочитанных: {unread}. Здесь только ваши уведомления.</p></div>
        <button className="ghost" onClick={readAll} disabled={!unread}>Отметить все прочитанными</button>
      </div>
      {error && <div className="alert error-box">{error}</div>}
      <div className="notes">
        {rows.map((n) => (
          <button key={n.NotificationId} type="button" className={`note${n.IsRead ? "" : " unread"}`} onClick={() => open(n)}>
            <span className="note-icon">{ICON[n.Type] || "•"}</span>
            <span className="note-main"><strong>{n.Title}</strong><span className="muted small">{n.Body}</span></span>
            <span className="muted small nowrap">{fmtDateTime(n.CreatedAt)}</span>
          </button>
        ))}
        {!rows.length && <p className="empty">{loading ? "Загрузка…" : "Уведомлений пока нет."}</p>}
      </div>
    </>
  );
}
