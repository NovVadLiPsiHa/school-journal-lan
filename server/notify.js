'use strict';
// Уведомления рассчитываются сервером по разнице между старым и новым состоянием.
const { announcementVisible, personClasses, parentsOf, classOfStudent } = require('./access');

const str = (x) => String(x);
const cut = (text, n) => (String(text).length > n ? `${String(text).slice(0, n - 1)}…` : String(text));
const KIND = { lesson: 'за урок', homework: 'за домашнее задание', quarter: 'итог за четверть', attendance: 'посещаемость' };
const ATT = { p: 'присутствовал', a: 'отсутствовал', l: 'опоздал', e: 'уважительный пропуск' };
const CATEGORY = { success: 'Успехи', behavior: 'Поведение', homework: 'Домашние задания', attendance: 'Посещаемость', general: 'Общее замечание' };
const fmtDate = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}` : iso);

function everyone(state) {
  const people = [];
  for (const s of state.staff || []) people.push({ id: str(s.id), role: s.role });
  for (const [cls, list] of Object.entries(state.classes || {})) for (const st of list || []) people.push({ id: str(st.id), role: 'student', cls });
  for (const p of state.parents || []) people.push({ id: str(p.id), role: 'parent', children: (p.children || []).map(str) });
  return people;
}

// Ученики класса, их родители и учителя класса
function classAudience(state, cls, extraTeachers = []) {
  const ids = new Set();
  for (const st of state.classes?.[cls] || []) { ids.add(str(st.id)); parentsOf(state, st.id).forEach((p) => ids.add(p)); }
  for (const a of state.assignments || []) if (a.cls === cls && a.teacher) ids.add(str(a.teacher));
  extraTeachers.filter(Boolean).forEach((t) => ids.add(str(t)));
  return ids;
}
const studentAudience = (state, sid) => new Set([str(sid), ...parentsOf(state, sid)]);

function computeNotifications(oldState, newState, gradeChanges, actor) {
  const rows = [];
  const add = (ids, type, title, body, link) => {
    for (const to of ids) if (to && str(to) !== str(actor?.legacyId)) rows.push({ to: str(to), type, title: cut(title, 200), body: cut(body, 500), link });
  };

  for (const c of gradeChanges) {
    const to = studentAudience(newState, c.studentId);
    const period = c.kind === 'quarter' ? `${c.period} четверть` : fmtDate(c.period);
    const val = (v) => (c.kind === 'attendance' ? (ATT[v] || '—') : (v || '—'));
    if (c.kind === 'attendance') add(to, 'attendance', `Посещаемость: ${c.subject}`, `${c.studentName}, ${period}: ${val(c.newValue)}`, 'diary');
    else if (!c.oldValue) add(to, 'grade', c.kind === 'quarter' ? `Итоговая оценка: ${c.subject}` : `Новая оценка: ${c.subject}`, `${c.studentName}, ${KIND[c.kind]}, ${period}: ${val(c.newValue)}`, 'diary');
    else add(to, 'grade_changed', `Оценка изменена: ${c.subject}`, `${c.studentName}, ${KIND[c.kind]}, ${period}: ${val(c.oldValue)} → ${val(c.newValue)}`, 'diary');
  }

  for (const [key, entry] of Object.entries(newState.journal || {})) {
    const oldEntry = oldState.journal?.[key] || {};
    const cls = key.slice(0, key.indexOf('|'));
    const subject = key.slice(key.indexOf('|') + 1);
    for (const [date, text] of Object.entries(entry.hw || {})) {
      if (text && (oldEntry.hw || {})[date] !== text) add(classAudience(newState, cls), 'homework', `Домашнее задание: ${subject}`, `${fmtDate(date)}: ${text}`, 'diary');
    }
  }

  const knownComments = new Set((oldState.comments || []).map((c) => str(c.id)));
  for (const c of newState.comments || []) {
    if (knownComments.has(str(c.id))) continue;
    const ids = new Set();
    if (c.audience === 'student' || c.audience === 'both') ids.add(str(c.studentId));
    if (c.audience === 'parent' || c.audience === 'both') parentsOf(newState, c.studentId).forEach((p) => ids.add(p));
    add(ids, 'comment', `Комментарий: ${CATEGORY[c.category] || 'сообщение'}`, `${c.authorName}: ${c.text}`, 'comments');
  }

  const knownAnn = new Set((oldState.announcements || []).map((a) => str(a.id)));
  for (const a of newState.announcements || []) {
    if (knownAnn.has(str(a.id))) continue;
    const ids = everyone(newState).filter((p) => p.role !== 'director' && p.role !== 'deputy' || a.audience?.all)
      .filter((p) => announcementVisible(newState, a, { ...p, children: p.children, cls: p.cls }, '0000-00-00')).map((p) => p.id);
    add(ids, 'announcement', `Объявление: ${a.title}`, a.text, 'announcements');
  }

  for (const cls of new Set([...Object.keys(oldState.schedule || {}), ...Object.keys(newState.schedule || {})])) {
    const changed = JSON.stringify(oldState.schedule?.[cls]) !== JSON.stringify(newState.schedule?.[cls])
      || JSON.stringify(oldState.rooms?.[cls]) !== JSON.stringify(newState.rooms?.[cls]);
    if (changed && oldState.schedule?.[cls]) add(classAudience(newState, cls), 'schedule', `Изменено расписание ${cls}`, 'Откройте расписание, чтобы посмотреть изменения.', 'schedule');
  }
  if (JSON.stringify(oldState.lessonTimes) !== JSON.stringify(newState.lessonTimes) || JSON.stringify(oldState.shortDays) !== JSON.stringify(newState.shortDays)) {
    add(everyone(newState).map((p) => p.id), 'schedule', 'Изменено расписание звонков', 'Проверьте время уроков и сокращённые дни.', 'schedule');
  }

  const oldSubs = new Map((oldState.substitutions || []).map((s) => [str(s.id), s]));
  for (const s of newState.substitutions || []) {
    const before = oldSubs.get(str(s.id));
    if (before && before.status === s.status && before.newTeacher === s.newTeacher && before.room === s.room && JSON.stringify(before.moveTo) === JSON.stringify(s.moveTo)) continue;
    const label = { active: 'Замена учителя', cancelled: 'Замена отменена', moved: 'Урок перенесён' }[s.status];
    const body = `${s.cls}, ${s.subject}, ${fmtDate(s.date)}, урок ${Number(s.slot) + 1}${s.room ? `, кабинет ${s.room}` : ''}${s.moveTo ? `. Новое время: ${fmtDate(s.moveTo.date)}, урок ${Number(s.moveTo.slot) + 1}` : ''}`;
    add(classAudience(newState, s.cls, [s.newTeacher, s.oldTeacher]), 'substitution', `${label}: ${s.subject}`, body, 'schedule');
  }

  const knownEv = new Set((oldState.events || []).map((e) => str(e.id)));
  for (const e of newState.events || []) {
    if (knownEv.has(str(e.id))) continue;
    const ids = !e.cls || e.cls === 'all' ? everyone(newState).map((p) => p.id) : classAudience(newState, e.cls);
    add(ids, 'event', `Событие: ${e.title}`, `${fmtDate(e.date)}${e.note ? `. ${e.note}` : ''}`, 'calendar');
  }

  const seen = new Set();
  return rows.filter((r) => { const k = `${r.to}|${r.type}|${r.title}|${r.body}`; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 3000);
}

module.exports = { computeNotifications };
