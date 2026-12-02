// Та же логика, что и на сервере (server/sched.js): уроки на дату с заменами и поиск конфликтов.
import { DAYS, SLOTS } from "./data.js";

export const teacherOf = (db, cls, subject) =>
  db.assignments.find((a) => a.cls === cls && a.subject === subject)?.teacher ?? null;

export function baseLessons(db, day) {
  const out = [];
  for (const cls of Object.keys(db.schedule || {})) {
    for (let slot = 0; slot < SLOTS; slot += 1) {
      const subject = db.schedule[cls]?.[day]?.[slot];
      if (!subject) continue;
      out.push({ cls, slot, subject, teacher: teacherOf(db, cls, subject), room: db.rooms?.[cls]?.[day]?.[slot] || "" });
    }
  }
  return out;
}

export const weekdayIndex = (date) => new Date(`${date}T00:00:00`).getDay() - 1; // 0 = понедельник

export function lessonsOn(db, date) {
  const wd = weekdayIndex(date);
  if (wd < 0 || wd > 4) return [];
  const subs = (db.substitutions || []).filter((s) => s.date === date || (s.status === "moved" && s.moveTo?.date === date));
  const out = [];
  for (const l of baseLessons(db, wd)) {
    let item = { ...l };
    let skip = false;
    for (const s of subs) {
      if (s.date !== date || s.cls !== l.cls || Number(s.slot) !== l.slot) continue;
      if (s.status === "active") item = { ...item, teacher: s.newTeacher || item.teacher, room: s.room || item.room, substituted: true, oldTeacher: l.teacher };
      if (s.status === "moved") skip = true;
    }
    if (!skip) out.push(item);
  }
  for (const s of subs) {
    if (s.status === "moved" && s.moveTo?.date === date) {
      out.push({ cls: s.cls, slot: Number(s.moveTo.slot), subject: s.subject, teacher: s.newTeacher || teacherOf(db, s.cls, s.subject), room: s.room || "", moved: true });
    }
  }
  return out;
}

export function findConflicts(lessons, label) {
  const found = [];
  for (let i = 0; i < lessons.length; i += 1) {
    for (let j = i + 1; j < lessons.length; j += 1) {
      const a = lessons[i], b = lessons[j];
      if (a.slot !== b.slot) continue;
      if (a.cls === b.cls) found.push({ key: `class|${label}|${a.slot}|${a.cls}`, type: "class", slot: a.slot, a, b });
      if (a.teacher && a.teacher === b.teacher) found.push({ key: `teacher|${label}|${a.slot}|${a.teacher}`, type: "teacher", slot: a.slot, a, b });
      if (a.room && a.room === b.room) found.push({ key: `room|${label}|${a.slot}|${a.room}`, type: "room", slot: a.slot, a, b });
    }
  }
  return found;
}

export const conflictsOn = (db, date) => findConflicts(lessonsOn(db, date), date);
export const regularConflicts = (db) => DAYS.flatMap((_, day) => findConflicts(baseLessons(db, day), `d${day}`));

export function describeConflict(db, c) {
  const name = (id) => db.staff.find((s) => s.id === id)?.name || "учитель";
  const when = c.key.split("|")[1];
  const label = /^d\d$/.test(when) ? DAYS[Number(when[1])] : when;
  if (c.type === "teacher") return `${name(c.a.teacher)} ведёт два урока одновременно (${label}, урок ${c.slot + 1}: ${c.a.cls} и ${c.b.cls})`;
  if (c.type === "room") return `Кабинет ${c.a.room} занят двумя классами (${label}, урок ${c.slot + 1}: ${c.a.cls} и ${c.b.cls})`;
  return `У класса ${c.a.cls} два урока одновременно (${label}, урок ${c.slot + 1})`;
}

// Проверка новой/изменённой замены до сохранения: возвращает текст ошибки или null
export function checkSubstitution(db, sub) {
  const wd = weekdayIndex(sub.date);
  if (wd < 0 || wd > 4) return "Замена возможна только в учебные дни (с понедельника по пятницу).";
  if (sub.status !== "cancelled" && !db.schedule[sub.cls]?.[wd]?.[sub.slot]) return `У класса ${sub.cls} нет урока в это время.`;
  const trial = { ...db, substitutions: [...(db.substitutions || []).filter((s) => s.id !== sub.id), sub] };
  const dates = [sub.date, ...(sub.moveTo?.date ? [sub.moveTo.date] : [])];
  for (const d of dates) {
    const known = new Set(conflictsOn(db, d).map((c) => c.key));
    const fresh = conflictsOn(trial, d).find((c) => !known.has(c.key));
    if (fresh) return describeConflict(db, fresh);
  }
  return null;
}

export const minutes = (hhmm) => { const [h, m] = String(hhmm).split(":").map(Number); return h * 60 + m; };
