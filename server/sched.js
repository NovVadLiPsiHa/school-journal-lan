'use strict';
// Логика расписания: уроки на дату с учётом замен и поиск конфликтов (учитель, кабинет, класс).
const SLOTS = 6;
const DAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт'];

const teacherOf = (state, cls, subject) =>
  (state.assignments || []).find((a) => a.cls === cls && a.subject === subject)?.teacher ?? null;

function baseLessons(state, day) {
  const out = [];
  for (const cls of Object.keys(state.schedule || {})) {
    for (let slot = 0; slot < SLOTS; slot += 1) {
      const subject = state.schedule[cls]?.[day]?.[slot];
      if (!subject) continue;
      out.push({ cls, slot, subject, teacher: teacherOf(state, cls, subject), room: state.rooms?.[cls]?.[day]?.[slot] || '' });
    }
  }
  return out;
}

const weekday = (date) => new Date(`${date}T00:00:00`).getDay();

function lessonsOn(state, date) {
  const wd = weekday(date);
  if (!(wd >= 1 && wd <= 5)) return [];
  const subs = (state.substitutions || []).filter((s) => s.date === date || (s.status === 'moved' && s.moveTo?.date === date));
  const out = [];
  for (const l of baseLessons(state, wd - 1)) {
    let item = { ...l };
    let skip = false;
    for (const s of subs) {
      if (s.date !== date || s.cls !== l.cls || Number(s.slot) !== l.slot) continue;
      if (s.status === 'active') item = { ...item, teacher: s.newTeacher || item.teacher, room: s.room || item.room, substituted: true };
      if (s.status === 'moved') skip = true;
    }
    if (!skip) out.push(item);
  }
  for (const s of subs) {
    if (s.status === 'moved' && s.moveTo?.date === date) {
      out.push({ cls: s.cls, slot: Number(s.moveTo.slot), subject: s.subject, teacher: s.newTeacher || teacherOf(state, s.cls, s.subject), room: s.room || '', moved: true });
    }
  }
  return out;
}

function findConflicts(lessons, label) {
  const found = [];
  for (let i = 0; i < lessons.length; i += 1) {
    for (let j = i + 1; j < lessons.length; j += 1) {
      const a = lessons[i], b = lessons[j];
      if (a.slot !== b.slot) continue;
      if (a.cls === b.cls) found.push({ key: `class|${label}|${a.slot}|${a.cls}`, type: 'class', slot: a.slot, a, b });
      if (a.teacher && a.teacher === b.teacher) found.push({ key: `teacher|${label}|${a.slot}|${a.teacher}`, type: 'teacher', slot: a.slot, a, b });
      if (a.room && a.room === b.room) found.push({ key: `room|${label}|${a.slot}|${a.room}`, type: 'room', slot: a.slot, a, b });
    }
  }
  return found;
}

const conflictsOn = (state, date) => findConflicts(lessonsOn(state, date), date);
const regularConflicts = (state) => DAYS.flatMap((_, day) => findConflicts(baseLessons(state, day), `d${day}`));

function describe(state, c) {
  const staff = (id) => (state.staff || []).find((s) => String(s.id) === String(id))?.name || 'учитель';
  const when = c.key.split('|')[1];
  const slotText = `урок ${c.slot + 1}`;
  if (c.type === 'teacher') return `${staff(c.a.teacher)} ведёт два урока одновременно (${when}, ${slotText}: ${c.a.cls} и ${c.b.cls}).`;
  if (c.type === 'room') return `Кабинет ${c.a.room} занят двумя классами (${when}, ${slotText}: ${c.a.cls} и ${c.b.cls}).`;
  return `У класса ${c.a.cls} два урока одновременно (${when}, ${slotText}).`;
}

module.exports = { SLOTS, DAYS, teacherOf, lessonsOn, conflictsOn, regularConflicts, describe };
