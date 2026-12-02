'use strict';
const { HttpError } = require('./access');

const emptyGrid = () => Array.from({ length: 5 }, () => Array(6).fill(''));

// Перевод учеников. Оценки, посещаемость и история НЕ удаляются: записи журнала остаются
// под прежним классом, ученик просто получает новый класс и новую запись в истории обучения.
function applyYearEnd(state, moves, newYear) {
  if (!/^\d{4}\/\d{4}$/.test(String(newYear))) throw new HttpError(400, 'Учебный год укажите в формате 2026/2027.');
  if (!Array.isArray(moves) || moves.length > 3000) throw new HttpError(400, 'Список перевода некорректен.');
  if (state.academicYear === newYear) throw new HttpError(409, `Учебный год ${newYear} уже установлен: повторный перевод отклонён.`);
  const next = structuredClone(state);
  next.enrollments ??= [];
  const year = next.academicYear || 'до перевода';
  const date = new Date().toISOString();
  const summary = { promoted: 0, retained: 0, skipped: 0, newClasses: [] };

  const locate = (sid) => {
    for (const [cls, list] of Object.entries(next.classes)) {
      const index = (list || []).findIndex((s) => String(s.id) === String(sid));
      if (index >= 0) return { cls, index };
    }
    return null;
  };
  const ensureEnrollment = (sid, cls) => {
    if (!next.enrollments.some((e) => String(e.studentId) === String(sid) && e.year === year)) {
      next.enrollments.push({ studentId: String(sid), year, cls, status: 'enrolled', date });
    }
  };

  const seen = new Set();
  for (const move of moves) {
    const sid = String(move.studentId);
    if (seen.has(sid)) throw new HttpError(400, 'Ученик указан в списке дважды.');
    seen.add(sid);
    const found = locate(sid);
    if (!found) throw new HttpError(400, `Ученик ${sid} не найден.`);
    ensureEnrollment(sid, found.cls);
    if (move.action === 'skip') { summary.skipped += 1; continue; }
    if (move.action === 'retain') {
      next.enrollments.push({ studentId: sid, year: newYear, cls: found.cls, status: 'retained', date });
      summary.retained += 1;
      continue;
    }
    if (move.action === 'promote') {
      const to = String(move.to || '').trim();
      if (!to || to.length > 12) throw new HttpError(400, 'Укажите класс, в который переводится ученик.');
      if (!next.classes[to]) {
        next.classes[to] = [];
        next.schedule[to] = emptyGrid();
        summary.newClasses.push(to);
      }
      if (to !== found.cls) {
        const [student] = next.classes[found.cls].splice(found.index, 1);
        next.classes[to].push(student);
      }
      next.enrollments.push({ studentId: sid, year: newYear, cls: to, status: 'promoted', date });
      summary.promoted += 1;
      continue;
    }
    throw new HttpError(400, 'Неизвестное действие для ученика.');
  }
  next.academicYear = newYear;
  return { next, summary };
}

module.exports = { applyYearEnd };
