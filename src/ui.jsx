import { useEffect } from "react";

// Единое всплывающее окно (вместо системных confirm/prompt)
export function Modal({ title, onClose, children, footer, wide }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose?.();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={wide ? "modal wide" : "modal"} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Закрыть">×</button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Confirm({ title, text, confirmLabel = "Подтвердить", danger, onConfirm, onClose }) {
  return (
    <Modal title={title} onClose={onClose} footer={<>
      <button type="button" className="ghost" onClick={onClose}>Отмена</button>
      <button type="button" className={danger ? "danger" : ""} onClick={() => { onConfirm(); onClose(); }}>{confirmLabel}</button>
    </>}>
      <p>{text}</p>
    </Modal>
  );
}

export const Field = ({ label, children, hint }) => (
  <label className="field">{label}{children}{hint && <span className="field-hint">{hint}</span>}</label>
);

const PATHS = {
  summary: "M4 20V10m6 10V4m6 16v-7m4 7H2",
  journals: "M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4zm0 13a3 3 0 0 1 3-3h11",
  attendance: "M9 12l2 2 4-4m6 2a9 9 0 1 1-18 0 9 9 0 0 1 18 0z",
  schedule: "M8 3v3m8-3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z",
  substitutions: "M7 7h11l-3-3m3 3-3 3M17 17H6l3 3m-3-3 3-3",
  calendar: "M8 3v3m8-3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm4 7h2m3 0h2m-7 4h2",
  announcements: "M4 10v4h3l5 4V6L7 10H4zm13-1a4 4 0 0 1 0 6",
  comments: "M4 5h16v11H9l-5 4V5z",
  diary: "M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm3 5h6m-6 4h6",
  history: "M12 7v5l3 2M4 12a8 8 0 1 0 2.4-5.7L4 8m0-4v4h4",
  audit: "M12 3l8 3v6c0 4.5-3.4 7.7-8 9-4.6-1.3-8-4.5-8-9V6l8-3zm-3 9l2 2 4-4",
  backups: "M4 7c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zm0 0v10c0 1.7 3.6 3 8 3s8-1.3 8-3V7M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3",
  reports: "M7 8V4h10v4M6 17H4v-7h16v7h-2M7 14h10v6H7v-6z",
  excel: "M5 4h9l5 5v11H5V4zm4 6l5 6m0-6l-5 6",
  staff: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm-6 9a6 6 0 0 1 12 0M17 11a2.5 2.5 0 1 0 0-5m2 9a5 5 0 0 1 3 5",
  students: "M12 4 2 9l10 5 10-5-10-5zm-6 8v4c0 1 2.7 3 6 3s6-2 6-3v-4",
  parents: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm8 1a2.5 2.5 0 1 0 0-5M3 20a5 5 0 0 1 10 0m2 0a4 4 0 0 1 6 0",
  accounts: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-8 9a8 8 0 0 1 16 0",
  load: "M4 6h16M4 12h10M4 18h6",
  yearend: "M5 21V4m0 0h12l-2 4 2 4H5",
  settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm7.4-3a7.4 7.4 0 0 0-.1-1l2-1.6-2-3.4-2.4.8a7 7 0 0 0-1.7-1L15 3h-4l-.4 2.8a7 7 0 0 0-1.7 1l-2.4-.8-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2l-2 1.6 2 3.4 2.4-.8a7 7 0 0 0 1.7 1L11 21h4l.4-2.8a7 7 0 0 0 1.7-1l2.4.8 2-3.4-2-1.6c.1-.3.1-.7.1-1z",
  notifications: "M6 17V11a6 6 0 1 1 12 0v6l2 2H4l2-2zm4 4h4",
  sun: "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  moon: "M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z",
  menu: "M4 6h16M4 12h16M4 18h16",
};
export const Icon = ({ name, size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={PATHS[name] || PATHS.summary} />
  </svg>
);
