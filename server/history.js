// Сравнение старого и нового состояния журнала: что именно изменилось.

const norm = (v) => (v == null ? '' : String(v));
const splitKey = (key) => {
  const i = key.indexOf('|');
  return [key.slice(0, i), key.slice(i + 1)];
};

function studentNames(state) {
  const map = new Map();
  for (const list of Object.values(state?.classes || {})) {
    for (const s of list || []) map.set(String(s.id), s.name);
  }
  return map;
}

// Все изменения оценок: за урок (lesson), за ДЗ (homework) и четвертных (quarter).
function diffGrades(oldState, newState) {
  const names = new Map([...studentNames(oldState), ...studentNames(newState)]);
  const rows = [];
  const keys = new Set([...Object.keys(oldState?.journal || {}), ...Object.keys(newState?.journal || {})]);
  for (const key of keys) {
    const o = oldState?.journal?.[key] || {};
    const n = newState?.journal?.[key] || {};
    const [cls, subject] = splitKey(key);
    const push = (sid, kind, period, a, b) => {
      if (norm(a) === norm(b)) return;
      rows.push({
        cls, subject, studentId: String(sid), studentName: names.get(String(sid)) || '',
        kind, period: String(period), oldValue: norm(a) || null, newValue: norm(b) || null,
      });
    };
    const sids = new Set([...Object.keys(o.marks || {}), ...Object.keys(n.marks || {})]);
    for (const sid of sids) {
      const dates = new Set([...Object.keys(o.marks?.[sid] || {}), ...Object.keys(n.marks?.[sid] || {})]);
      for (const d of dates) {
        const a = o.marks?.[sid]?.[d] || {};
        const b = n.marks?.[sid]?.[d] || {};
        push(sid, 'lesson', d, a.g, b.g);
        push(sid, 'homework', d, a.h, b.h);
      }
    }
    const aids = new Set([...Object.keys(o.att || {}), ...Object.keys(n.att || {})]);
    for (const sid of aids) {
      const dates = new Set([...Object.keys(o.att?.[sid] || {}), ...Object.keys(n.att?.[sid] || {})]);
      for (const d of dates) push(sid, 'attendance', d, o.att?.[sid]?.[d]?.s, n.att?.[sid]?.[d]?.s);
    }
    const qids = new Set([...Object.keys(o.quarters || {}), ...Object.keys(n.quarters || {})]);
    for (const sid of qids) {
      const qs = new Set([...Object.keys(o.quarters?.[sid] || {}), ...Object.keys(n.quarters?.[sid] || {})]);
      for (const q of qs) push(sid, 'quarter', q, o.quarters?.[sid]?.[q], n.quarters?.[sid]?.[q]);
    }
  }
  return rows;
}

const ids = (list) => new Set((list || []).map((x) => String(x.id)));
const added = (a, b) => [...b].filter((x) => !a.has(x));

// Крупные события для журнала действий: ученики, сотрудники, классы, расписание, нагрузка.
function summarizeState(oldState, newState) {
  const events = [];
  const flat = (st) => Object.entries(st?.classes || {}).flatMap(([cls, l]) => (l || []).map((s) => ({ ...s, cls })));
  const oldS = flat(oldState), newS = flat(newState);
  const oldIds = ids(oldS), newIds = ids(newS);
  const nameOf = (list, id) => list.find((s) => String(s.id) === id)?.name;

  const addedS = added(oldIds, newIds);
  if (addedS.length) {
    events.push({ action: 'students.add', objectType: 'student', objectId: addedS.slice(0, 5).join(','),
      details: { count: addedS.length, names: addedS.slice(0, 10).map((id) => nameOf(newS, id)) } });
  }
  const removedS = added(newIds, oldIds);
  if (removedS.length) {
    events.push({ action: 'students.remove', objectType: 'student', objectId: removedS.slice(0, 5).join(','),
      details: { count: removedS.length, names: removedS.slice(0, 10).map((id) => nameOf(oldS, id)) } });
  }
  // перевод между классами
  const moved = newS.filter((s) => { const old = oldS.find((o) => String(o.id) === String(s.id)); return old && old.cls !== s.cls; });
  if (moved.length) {
    events.push({ action: 'students.move', objectType: 'student', objectId: moved.slice(0, 5).map((s) => s.id).join(','),
      details: { count: moved.length, to: [...new Set(moved.map((s) => s.cls))] } });
  }

  const oldSt = ids(oldState?.staff), newSt = ids(newState?.staff);
  if (added(oldSt, newSt).length) events.push({ action: 'staff.add', objectType: 'staff', objectId: added(oldSt, newSt).join(','), details: { count: added(oldSt, newSt).length } });
  if (added(newSt, oldSt).length) events.push({ action: 'staff.remove', objectType: 'staff', objectId: added(newSt, oldSt).join(','), details: { count: added(newSt, oldSt).length } });

  const oldC = new Set(Object.keys(oldState?.classes || {})), newC = new Set(Object.keys(newState?.classes || {}));
  if (added(oldC, newC).length) events.push({ action: 'classes.add', objectType: 'class', objectId: added(oldC, newC).join(',') });
  if (added(newC, oldC).length) events.push({ action: 'classes.remove', objectType: 'class', objectId: added(newC, oldC).join(',') });

  for (const cls of new Set([...Object.keys(oldState?.schedule || {}), ...Object.keys(newState?.schedule || {})])) {
    if (JSON.stringify(oldState?.schedule?.[cls]) !== JSON.stringify(newState?.schedule?.[cls])) {
      events.push({ action: 'schedule.change', objectType: 'schedule', objectId: cls });
    }
  }
  if (JSON.stringify(oldState?.assignments) !== JSON.stringify(newState?.assignments)) {
    events.push({ action: 'assignments.change', objectType: 'assignments', details: { total: (newState?.assignments || []).length } });
  }
  const known = (a, b) => new Set((a || []).map((x) => String(x.id)));
  const oldAnn = known(oldState?.announcements);
  for (const a of newState?.announcements || []) {
    if (!oldAnn.has(String(a.id))) events.push({ action: 'announcements.add', objectType: 'announcement', objectId: a.id, details: { title: a.title } });
  }
  const oldSubs = new Map((oldState?.substitutions || []).map((x) => [String(x.id), x.status]));
  for (const x of newState?.substitutions || []) {
    if (oldSubs.get(String(x.id)) !== x.status) events.push({ action: 'substitutions.change', objectType: 'substitution', objectId: x.id, details: { cls: x.cls, date: x.date, status: x.status } });
  }
  const oldEv = known(oldState?.events);
  for (const e of newState?.events || []) {
    if (!oldEv.has(String(e.id))) events.push({ action: 'events.add', objectType: 'event', objectId: e.id, details: { title: e.title, date: e.date } });
  }
  const oldPar = known(oldState?.parents);
  for (const x of newState?.parents || []) {
    if (!oldPar.has(String(x.id))) events.push({ action: 'parents.add', objectType: 'parent', objectId: x.id });
  }
  return events;
}

module.exports = { diffGrades, summarizeState };
