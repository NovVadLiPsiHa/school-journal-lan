// Статистика считается только по реальным данным журнала.
import { avg, entryOf, markOf, attOf, yearGrade, QUARTERS } from "./data.js";

export const subjectsOfClass = (db, cls) => [...new Set(db.assignments.filter((a) => a.cls === cls).map((a) => a.subject))];

export const datesInQuarter = (db, q, dates) => {
  const r = db.quarters?.[q];
  return r?.from && r?.to ? dates.filter((d) => d >= r.from && d <= r.to) : dates;
};

// Показатели ученика по одному предмету; quarter = "1".."4" или null (за всё время)
export function subjectStats(db, cls, sid, subject, quarter = null) {
  const e = entryOf(db, cls, subject);
  const dates = quarter ? datesInQuarter(db, quarter, e.dates) : e.dates;
  const marks = dates.map((d) => markOf(e, sid, d));
  const g = marks.map((m) => m.g).filter((v) => ["2", "3", "4", "5"].includes(v));
  const h = marks.map((m) => m.h).filter((v) => ["2", "3", "4", "5"].includes(v));
  const atts = dates.map((d) => attOf(e, sid, d)?.s ?? "p");
  const q = e.quarters?.[sid] ?? {};
  return {
    subject, g: avg(g), h: avg(h), gCount: g.length, hCount: h.length,
    gAll: g, hAll: h, q, year: yearGrade(q), lessons: dates.length,
    absent: atts.filter((a) => a === "a").length, late: atts.filter((a) => a === "l").length, excused: atts.filter((a) => a === "e").length,
  };
}

export const studentStats = (db, cls, sid, quarter = null) =>
  subjectsOfClass(db, cls).map((s) => subjectStats(db, cls, sid, s, quarter));

export function attendanceOf(rows) {
  const total = rows.reduce((a, r) => a + r.lessons, 0);
  const absent = rows.reduce((a, r) => a + r.absent, 0);
  const late = rows.reduce((a, r) => a + r.late, 0);
  const excused = rows.reduce((a, r) => a + r.excused, 0);
  return { total, absent, late, excused, unexcused: absent, percent: total ? ((total - absent - excused) / total) * 100 : null };
}

export const overallAvg = (rows) => avg(rows.flatMap((r) => r.gAll));
export const distribution = (grades) => ["5", "4", "3", "2"].map((v) => ({ label: v, value: grades.filter((g) => g === v).length }));

// Динамика среднего балла класса по датам одного предмета
export function classDynamics(db, cls, subject) {
  const e = entryOf(db, cls, subject);
  return e.dates.map((d) => ({
    x: d,
    y: avg((db.classes[cls] || []).map((s) => markOf(e, s.id, d).g)),
  })).filter((p) => p.y != null);
}

// Средний балл по типам работ для одного журнала
export function byWorkType(db, cls, subject) {
  const e = entryOf(db, cls, subject);
  const groups = {};
  for (const d of e.dates) {
    const type = e.meta?.[d]?.type || "classwork";
    const grades = (db.classes[cls] || []).map((s) => markOf(e, s.id, d).g);
    (groups[type] ??= []).push(...grades);
  }
  return Object.entries(groups).map(([type, g]) => ({ type, avg: avg(g), count: g.filter((v) => ["2", "3", "4", "5"].includes(v)).length })).filter((r) => r.count);
}

export const quarterAverages = (rows) => QUARTERS.map((q) => ({ label: `${q} чет.`, value: avg(rows.map((r) => r.q[q] ?? "")) }));
