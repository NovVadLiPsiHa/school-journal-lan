export const STORAGE_KEY = "zhurnal-v2";
export const DAYS = ["Пн", "Вт", "Ср", "Чт", "Пт"];
export const SLOTS = 6;
export const SUBJECTS = [
  "Русский язык", "Литература", "Алгебра", "Геометрия", "Информатика", "Физика", "Химия",
  "Биология", "География", "История", "Обществознание", "Английский язык", "Физкультура", "ОБЖ",
];
export const QUARTERS = ["1", "2", "3", "4"];
export const FINAL_GRADES = ["", "5", "4", "3", "2"];
// итог за год: среднее четвертных, округление «как в школе» (x.5 вверх)
export const yearGrade = (q = {}) => {
  const a = avg(QUARTERS.map((n) => q[n] ?? ""));
  return a == null ? "" : String(Math.floor(a + 0.5));
};
export const GRADES = ["", "5", "4", "3", "2", "н"];
export const HW_GRADES = ["", "5", "4", "3", "2"];
export const ROLE_LABEL = {
  director: "Директор",
  deputy: "Завуч",
  teacher: "Учитель",
  student: "Ученик",
  parent: "Родитель",
};
export const APP_VERSION = "2.0";

// Таблица прав (показывается на экране входа)
export const PERMISSIONS = [
  ["Смотреть журналы и оценки", "все классы", "все классы", "свои классы", "только свои", "только своих детей"],
  ["Выставлять оценки, отмечать посещаемость", "нет", "нет", "да, свои предметы", "нет", "нет"],
  ["Задавать домашнее задание, писать комментарии", "нет", "нет", "да, свои классы", "нет", "нет"],
  ["Средние баллы и графики", "вся школа", "вся школа", "свои классы", "свои", "своих детей"],
  ["Расписание, звонки, замены", "да", "да", "смотреть своё", "смотреть своё", "смотреть"],
  ["Объявления и календарь", "создавать", "создавать", "читать", "читать", "читать"],
  ["Нагрузка учителей", "нет", "да", "нет", "нет", "нет"],
  ["Сотрудники, учётные записи, родители", "да", "нет", "нет", "нет", "нет"],
  ["Перевод в следующий класс, настройки", "да", "нет", "нет", "нет", "нет"],
  ["История оценок", "вся", "вся", "свои классы", "нет", "нет"],
  ["Журнал действий, резервные копии", "да", "нет", "нет", "нет", "нет"],
];

export const avg = (arr) => {
  const n = arr.filter((g) => ["2", "3", "4", "5"].includes(g)).map(Number);
  return n.length ? n.reduce((a, b) => a + b, 0) / n.length : null;
};
export const fmt = (n) => (n == null ? "—" : n.toFixed(2));
export const fmtShort = (iso) =>
  new Date(iso + "T00:00:00").toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" });
export const fmtLong = (iso) =>
  new Date(iso + "T00:00:00").toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" });

export const keyOf = (cls, subject) => `${cls}|${subject}`;
export const entryOf = (db, cls, subject) =>
  db.journal[keyOf(cls, subject)] ?? { dates: [], hw: {}, marks: {}, quarters: {} };
export const markOf = (entry, sid, date) => entry.marks[sid]?.[date] ?? { g: "", h: "" };
export const teacherFor = (db, cls, subject) => {
  const a = db.assignments.find((x) => x.cls === cls && x.subject === subject);
  return db.staff.find((s) => s.id === a?.teacher);
};
export const allUsers = (db) => [
  ...db.staff,
  ...Object.entries(db.classes).flatMap(([cls, list]) =>
    list.map((s) => ({ ...s, role: "student", cls }))
  ),
  ...(db.parents || []).map((p) => ({ ...p, role: "parent" })),
];

const day = (...s) => [...s, ...Array(SLOTS - s.length).fill("")];
const D = ["2026-11-23", "2026-11-24", "2026-11-25"];

function baseDb() {
  return {
    staff: [
      { id: "dir", name: "Смирнов Павел Андреевич", role: "director" },
      { id: "dep", name: "Козлова Наталья Ивановна", role: "deputy" },
      { id: "t1", name: "Иванова Елена Сергеевна", role: "teacher" },
      { id: "t2", name: "Петров Алексей Олегович", role: "teacher" },
      { id: "t3", name: "Сидорова Ольга Юрьевна", role: "teacher" },
    ],
    classes: {
      "9А": [
        { id: "s1", name: "Абрамов Илья" },
        { id: "s2", name: "Белова Мария" },
        { id: "s3", name: "Волков Артём" },
      ],
      "9Б": [
        { id: "s4", name: "Дмитриев Кирилл" },
        { id: "s5", name: "Ершова Полина" },
      ],
    },
    assignments: [
      { teacher: "t1", cls: "9А", subject: "Алгебра" },
      { teacher: "t1", cls: "9Б", subject: "Алгебра" },
      { teacher: "t2", cls: "9А", subject: "Литература" },
      { teacher: "t2", cls: "9Б", subject: "Литература" },
      { teacher: "t3", cls: "9А", subject: "Физика" },
      { teacher: "t3", cls: "9Б", subject: "Физика" },
    ],
    schedule: {
      "9А": [
        day("Алгебра", "Литература", "Физика"),
        day("Физика", "Алгебра"),
        day("Литература", "Алгебра", "Физика"),
        day("Алгебра", "Литература"),
        day("Физика", "Литература", "Алгебра"),
      ],
      "9Б": [
        day("Литература", "Алгебра"),
        day("Алгебра", "Физика", "Литература"),
        day("Алгебра", "Физика"),
        day("Литература", "Физика", "Алгебра"),
        day("Алгебра", "Физика"),
      ],
    },
    journal: {
      "9А|Алгебра": {
        dates: D,
        hw: { [D[0]]: "№ 214–218", [D[1]]: "Параграф 12, вопросы 1–5" },
        marks: {
          s1: { [D[0]]: { g: "5", h: "4" }, [D[1]]: { g: "4", h: "" } },
          s2: { [D[0]]: { g: "3", h: "5" }, [D[1]]: { g: "н", h: "" } },
          s3: { [D[0]]: { g: "4", h: "3" } },
        },
      },
      "9А|Литература": {
        dates: D.slice(0, 2),
        hw: { [D[0]]: "Читать «Ревизор», действие 1" },
        marks: { s1: { [D[0]]: { g: "5", h: "5" } }, s3: { [D[0]]: { g: "2", h: "3" } } },
      },
      "9Б|Алгебра": {
        dates: D.slice(0, 2),
        hw: { [D[0]]: "№ 301–305" },
        marks: { s4: { [D[0]]: { g: "4", h: "4" } }, s5: { [D[0]]: { g: "5", h: "5" } } },
      },
    },
  };
}

// ---------- Школа целиком: 25 учеников в классе, все основные предметы ----------
const STUDENT_NAMES = {
  "9А": ["Абрамов Илья", "Белова Мария", "Волков Артём", "Григорьева Дарья", "Денисов Максим", "Егорова Анастасия",
    "Жуков Никита", "Зайцева Виктория", "Исаев Тимур", "Кириллова Алина", "Лебедев Роман", "Миронова Софья",
    "Никитин Егор", "Орлов Даниил", "Павлова Ксения", "Романов Андрей", "Соколова Полина", "Тарасов Глеб",
    "Ушакова Елизавета", "Фёдоров Матвей", "Харитонова Вероника", "Цветков Артур", "Чернова Юлия",
    "Шестаков Владислав", "Яковлева Арина"],
  "9Б": ["Антонова Диана", "Баранов Артём", "Беляева Варвара", "Виноградова Милана", "Гусев Лев", "Дмитриев Кирилл",
    "Ершова Полина", "Журавлёв Фёдор", "Захарова Таисия", "Ильин Михаил", "Ковалёва Екатерина", "Крылов Иван",
    "Логинов Ярослав", "Макарова Василиса", "Назаров Руслан", "Осипова Валерия", "Платонов Георгий",
    "Румянцева Анна", "Сергеев Денис", "Титова Кира", "Фомин Степан", "Хохлова Мирослава", "Щербаков Тимофей",
    "Юдин Владимир", "Ястребова Ева"],
};

const TEACHERS = [
  ["t1", "Иванова Елена Сергеевна", ["Алгебра", "Геометрия"]],
  ["t2", "Петров Алексей Олегович", ["Русский язык", "Литература"]],
  ["t3", "Сидорова Ольга Юрьевна", ["Физика", "Информатика"]],
  ["t4", "Кузнецов Дмитрий Павлович", ["Химия", "Биология"]],
  ["t5", "Морозова Анна Сергеевна", ["История", "Обществознание"]],
  ["t6", "Васильев Игорь Николаевич", ["География", "ОБЖ"]],
  ["t7", "Орлова Екатерина Андреевна", ["Английский язык"]],
  ["t8", "Беляев Сергей Михайлович", ["Физкультура"]],
];

// уроков в неделю (9 класс), всего 28 из 30 возможных
const HOURS = {
  "Русский язык": 3, "Литература": 2, "Алгебра": 3, "Геометрия": 2, "Информатика": 1, "Физика": 2, "Химия": 2,
  "Биология": 2, "География": 2, "История": 2, "Обществознание": 1, "Английский язык": 3, "Физкультура": 2, "ОБЖ": 1,
};

// Расписание без «окон» и без накладок: учитель не стоит в двух классах одновременно
function buildSchedule(db, classNames) {
  const grid = Object.fromEntries(
    classNames.map((c) => [c, DAYS.map(() => Array(SLOTS).fill(""))])
  );
  const teacherOf = (c, subj) => db.assignments.find((a) => a.cls === c && a.subject === subj)?.teacher;
  const busy = (c, day, slot, subj) => {
    const t = teacherOf(c, subj);
    return classNames.some((o) => o !== c && grid[o][day][slot] && teacherOf(o, grid[o][day][slot]) === t);
  };
  for (const c of classNames) {
    const lessons = Object.entries(HOURS)
      .sort((a, b) => b[1] - a[1])
      .flatMap(([subj, h]) => Array(h).fill(subj));
    // сначала чередуем предметы по дням, чтобы не было двух одинаковых в день
    lessons.forEach((subj, i) => {
      const order = DAYS.map((_, d) => (d + i * 2) % DAYS.length);
      for (const pass of [0, 1]) {
        for (const day of order) {
          if (pass === 0 && grid[c][day].includes(subj)) continue;
          const slot = grid[c][day].indexOf("");
          if (slot < 0 || busy(c, day, slot, subj)) continue;
          grid[c][day][slot] = subj;
          return;
        }
      }
    });
  }
  return grid;
}

// Безопасно дополняет сохранение: ничего не удаляет и не перезаписывает чужие оценки.
export function fillSchool(db) {
  db.staff ??= [];
  db.assignments ??= [];
  db.journal ??= {};
  db.schedule ??= {};
  // 1. учителя и нагрузка
  for (const [id, name, subjects] of TEACHERS) {
    if (!db.staff.some((s) => s.id === id)) db.staff.push({ id, name, role: "teacher" });
    for (const cls of Object.keys(db.classes)) {
      for (const subject of subjects) {
        if (!db.assignments.some((a) => a.cls === cls && a.subject === subject))
          db.assignments.push({ teacher: id, cls, subject });
      }
    }
  }
  // 2. ученики: до 25 в 9А и 9Б
  for (const [cls, names] of Object.entries(STUDENT_NAMES)) {
    if (!db.classes[cls]) continue;
    const list = db.classes[cls];
    for (const name of names) {
      if (list.length >= 25) break;
      if (!list.some((s) => s.name === name))
        list.push({ id: `seed_${cls}_${names.indexOf(name) + 1}`, name });
    }
    list.sort((a, b) => a.name.localeCompare(b.name, "ru"));
  }
  // 3. расписание: пересобираем только неполное (меньше 20 уроков в неделю)
  const count = (c) => (db.schedule[c] ?? []).flat().filter(Boolean).length;
  const incomplete = Object.keys(db.classes).filter((c) => count(c) < 20);
  if (incomplete.length) {
    const grid = buildSchedule(db, Object.keys(db.classes));
    incomplete.forEach((c) => (db.schedule[c] = grid[c]));
  }
  return db;
}

export function initialDb() {
  return normalizeDb(fillSchool(baseDb()));
}

// ---------- Версия 2.0: новые справочники и значения по умолчанию ----------
export const WORK_TYPES = {
  classwork: "Работа на уроке", homework: "Домашняя работа", selfwork: "Самостоятельная работа",
  test: "Контрольная работа", check: "Проверочная работа", practical: "Практическая работа",
  lab: "Лабораторная работа", oral: "Устный ответ", quiz: "Тест", project: "Проект", other: "Другая работа",
};
export const ATT = { p: "Присутствует", a: "Отсутствует", l: "Опоздал", e: "Уважительный пропуск" };
export const ATT_SHORT = { p: "+", a: "н", l: "оп", e: "у" };
export const COMMENT_CATEGORIES = {
  success: "Успехи", behavior: "Поведение", homework: "Домашние задания", attendance: "Посещаемость", general: "Общие замечания",
};
export const EVENT_TYPES = {
  school: "Учебный день", holidays: "Каникулы", holiday: "Праздник", test: "Контрольная работа",
  exam: "Экзамен", meeting: "Родительское собрание", event: "Школьное мероприятие", other: "Другое",
};
export const ANN_CATEGORIES = ["Важное", "Учёба", "Мероприятие", "Организационное", "Другое"];

export const DEFAULT_TIMES = {
  normal: [["08:30", "09:15"], ["09:25", "10:10"], ["10:30", "11:15"], ["11:35", "12:20"], ["12:30", "13:15"], ["13:25", "14:10"]],
  short: [["08:30", "09:05"], ["09:15", "09:50"], ["10:00", "10:35"], ["10:45", "11:20"], ["11:30", "12:05"], ["12:15", "12:50"]],
};
export const DEFAULT_QUARTERS = {
  1: { from: "2026-09-01", to: "2026-10-31" },
  2: { from: "2026-11-09", to: "2026-12-27" },
  3: { from: "2027-01-11", to: "2027-03-21" },
  4: { from: "2027-03-30", to: "2027-05-31" },
};

// Добавляет новые поля в старые сохранения, ничего не удаляя и не меняя
export function normalizeDb(db) {
  db.parents ??= [];
  db.comments ??= [];
  db.announcements ??= [];
  db.substitutions ??= [];
  db.events ??= [];
  db.enrollments ??= [];
  db.shortDays ??= [];
  db.rooms ??= {};
  db.school ??= { name: "Школа" };
  db.academicYear ??= "2026/2027";
  db.lessonTimes ??= structuredClone(DEFAULT_TIMES);
  db.quarters ??= structuredClone(DEFAULT_QUARTERS);
  return db;
}

export const newId = (prefix) => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const todayISO = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
export const attOf = (entry, sid, date) =>
  entry.att?.[sid]?.[date] ?? (entry.marks?.[sid]?.[date]?.g === "н" ? { s: "a", reason: "", note: "" } : null);
export const nextClassName = (name) => name.replace(/^(\d+)/, (n) => String(Number(n) + 1));
export const timeOf = (db, slot, short) => (short ? db.lessonTimes?.short : db.lessonTimes?.normal)?.[slot] ?? ["", ""];
export const isShortDay = (db, date) => (db.shortDays || []).includes(date);

export const addDays = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  const p = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
export const mondayOf = (iso) => addDays(iso, -((new Date(`${iso}T12:00:00`).getDay() + 6) % 7));
export const fmtDayLong = (iso) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" });
