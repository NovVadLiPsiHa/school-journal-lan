'use strict';
// Права доступа ко всем данным журнала. Чистые функции без базы данных, чтобы их можно было проверять тестами.
const { conflictsOn, regularConflicts, describe, SLOTS } = require('./sched');

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const str = (x) => String(x);
const todayISO = () => new Date().toISOString().slice(0, 10);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o || {}, k);
const COMMENT_CATEGORIES = ['success', 'behavior', 'homework', 'attendance', 'general'];
const COMMENT_AUDIENCE = ['student', 'parent', 'both'];
const LIST_FIELDS = ['parents', 'comments', 'announcements', 'substitutions', 'events', 'shortDays', 'enrollments'];

function findPerson(state, id) {
  for (const s of state.staff || []) if (str(s.id) === str(id)) return { id: str(s.id), name: s.name, role: s.role };
  for (const [cls, list] of Object.entries(state.classes || {})) {
    for (const st of list || []) if (str(st.id) === str(id)) return { id: str(st.id), name: st.name, role: 'student', cls };
  }
  for (const p of state.parents || []) if (str(p.id) === str(id)) return { id: str(p.id), name: p.name, role: 'parent', children: (p.children || []).map(str) };
  return null;
}

const classOfStudent = (state, sid) => {
  for (const [cls, list] of Object.entries(state.classes || {})) if ((list || []).some((s) => str(s.id) === str(sid))) return cls;
  return null;
};
const parentsOf = (state, sid) => (state.parents || []).filter((p) => (p.children || []).map(str).includes(str(sid))).map((p) => str(p.id));

// Классы, к которым относится человек
function personClasses(state, person) {
  if (!person) return [];
  if (person.role === 'student') return person.cls ? [person.cls] : [];
  if (person.role === 'parent') return [...new Set((person.children || []).map((c) => classOfStudent(state, c)).filter(Boolean))];
  if (person.role === 'teacher') return [...new Set((state.assignments || []).filter((a) => str(a.teacher) === str(person.id)).map((a) => a.cls))];
  return Object.keys(state.classes || {});
}

function announcementVisible(state, a, person, today = todayISO()) {
  if (!person) return false;
  if (person.role === 'director' || person.role === 'deputy') return true;
  if (str(a.authorId) === str(person.id)) return true;
  if (a.expiresAt && a.expiresAt < today) return false;
  const aud = a.audience || {};
  if (aud.all) return true;
  if ((aud.roles || []).includes(person.role)) return true;
  const mine = personClasses(state, person);
  return (aud.classes || []).some((c) => mine.includes(c));
}

const eventVisible = (state, e, person) => {
  if (!person || person.role === 'director' || person.role === 'deputy') return true;
  if (!e.cls || e.cls === 'all') return true;
  return personClasses(state, person).includes(e.cls);
};

const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => obj && hasOwn(obj, k)).map((k) => [k, obj[k]]));

// ---------------- Что видит пользователь ----------------
function visibleState(full, user) {
  if (user.role === 'director' || user.role === 'deputy') return full;
  const person = findPerson(full, user.legacyId);
  if (!person) throw new Error('Не найден профиль пользователя для ограничения доступа.');
  const visible = { ...full, parents: [], comments: [], enrollments: [] };
  const today = todayISO();
  visible.announcements = (full.announcements || []).filter((a) => announcementVisible(full, a, person, today));
  visible.events = (full.events || []).filter((e) => eventVisible(full, e, person));

  if (user.role === 'teacher') {
    const assignments = (full.assignments || []).filter((a) => str(a.teacher) === str(person.id));
    const classNames = new Set(assignments.map((a) => a.cls));
    const keys = new Set(assignments.map((a) => `${a.cls}|${a.subject}`));
    const staffIds = new Set([str(person.id)]);
    for (const a of (full.assignments || []).filter((x) => classNames.has(x.cls))) staffIds.add(str(a.teacher));
    visible.staff = (full.staff || []).filter((s) => staffIds.has(str(s.id)));
    visible.classes = Object.fromEntries([...classNames].map((n) => [n, full.classes[n] || []]));
    visible.assignments = assignments;
    visible.schedule = pick(full.schedule, [...classNames]);
    visible.rooms = pick(full.rooms, [...classNames]);
    visible.journal = Object.fromEntries(Object.entries(full.journal || {}).filter(([k]) => keys.has(k)));
    visible.comments = (full.comments || []).filter((c) => str(c.authorId) === str(person.id));
    visible.substitutions = (full.substitutions || []).filter((s) => classNames.has(s.cls) || str(s.newTeacher) === str(person.id) || str(s.oldTeacher) === str(person.id));
    return visible;
  }

  if (user.role === 'student' || user.role === 'parent') {
    const kidIds = user.role === 'student' ? [str(person.id)] : (person.children || []);
    const kidSet = new Set(kidIds.map(str));
    const currentClasses = new Set(kidIds.map((k) => classOfStudent(full, k)).filter(Boolean));
    const oldClasses = new Set((full.enrollments || []).filter((e) => kidSet.has(str(e.studentId))).map((e) => e.cls));
    const allClasses = new Set([...currentClasses, ...oldClasses]);
    const assignments = (full.assignments || []).filter((a) => allClasses.has(a.cls));
    const staffIds = new Set(assignments.map((a) => str(a.teacher)));
    visible.staff = (full.staff || []).filter((s) => staffIds.has(str(s.id)));
    visible.classes = Object.fromEntries([...currentClasses].map((n) => [n, (full.classes[n] || []).filter((s) => kidSet.has(str(s.id)))]));
    visible.assignments = assignments;
    visible.schedule = pick(full.schedule, [...currentClasses]);
    visible.rooms = pick(full.rooms, [...currentClasses]);
    visible.substitutions = (full.substitutions || []).filter((s) => currentClasses.has(s.cls));
    visible.enrollments = (full.enrollments || []).filter((e) => kidSet.has(str(e.studentId)));
    if (user.role === 'parent') visible.parents = (full.parents || []).filter((p) => str(p.id) === str(person.id));
    const journal = {};
    for (const [key, entry] of Object.entries(full.journal || {})) {
      if (!allClasses.has(key.slice(0, key.indexOf('|')))) continue;
      const only = (map) => Object.fromEntries(Object.entries(map || {}).filter(([sid]) => kidSet.has(str(sid))));
      journal[key] = { ...entry, marks: only(entry.marks), quarters: only(entry.quarters), att: only(entry.att) };
    }
    visible.journal = journal;
    const allowed = user.role === 'student' ? ['student', 'both'] : ['parent', 'both'];
    visible.comments = (full.comments || []).filter((c) => kidSet.has(str(c.studentId)) && allowed.includes(c.audience));
    return visible;
  }
  throw new Error('Неизвестная роль пользователя.');
}

// ---------------- Кто и что может записать ----------------
function checkLists(state) {
  for (const key of LIST_FIELDS) {
    if (state[key] !== undefined && !Array.isArray(state[key])) throw new HttpError(400, `Поле «${key}» должно быть списком.`);
  }
  for (const key of ['rooms']) {
    if (state[key] !== undefined && (typeof state[key] !== 'object' || Array.isArray(state[key]))) throw new HttpError(400, `Поле «${key}» повреждено.`);
  }
}

function checkSubstitutions(current, next) {
  const ids = new Set((next.substitutions || []).map((s) => str(s.id)));
  for (const s of current.substitutions || []) {
    if (!ids.has(str(s.id))) throw new HttpError(400, 'Историю замен удалять нельзя: отмените замену, а не удаляйте её.');
  }
  for (const s of next.substitutions || []) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s.date)) || !Number.isInteger(Number(s.slot)) || s.slot < 0 || s.slot >= SLOTS) throw new HttpError(400, 'Замена заполнена неверно (дата или номер урока).');
    if (!['active', 'cancelled', 'moved'].includes(s.status)) throw new HttpError(400, 'Неизвестный статус замены.');
    if (s.status === 'moved' && !/^\d{4}-\d{2}-\d{2}$/.test(String(s.moveTo?.date))) throw new HttpError(400, 'Для переноса урока укажите новую дату.');
  }
  // новые и изменённые замены не должны создавать накладки
  const before = new Map((current.substitutions || []).map((s) => [str(s.id), JSON.stringify(s)]));
  const dates = new Set();
  for (const s of next.substitutions || []) {
    if (before.get(str(s.id)) === JSON.stringify(s)) continue;
    dates.add(s.date);
    if (s.moveTo?.date) dates.add(s.moveTo.date);
    const plain = (current.schedule?.[s.cls]?.[new Date(`${s.date}T00:00:00`).getDay() - 1] || [])[s.slot];
    if (s.status !== 'cancelled' && !plain) throw new HttpError(400, `У класса ${s.cls} нет урока в это время, замену назначить нельзя.`);
  }
  const problems = [];
  for (const date of dates) {
    const known = new Set(conflictsOn(current, date).map((c) => c.key));
    for (const c of conflictsOn(next, date)) if (!known.has(c.key)) problems.push(describe(next, c));
  }
  if (problems.length) throw new HttpError(409, `Конфликт расписания: ${problems[0]}`);
}

function checkScheduleConflicts(current, next) {
  const known = new Set(regularConflicts(current).map((c) => c.key));
  const fresh = regularConflicts(next).filter((c) => !known.has(c.key));
  if (fresh.length) throw new HttpError(409, `Конфликт расписания: ${describe(next, fresh[0])}`);
}

function sanitizeComment(state, c, person, mineClasses) {
  const studentId = str(c.studentId);
  const cls = classOfStudent(state, studentId);
  if (!cls || !mineClasses.has(cls)) throw new HttpError(403, 'Комментарии можно оставлять только ученикам своих классов.');
  const text = String(c.text || '').trim();
  if (!text || text.length > 2000) throw new HttpError(400, 'Текст комментария: от 1 до 2000 символов.');
  if (!COMMENT_CATEGORIES.includes(c.category)) throw new HttpError(400, 'Неизвестная категория комментария.');
  if (!COMMENT_AUDIENCE.includes(c.audience)) throw new HttpError(400, 'Укажите, кому адресован комментарий.');
  return {
    id: str(c.id).slice(0, 80), authorId: person.id, authorName: person.name, authorRole: 'teacher',
    studentId, cls, category: c.category, text, audience: c.audience, createdAt: new Date().toISOString(),
  };
}

function applyWrite(user, current, incoming) {
  checkLists(incoming);
  if (user.role === 'director') {
    const next = { ...incoming, enrollments: current.enrollments || [], academicYear: current.academicYear };
    checkSubstitutions(current, next);
    checkScheduleConflicts(current, next);
    // комментарии учителей нельзя переписать директором незаметно: берём их из текущего состояния
    next.comments = current.comments || [];
    return next;
  }
  if (user.role === 'deputy') {
    const next = { ...current };
    for (const k of ['schedule', 'assignments', 'rooms', 'lessonTimes', 'shortDays', 'events', 'announcements', 'substitutions']) {
      if (incoming[k] !== undefined) next[k] = incoming[k];
    }
    checkSubstitutions(current, next);
    checkScheduleConflicts(current, next);
    return next;
  }
  if (user.role === 'teacher') {
    const person = findPerson(current, user.legacyId);
    const mine = (current.assignments || []).filter((a) => str(a.teacher) === str(user.legacyId));
    const mineClasses = new Set(mine.map((a) => a.cls));
    const journal = { ...current.journal };
    for (const a of mine) {
      const key = `${a.cls}|${a.subject}`;
      if (hasOwn(incoming.journal, key)) journal[key] = incoming.journal[key];
    }
    const next = { ...current, journal };
    const known = new Set((current.comments || []).map((c) => str(c.id)));
    const added = [];
    for (const c of incoming.comments || []) {
      if (known.has(str(c.id))) continue;
      if (str(c.authorId) !== str(user.legacyId)) throw new HttpError(403, 'Нельзя писать комментарии от чужого имени.');
      added.push(sanitizeComment(current, c, person, mineClasses));
    }
    next.comments = [...(current.comments || []), ...added];
    return next;
  }
  throw new HttpError(403, 'У этой роли нет права изменять данные журнала.');
}

module.exports = {
  HttpError, findPerson, classOfStudent, parentsOf, personClasses, announcementVisible, eventVisible,
  visibleState, applyWrite, todayISO,
};
