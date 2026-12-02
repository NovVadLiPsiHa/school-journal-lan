import { useMemo, useState } from 'react';
import { fillSchool } from './data.js';

export default function Students({ db, update }) {
  const classes = Object.keys(db.classes || {}).sort((a, b) => a.localeCompare(b, 'ru'));
  const [selectedClass, setSelectedClass] = useState(classes[0] || '');
  const [studentName, setStudentName] = useState('');
  const [newClass, setNewClass] = useState('');
  const [filter, setFilter] = useState('');

  const rows = useMemo(() => Object.entries(db.classes || {})
    .flatMap(([className, students]) => (students || []).map((student) => ({ ...student, className })))
    .filter((student) => (!selectedClass || student.className === selectedClass)
      && student.name.toLowerCase().includes(filter.toLowerCase()))
    .sort((a, b) => a.className.localeCompare(b.className, 'ru') || a.name.localeCompare(b.name, 'ru')),
  [db.classes, selectedClass, filter]);

  const addClass = (event) => {
    event.preventDefault();
    const name = newClass.trim();
    if (!name || db.classes[name]) return;
    update((draft) => {
      draft.classes[name] = [];
      draft.schedule[name] = Array.from({ length: 5 }, () => Array(6).fill(''));
    });
    setSelectedClass(name);
    setNewClass('');
  };

  const addStudent = (event) => {
    event.preventDefault();
    const name = studentName.trim();
    if (!name || !selectedClass) return;
    update((draft) => {
      draft.classes[selectedClass] ||= [];
      draft.classes[selectedClass].push({ id: `student_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, name });
    });
    setStudentName('');
  };

  const moveStudent = (id, from, to) => {
    if (!to || from === to) return;
    update((draft) => {
      const index = draft.classes[from].findIndex((student) => student.id === id);
      if (index < 0) return;
      const [student] = draft.classes[from].splice(index, 1);
      draft.classes[to].push(student);
    });
  };

  const deleteStudent = (id, className) => {
    if (!window.confirm('Удалить ученика из списка класса? Оценки останутся в сохранениях журнала. Учётную запись ученика при необходимости отключи отдельно в разделе «Учётные записи».')) return;
    update((draft) => {
      draft.classes[className] = draft.classes[className].filter((student) => student.id !== id);
    });
  };

  const deleteEmptyClass = (name) => {
    if ((db.classes[name] || []).length) return;
    if (!window.confirm(`Удалить пустой класс ${name}?`)) return;
    update((draft) => {
      delete draft.classes[name];
      delete draft.schedule[name];
      draft.assignments = draft.assignments.filter((assignment) => assignment.cls !== name);
    });
    setSelectedClass(Object.keys(db.classes).find((className) => className !== name) || '');
  };

  const fillAll = () => {
    if (!window.confirm('Дополнить школу: добавить учеников до 25 в 9А и 9Б, всех учителей и основные предметы, собрать расписание, если оно неполное. Существующие оценки и данные не удаляются. Продолжить?')) return;
    update((draft) => { fillSchool(draft); });
  };

  const total = Object.values(db.classes || {}).reduce((sum, list) => sum + (list || []).length, 0);

  return (
    <>
      <div className="section-head">
        <div><h2>Ученики и классы</h2><p className="muted">Создание классов, добавление учеников и перевод между классами.</p></div>
        <div className="stat-mini"><strong>{total}</strong><span>учеников</span></div>
        <button onClick={fillAll}>Заполнить школу (25 учеников, все предметы)</button>
      </div>
      <div className="admin-grid">
        <section className="panel">
          <h3>Новый класс</h3>
          <form className="inline" onSubmit={addClass}>
            <input value={newClass} onChange={(e) => setNewClass(e.target.value)} maxLength={12} placeholder="Например, 8В" required />
            <button disabled={!newClass.trim() || !!db.classes[newClass.trim()]}>Создать</button>
          </form>
        </section>
        <section className="panel">
          <h3>Добавить ученика</h3>
          <form className="inline" onSubmit={addStudent}>
            <select value={selectedClass} onChange={(e) => setSelectedClass(e.target.value)} required>
              {classes.map((className) => <option key={className} value={className}>{className}</option>)}
            </select>
            <input value={studentName} onChange={(e) => setStudentName(e.target.value)} maxLength={120} placeholder="Фамилия Имя" required />
            <button disabled={!classes.length || !studentName.trim()}>Добавить</button>
          </form>
        </section>
      </div>
      <div className="pickers filters-row">
        <label>Класс
          <select value={selectedClass} onChange={(e) => setSelectedClass(e.target.value)}>
            <option value="">Все классы</option>
            {classes.map((className) => <option key={className}>{className}</option>)}
          </select>
        </label>
        <label>Поиск
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Имя ученика" />
        </label>
      </div>
      <div className="sheet">
        <table>
          <thead><tr><th className="name-col">Ученик</th><th>Класс</th><th>Перевести в</th><th>Действие</th></tr></thead>
          <tbody>
            {rows.map((student) => (
              <tr key={student.id}>
                <td className="name-col">{student.name}</td>
                <td>{student.className}</td>
                <td>
                  <select aria-label={`Новый класс для ${student.name}`} defaultValue={student.className} onChange={(e) => moveStudent(student.id, student.className, e.target.value)}>
                    {classes.map((className) => <option key={className}>{className}</option>)}
                  </select>
                </td>
                <td><button className="ghost danger-text" onClick={() => deleteStudent(student.id, student.className)}>Удалить</button></td>
              </tr>
            ))}
            {!rows.length && <tr><td className="empty" colSpan={4}>Ученики не найдены.</td></tr>}
          </tbody>
        </table>
      </div>
      {classes.some((className) => !db.classes[className].length) && <section className="panel empty-classes">
        <h3>Пустые классы</h3>
        <div className="chips">{classes.filter((className) => !db.classes[className].length).map((className) => <span key={className} className="chip">{className}<button className="ghost danger-text" onClick={() => deleteEmptyClass(className)}>Удалить класс</button></span>)}</div>
      </section>}
    </>
  );
}
