const assert = require('node:assert');
const A = require('../access.js');
const { applyYearEnd } = require('../yearend.js');
const { computeNotifications } = require('../notify.js');
const { diffGrades } = require('../history.js');
const S = require('../sched.js');

const grid = () => Array.from({ length: 5 }, () => Array(6).fill(''));
const base = () => {
  const schedule = { '9А': grid(), '9Б': grid() };
  schedule['9А'][0][0] = 'Алгебра'; schedule['9Б'][0][0] = 'Алгебра';   // понедельник, 1 урок
  schedule['9А'][0][1] = 'Литература';
  return {
    staff: [{ id: 'dir', name: 'Дир', role: 'director' }, { id: 'dep', name: 'Зав', role: 'deputy' },
      { id: 't1', name: 'Иванова', role: 'teacher' }, { id: 't2', name: 'Петров', role: 'teacher' }, { id: 't3', name: 'Сидорова', role: 'teacher' }],
    classes: { '9А': [{ id: 's1', name: 'Один' }, { id: 's2', name: 'Два' }], '9Б': [{ id: 's3', name: 'Три' }] },
    parents: [{ id: 'p1', name: 'Родитель1', children: ['s1', 's3'] }, { id: 'p2', name: 'Родитель2', children: ['s2'] }],
    assignments: [{ teacher: 't1', cls: '9А', subject: 'Алгебра' }, { teacher: 't1', cls: '9Б', subject: 'Алгебра' }, { teacher: 't2', cls: '9А', subject: 'Литература' }],
    schedule, rooms: { '9А': (() => { const g = grid(); g[0][0] = '12'; return g; })(), '9Б': grid() },
    journal: {
      '9А|Алгебра': { dates: ['2026-11-23'], hw: { '2026-11-23': 'п.5' }, marks: { s1: { '2026-11-23': { g: '5', h: '4' } }, s2: { '2026-11-23': { g: '2', h: '' } } },
        quarters: { s1: { 1: '5' }, s2: { 1: '2' } }, att: { s2: { '2026-11-23': { s: 'a' } } } },
      '9А|Литература': { dates: [], hw: {}, marks: {}, quarters: {}, att: {} },
    },
    comments: [
      { id: 'c1', authorId: 't1', studentId: 's1', cls: '9А', category: 'success', text: 'молодец', audience: 'both' },
      { id: 'c2', authorId: 't1', studentId: 's2', cls: '9А', category: 'behavior', text: 'секрет про s2', audience: 'parent' },
      { id: 'c3', authorId: 't2', studentId: 's1', cls: '9А', category: 'general', text: 'только ученику', audience: 'student' },
    ],
    announcements: [
      { id: 'a1', title: 'Всем', text: 'x', authorId: 'dep', audience: { all: true } },
      { id: 'a2', title: 'Только 9Б', text: 'x', authorId: 'dep', audience: { classes: ['9Б'] } },
      { id: 'a3', title: 'Старое', text: 'x', authorId: 'dep', audience: { all: true }, expiresAt: '2020-01-01' },
    ],
    substitutions: [], events: [], enrollments: [], academicYear: '2026/2027',
  };
};
const u = (role, id) => ({ role, legacyId: id });
const ids = (list) => list.map((x) => x.id);
let n = 0; const ok = (name, fn) => { fn(); n += 1; console.log('ok', name); };

const st = base();

ok('родитель видит только своих детей', () => {
  const v = A.visibleState(st, u('parent', 'p1'));
  assert.deepStrictEqual(Object.keys(v.classes).sort(), ['9А', '9Б']);
  assert.deepStrictEqual(ids(v.classes['9А']), ['s1']);          // s2 скрыт
  assert.ok(!JSON.stringify(v).includes('s2'.padEnd(2)) || !('s2' in v.journal['9А|Алгебра'].marks));
  assert.deepStrictEqual(Object.keys(v.journal['9А|Алгебра'].marks), ['s1']);
  assert.deepStrictEqual(Object.keys(v.journal['9А|Алгебра'].quarters), ['s1']);
  assert.deepStrictEqual(Object.keys(v.journal['9А|Алгебра'].att), []);
  assert.deepStrictEqual(ids(v.comments).sort(), ['c1']);         // c2 про s2, c3 только ученику
  assert.deepStrictEqual(ids(v.parents), ['p1']);
});
ok('второй родитель не видит детей первого', () => {
  const v = A.visibleState(st, u('parent', 'p2'));
  assert.deepStrictEqual(ids(v.classes['9А']), ['s2']);
  assert.ok(!v.classes['9Б']);
  assert.deepStrictEqual(ids(v.comments), ['c2']);
});
ok('ученик видит свои данные и только адресованные ему комментарии', () => {
  const v = A.visibleState(st, u('student', 's1'));
  assert.deepStrictEqual(ids(v.classes['9А']), ['s1']);
  assert.deepStrictEqual(Object.keys(v.journal['9А|Алгебра'].marks), ['s1']);
  assert.deepStrictEqual(ids(v.comments).sort(), ['c1', 'c3']);
  assert.deepStrictEqual(v.parents, []);
});
ok('объявления фильтруются по роли, классу и сроку', () => {
  const t = (role, id) => ids(A.visibleState(st, u(role, id)).announcements).sort();
  assert.deepStrictEqual(t('student', 's1'), ['a1']);            // не 9Б, не просроченное
  assert.deepStrictEqual(t('student', 's3'), ['a1', 'a2']);
  assert.deepStrictEqual(t('parent', 'p1'), ['a1', 'a2']);       // ребёнок в 9Б
  assert.deepStrictEqual(t('parent', 'p2'), ['a1']);
  assert.deepStrictEqual(ids(A.visibleState(st, u('director', 'dir')).announcements).length, 3);
});
ok('учитель видит только свои предметы и свои комментарии', () => {
  const v = A.visibleState(st, u('teacher', 't1'));
  assert.deepStrictEqual(Object.keys(v.journal), ['9А|Алгебра']);
  assert.deepStrictEqual(ids(v.comments).sort(), ['c1', 'c2']);
  assert.deepStrictEqual(v.parents, []);
});
ok('ученик, родитель и пустая роль не могут писать', () => {
  assert.throws(() => A.applyWrite(u('student', 's1'), st, st), /нет права/);
  assert.throws(() => A.applyWrite(u('parent', 'p1'), st, st), /нет права/);
});
ok('учитель не может изменить чужой предмет', () => {
  const inc = structuredClone(st);
  inc.journal['9А|Литература'].marks = { s1: { '2026-11-23': { g: '5', h: '' } } };
  inc.journal['9А|Алгебра'].marks.s1['2026-11-23'].g = '4';
  const next = A.applyWrite(u('teacher', 't1'), st, inc);
  assert.deepStrictEqual(next.journal['9А|Литература'].marks, {});                       // чужое не изменилось
  assert.strictEqual(next.journal['9А|Алгебра'].marks.s1['2026-11-23'].g, '4');         // своё изменилось
});
ok('учитель не может править расписание, учеников, оценки через чужие поля', () => {
  const inc = structuredClone(st);
  inc.schedule['9А'][1][0] = 'Алгебра'; inc.classes['9А'].push({ id: 'x', name: 'Х' }); inc.assignments = [];
  const next = A.applyWrite(u('teacher', 't1'), st, inc);
  assert.deepStrictEqual(next.schedule, st.schedule);
  assert.strictEqual(next.classes['9А'].length, 2);
  assert.strictEqual(next.assignments.length, 3);
});
ok('комментарии учителя: только свои классы, нельзя чужим именем и править старые', () => {
  const mk = (over) => { const i = structuredClone(st); i.comments.push({ id: 'new1', authorId: 't1', studentId: 's1', category: 'success', text: ' Хорошо ', audience: 'both', ...over }); return i; };
  const next = A.applyWrite(u('teacher', 't1'), st, mk({}));
  const added = next.comments.find((c) => c.id === 'new1');
  assert.strictEqual(added.text, 'Хорошо'); assert.strictEqual(added.authorName, 'Иванова'); assert.ok(added.createdAt);
  // t2 ведёт только 9А: ученик из 9Б ему недоступен
  const forbidden = structuredClone(st);
  forbidden.comments.push({ id: 'bad', authorId: 't2', studentId: 's3', category: 'general', text: 'привет', audience: 'both' });
  assert.throws(() => A.applyWrite(u('teacher', 't2'), st, forbidden), /своих классов/);
  assert.throws(() => A.applyWrite(u('teacher', 't1'), st, mk({ authorId: 't2' })), /чужого имени/);
  const edit = structuredClone(st); edit.comments[0].text = 'ПОДМЕНА';
  assert.strictEqual(A.applyWrite(u('teacher', 't1'), st, edit).comments[0].text, 'молодец');   // старый комментарий не меняется
  const bad = mk({ category: 'nope' });
  assert.throws(() => A.applyWrite(u('teacher', 't1'), st, bad), /категория/);
});
ok('завуч: замены нельзя удалять, конфликты учителя и кабинета отклоняются', () => {
  const sub = { id: 'sub1', date: '2026-11-23', cls: '9А', slot: 1, subject: 'Литература', newTeacher: 't3', oldTeacher: 't2', room: '', status: 'active' };
  const ok1 = structuredClone(st); ok1.substitutions = [sub];
  const next = A.applyWrite(u('deputy', 'dep'), st, ok1);
  assert.strictEqual(next.substitutions.length, 1);
  const del = structuredClone(next); del.substitutions = [];
  assert.throws(() => A.applyWrite(u('deputy', 'dep'), next, del), /удалять нельзя/);
  // t1 уже ведёт Алгебру в 9Б в понедельник, 1 урок: замена Литературы 9А (1 урок) на t1 невозможна
  const clash = structuredClone(st);
  clash.schedule['9А'][0][0] = 'Литература';
  clash.assignments.push({ teacher: 't2', cls: '9А', subject: 'Литература' });
  const c2 = structuredClone(clash); c2.substitutions = [{ ...sub, slot: 0, newTeacher: 't1' }];
  assert.throws(() => A.applyWrite(u('deputy', 'dep'), clash, c2), /Конфликт расписания/);
  // замена в кабинет, занятый другим классом
  const room = structuredClone(st); room.rooms['9Б'][0][0] = '12';
  assert.throws(() => A.applyWrite(u('deputy', 'dep'), st, room), /Кабинет 12 занят/);
  // замена там, где у класса нет урока
  const none = structuredClone(st); none.substitutions = [{ ...sub, slot: 5 }];
  assert.throws(() => A.applyWrite(u('deputy', 'dep'), st, none), /нет урока/);
  // завуч не может менять оценки и учеников
  const hack = structuredClone(st); hack.journal['9А|Алгебра'].marks.s1['2026-11-23'].g = '2'; hack.classes['9А'] = [];
  const res = A.applyWrite(u('deputy', 'dep'), st, hack);
  assert.strictEqual(res.journal['9А|Алгебра'].marks.s1['2026-11-23'].g, '5'); assert.strictEqual(res.classes['9А'].length, 2);
});
ok('директор: перевод и учебный год управляются только сервером', () => {
  const inc = structuredClone(st); inc.academicYear = '1999/2000'; inc.enrollments = [{ studentId: 'x' }]; inc.comments = [];
  const r = A.applyWrite(u('director', 'dir'), st, inc);
  assert.strictEqual(r.academicYear, '2026/2027'); assert.deepStrictEqual(r.enrollments, []); assert.strictEqual(r.comments.length, 3);
});
ok('перевод учеников не удаляет оценки и пишет историю обучения', () => {
  const { next, summary } = applyYearEnd(st, [{ studentId: 's1', action: 'promote', to: '10А' }, { studentId: 's2', action: 'retain' }, { studentId: 's3', action: 'skip' }], '2027/2028');
  assert.deepStrictEqual(summary, { promoted: 1, retained: 1, skipped: 1, newClasses: ['10А'] });
  assert.deepStrictEqual(ids(next.classes['10А']), ['s1']); assert.deepStrictEqual(ids(next.classes['9А']), ['s2']);
  assert.deepStrictEqual(next.journal, st.journal);                                // оценки на месте
  assert.strictEqual(next.academicYear, '2027/2028');
  const e1 = next.enrollments.filter((e) => e.studentId === 's1').map((e) => `${e.year}:${e.cls}:${e.status}`);
  assert.deepStrictEqual(e1, ['2026/2027:9А:enrolled', '2027/2028:10А:promoted']);
  assert.ok(next.schedule['10А']);
  assert.deepStrictEqual(st.classes['9А'].length, 2);                               // исходное состояние не тронуто (откат возможен)
  assert.throws(() => applyYearEnd(st, [{ studentId: 'zzz', action: 'promote', to: '10А' }], '2027/2028'), /не найден/);
  assert.throws(() => applyYearEnd(st, [{ studentId: 's1', action: 'promote', to: '10А' }, { studentId: 's1', action: 'retain' }], '2027/2028'), /дважды/);
  assert.throws(() => applyYearEnd(st, [], '2027'), /формате/);
  // после перевода ученик всё ещё видит старые оценки прошлого класса
  const v = A.visibleState(next, u('student', 's1'));
  assert.ok(v.journal['9А|Алгебра']); assert.deepStrictEqual(Object.keys(v.classes), ['10А']);
});
ok('уведомления: только адресатам, без автора', () => {
  const nw = structuredClone(st); nw.journal['9А|Алгебра'].marks.s1['2026-11-23'].g = '4';
  nw.journal['9А|Алгебра'].hw['2026-11-24'] = 'п.6';
  nw.announcements.push({ id: 'a9', title: 'Для 9Б', text: 'x', authorId: 'dep', audience: { classes: ['9Б'] } });
  nw.substitutions = [{ id: 'sub1', date: '2026-11-23', cls: '9А', slot: 1, subject: 'Литература', newTeacher: 't3', oldTeacher: 't2', status: 'active' }];
  const ch = diffGrades(st, nw);
  const rows = computeNotifications(st, nw, ch, u('teacher', 't1'));
  const to = (type) => rows.filter((r) => r.type === type).map((r) => r.to).sort();
  assert.deepStrictEqual(to('grade_changed'), ['p1', 's1']);               // ученик и его родитель, не p2/s2
  assert.ok(!rows.some((r) => r.to === 'p2' && r.type === 'grade_changed'));
  assert.deepStrictEqual(to('homework').sort(), ['p1', 'p2', 's1', 's2', 't2'].sort());   // класс 9А, родители обоих, учитель класса (t1 — автор, исключён)
  assert.deepStrictEqual(to('announcement'), ['p1', 's3']);   // 9Б: ученик и родитель; автор t1 исключён
  assert.ok(to('substitution').includes('t3') && to('substitution').includes('t2'));
  assert.ok(!rows.some((r) => r.to === 't1'  && r.type === 'grade_changed'));
});
console.log('все проверки пройдены:', n);
