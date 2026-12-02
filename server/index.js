const path = require('node:path');
const fs = require('node:fs');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const { sql, getPool, ensureSchema } = require('./db');
const { runMigrations } = require('./migrations');
const { insertAudit, logAudit } = require('./audit');
const { diffGrades, summarizeState } = require('./history');
const { BACKUP_DIR, createBackupFile, verifyBackupFile, recordBackup, insideBackupDir } = require('./backup');
const {
  hashPassword,
  verifyPassword,
  validatePassword,
  newSessionToken,
  hashSessionToken,
} = require('./security');

const app = express();
const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
const COOKIE_NAME = 'sj_session';
const SESSION_HOURS = 12;
const MAX_STATE_BYTES = 8 * 1024 * 1024;

app.disable('x-powered-by');
app.set('trust proxy', 'loopback');
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:'],
      fontSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
    },
  },
}));
app.use(express.json({ limit: '9mb' }));
app.use(cookieParser());
// Защита от CSRF: изменяющие запросы принимаются только с заголовком, который добавляет само приложение.
// Чужой сайт не может отправить такой заголовок из браузера пользователя (плюс cookie с SameSite=Strict).
app.use('/api', (req, res, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && req.get('x-requested-with') !== 'SchoolJournal') {
    return res.status(403).json({ error: 'Запрос отклонён защитой CSRF. Обновите страницу (Ctrl+F5).' });
  }
  next();
});
app.use('/api', (req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Слишком много попыток входа. Подождите 15 минут и попробуйте снова.' },
});

function sendError(res, status, message) {
  return res.status(status).json({ error: message });
}

function cleanLogin(value) {
  return String(value || '').trim().toLowerCase();
}

function validateLogin(login) {
  return /^[a-z0-9._-]{3,32}$/.test(login);
}

function assertState(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) throw new Error('Некорректные данные журнала.');
  if (!Array.isArray(state.staff) || !state.classes || typeof state.classes !== 'object' || Array.isArray(state.classes)) {
    throw new Error('В сохранении отсутствуют сотрудники или классы.');
  }
  if (!Array.isArray(state.assignments) || !state.journal || typeof state.journal !== 'object' || Array.isArray(state.journal)) {
    throw new Error('В сохранении отсутствуют назначения или журнал оценок.');
  }
  if (!state.schedule || typeof state.schedule !== 'object' || Array.isArray(state.schedule)) {
    state.schedule = {};
  }
  return state;
}

async function getStateRow(pool) {
  const result = await pool.request().query(`
    SELECT StateJson, Version, UpdatedAt
    FROM dbo.AppState
    WHERE StateId = 1;
  `);
  if (!result.recordset.length) return { state: null, version: 0, updatedAt: null };
  const row = result.recordset[0];
  return { state: JSON.parse(row.StateJson), version: row.Version, updatedAt: row.UpdatedAt };
}

async function createSession(userId, res) {
  const pool = await getPool();
  const token = newSessionToken();
  const tokenHash = hashSessionToken(token);
  const expiry = new Date(Date.now() + SESSION_HOURS * 60 * 60 * 1000);
  await pool.request()
    .input('hash', sql.Char(64), tokenHash)
    .input('userId', sql.Int, userId)
    .input('expires', sql.DateTime2, expiry)
    .query(`
      INSERT INTO dbo.UserSessions (SessionHash, UserId, ExpiresAt)
      VALUES (@hash, @userId, @expires);
    `);
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: false, // Локальная сеть работает по HTTP; не открывайте сайт в публичном интернете.
    sameSite: 'strict',
    path: '/',
    maxAge: SESSION_HOURS * 60 * 60 * 1000,
  });
}

async function requireAuth(req, res, next) {
  try {
    const token = req.cookies[COOKIE_NAME];
    if (!token) return sendError(res, 401, 'Сначала войдите в систему.');
    const pool = await getPool();
    const result = await pool.request()
      .input('hash', sql.Char(64), hashSessionToken(token))
      .query(`
        SELECT u.UserId, u.Login, u.Role, u.DisplayName, u.LegacyKey, u.IsActive, u.MustChangePassword
        FROM dbo.UserSessions s
        INNER JOIN dbo.Users u ON u.UserId = s.UserId
        WHERE s.SessionHash = @hash
          AND s.ExpiresAt > SYSUTCDATETIME()
          AND u.IsActive = 1;
      `);
    if (!result.recordset.length) {
      res.clearCookie(COOKIE_NAME, { path: '/', sameSite: 'strict' });
      return sendError(res, 401, 'Сессия завершилась. Войдите снова.');
    }
    const row = result.recordset[0];
    req.user = {
      userId: row.UserId,
      login: row.Login,
      role: row.Role,
      displayName: row.DisplayName,
      legacyId: row.LegacyKey,
      mustChangePassword: Boolean(row.MustChangePassword),
    };
    next();
  } catch (error) {
    next(error);
  }
}

function requireDirector(req, res, next) {
  if (req.user?.role !== 'director') return sendError(res, 403, 'Это действие доступно только директору.');
  next();
}

const { HttpError, findPerson, visibleState: stateVisibleToUser, applyWrite } = require('./access');
const { applyYearEnd } = require('./yearend');
const { computeNotifications } = require('./notify');
const { APP_VERSION } = require('./version');

app.get('/api/health', async (req, res, next) => {
  try {
    const pool = await getPool();
    await pool.request().query('SELECT 1 AS ok;');
    res.json({ ok: true, database: 'SchoolJournal', version: APP_VERSION });
  } catch (error) { next(error); }
});

app.get('/api/setup', async (req, res, next) => {
  try {
    const pool = await getPool();
    const users = await pool.request().query('SELECT COUNT(*) AS total FROM dbo.Users;');
    const state = await getStateRow(pool);
    res.json({ needsFirstAdmin: users.recordset[0].total === 0, stateExists: Boolean(state.state) });
  } catch (error) { next(error); }
});

app.post('/api/setup/first-admin', loginLimiter, async (req, res, next) => {
  try {
    const login = cleanLogin(req.body?.login);
    const displayName = String(req.body?.displayName || '').trim();
    const password = req.body?.password;
    if (!validateLogin(login)) return sendError(res, 400, 'Логин: 3–32 символа, латинские буквы, цифры, точка, дефис или подчёркивание.');
    if (displayName.length < 2 || displayName.length > 200) return sendError(res, 400, 'Укажи имя директора.');
    validatePassword(password);
    const passwordHash = await hashPassword(password);
    const pool = await getPool();
    const transaction = new sql.Transaction(pool);
    await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
      const check = await new sql.Request(transaction).query('SELECT COUNT(*) AS total FROM dbo.Users WITH (UPDLOCK, HOLDLOCK);');
      if (check.recordset[0].total !== 0) {
        await transaction.rollback();
        return sendError(res, 409, 'Первый администратор уже создан. Используй обычный вход.');
      }
      const inserted = await new sql.Request(transaction)
        .input('login', sql.NVarChar(100), login)
        .input('hash', sql.NVarChar(255), passwordHash)
        .input('name', sql.NVarChar(200), displayName)
        .query(`
          INSERT INTO dbo.Users (Login, PasswordHash, Role, DisplayName, LegacyKey, IsActive, MustChangePassword)
          OUTPUT INSERTED.UserId
          VALUES (@login, @hash, N'director', @name, N'dir', 1, 0);
        `);
      await transaction.commit();
      await createSession(inserted.recordset[0].UserId, res);
      await logAudit(req, {
        action: 'user.create', objectType: 'user', objectId: inserted.recordset[0].UserId, details: { role: 'director', first: true },
        actor: { userId: inserted.recordset[0].UserId, login, displayName, role: 'director' },
      });
      res.status(201).json({ user: { id: 'dir', name: displayName, role: 'director', login, mustChangePassword: false } });
    } catch (error) {
      try { await transaction.rollback(); } catch {}
      throw error;
    }
  } catch (error) {
    if (error.message?.startsWith('Пароль должен')) return sendError(res, 400, error.message);
    next(error);
  }
});

app.post('/api/auth/login', loginLimiter, async (req, res, next) => {
  try {
    const login = cleanLogin(req.body?.login);
    const password = req.body?.password;
    if (!login || typeof password !== 'string' || password.length > 128) return sendError(res, 400, 'Укажи логин и пароль.');
    const pool = await getPool();
    const result = await pool.request()
      .input('login', sql.NVarChar(100), login)
      .query(`
        SELECT UserId, Login, PasswordHash, Role, DisplayName, LegacyKey, IsActive, MustChangePassword
        FROM dbo.Users WHERE Login = @login;
      `);
    const user = result.recordset[0];
    if (!user || !user.IsActive || !(await verifyPassword(password, user.PasswordHash))) {
      await logAudit(req, {
        action: 'auth.login', result: 'denied', objectType: 'user', objectId: login, actor: { login },
        details: { reason: !user ? 'unknown-login' : !user.IsActive ? 'inactive' : 'bad-password' },
      });
      return sendError(res, 401, 'Неверный логин или пароль.');
    }
    if (!user.LegacyKey) return sendError(res, 403, 'Для этой учётной записи ещё не связан профиль журнала. Обратись к директору.');
    await createSession(user.UserId, res);
    await logAudit(req, {
      action: 'auth.login', objectType: 'user', objectId: user.UserId,
      actor: { userId: user.UserId, login: user.Login, displayName: user.DisplayName, role: user.Role },
    });
    res.json({ user: { id: user.LegacyKey, name: user.DisplayName, role: user.Role, login: user.Login, mustChangePassword: Boolean(user.MustChangePassword) } });
  } catch (error) { next(error); }
});

app.get('/api/me', requireAuth, (req, res) => {
  res.json({ user: { id: req.user.legacyId, name: req.user.displayName, role: req.user.role, login: req.user.login, mustChangePassword: req.user.mustChangePassword } });
});

app.post('/api/auth/logout', requireAuth, async (req, res, next) => {
  try {
    const token = req.cookies[COOKIE_NAME];
    const pool = await getPool();
    await pool.request().input('hash', sql.Char(64), hashSessionToken(token))
      .query('DELETE FROM dbo.UserSessions WHERE SessionHash = @hash;');
    await logAudit(req, { action: 'auth.logout', objectType: 'user', objectId: req.user.userId });
    res.clearCookie(COOKIE_NAME, { httpOnly: true, sameSite: 'strict', path: '/' });
    res.json({ ok: true });
  } catch (error) { next(error); }
});

app.post('/api/auth/change-password', requireAuth, async (req, res, next) => {
  try {
    const currentPassword = req.body?.currentPassword;
    const newPassword = req.body?.newPassword;
    validatePassword(newPassword);
    const pool = await getPool();
    const result = await pool.request().input('id', sql.Int, req.user.userId)
      .query('SELECT PasswordHash FROM dbo.Users WHERE UserId = @id AND IsActive = 1;');
    const account = result.recordset[0];
    if (!account || !(await verifyPassword(currentPassword, account.PasswordHash))) {
      await logAudit(req, { action: 'user.password.change', result: 'denied', objectType: 'user', objectId: req.user.userId });
      return sendError(res, 400, 'Текущий пароль указан неправильно.');
    }
    const passwordHash = await hashPassword(newPassword);
    await pool.request().input('id', sql.Int, req.user.userId).input('hash', sql.NVarChar(255), passwordHash)
      .query('UPDATE dbo.Users SET PasswordHash = @hash, MustChangePassword = 0 WHERE UserId = @id;');
    await logAudit(req, { action: 'user.password.change', objectType: 'user', objectId: req.user.userId });
    res.json({ ok: true });
  } catch (error) {
    if (error.message?.startsWith('Пароль должен')) return sendError(res, 400, error.message);
    next(error);
  }
});

app.get('/api/state', requireAuth, async (req, res, next) => {
  try {
    const pool = await getPool();
    const row = await getStateRow(pool);
    if (row.state) row.state = stateVisibleToUser(row.state, req.user);
    res.json(row);
  } catch (error) { next(error); }
});

app.post('/api/state/import', requireAuth, requireDirector, async (req, res, next) => {
  try {
    const state = assertState(req.body?.state);
    const json = JSON.stringify(state);
    if (Buffer.byteLength(json, 'utf8') > MAX_STATE_BYTES) return sendError(res, 413, 'Размер сохранения превышает 8 МБ.');
    const pool = await getPool();
    const result = await pool.request().input('json', sql.NVarChar(sql.MAX), json)
      .query(`
        IF NOT EXISTS (SELECT 1 FROM dbo.AppState WHERE StateId = 1)
        BEGIN
          INSERT INTO dbo.AppState (StateId, StateJson, Version) VALUES (1, @json, 1);
          SELECT 1 AS Saved;
        END
        ELSE SELECT 0 AS Saved;
      `);
    if (!result.recordset[0].Saved) return sendError(res, 409, 'В сервере уже есть сохранение. Импорт не выполнен, чтобы не перезаписать данные.');
    const row = await getStateRow(pool);
    res.status(201).json(row);
  } catch (error) {
    if (error.message?.startsWith('Некорректные') || error.message?.startsWith('В сохранении')) return sendError(res, 400, error.message);
    next(error);
  }
});

app.put('/api/state', requireAuth, async (req, res, next) => {
  try {
    const incoming = assertState(req.body?.state);
    const expectedVersion = Number(req.body?.expectedVersion);
    if (!Number.isInteger(expectedVersion) || expectedVersion < 1) return sendError(res, 400, 'Не указана версия сохранения. Обнови страницу.');
    const pool = await getPool();
    const current = await getStateRow(pool);
    if (!current.state) return sendError(res, 409, 'Сохранение ещё не создано. Обнови страницу.');
    if (current.version !== expectedVersion) return res.status(409).json({ error: 'Данные изменились на другом устройстве. Обнови страницу, чтобы загрузить последнюю версию.', latestVersion: current.version });

    let nextState;
    try {
      nextState = applyWrite(req.user, current.state, incoming);
    } catch (error) {
      if (error instanceof HttpError) return sendError(res, error.status, error.message);
      throw error;
    }

    const json = JSON.stringify(nextState);
    if (Buffer.byteLength(json, 'utf8') > MAX_STATE_BYTES) return sendError(res, 413, 'Размер сохранения превышает 8 МБ.');
    // История оценок и журнал действий пишутся В ТОЙ ЖЕ транзакции, что и сохранение:
    // изменение нельзя сохранить без записи о нём.
    const gradeChanges = diffGrades(current.state, nextState);
    const events = summarizeState(current.state, nextState);
    const reason = typeof req.body?.reason === 'string' && req.body.reason.trim() ? req.body.reason.trim().slice(0, 500) : null;
    const tx = new sql.Transaction(pool);
    await tx.begin();
    let saved;
    try {
      const update = await new sql.Request(tx)
        .input('json', sql.NVarChar(sql.MAX), json)
        .input('expected', sql.Int, expectedVersion)
        .query(`
          UPDATE dbo.AppState
          SET StateJson = @json, Version = Version + 1, UpdatedAt = SYSUTCDATETIME()
          OUTPUT INSERTED.Version AS Version, INSERTED.UpdatedAt AS UpdatedAt
          WHERE StateId = 1 AND Version = @expected;
        `);
      if (!update.recordset.length) {
        await tx.rollback();
        return sendError(res, 409, 'Данные успели измениться. Обнови страницу.');
      }
      saved = update.recordset[0];
      if (gradeChanges.length) {
        await new sql.Request(tx)
          .input('rows', sql.NVarChar(sql.MAX), JSON.stringify(gradeChanges))
          .input('uid', sql.Int, req.user.userId)
          .input('uname', sql.NVarChar(200), req.user.displayName)
          .input('ulegacy', sql.NVarChar(100), req.user.legacyId)
          .input('reason', sql.NVarChar(500), reason)
          .query(`
            INSERT INTO dbo.GradeHistory (ChangedByUserId, ChangedByName, ChangedByLegacyId, ClassName, Subject,
              StudentId, StudentName, Kind, PeriodKey, OldValue, NewValue, Reason)
            SELECT @uid, @uname, @ulegacy, cls, subject, studentId, studentName, kind, period, oldValue, newValue, @reason
            FROM OPENJSON(@rows) WITH (
              cls NVARCHAR(50) '$.cls', subject NVARCHAR(100) '$.subject', studentId NVARCHAR(100) '$.studentId',
              studentName NVARCHAR(200) '$.studentName', kind NVARCHAR(20) '$.kind', period NVARCHAR(20) '$.period',
              oldValue NVARCHAR(10) '$.oldValue', newValue NVARCHAR(10) '$.newValue'
            );
          `);
        await insertAudit(new sql.Request(tx), req, { action: 'grades.change', objectType: 'journal', details: { count: gradeChanges.length } });
      }
      for (const event of events) await insertAudit(new sql.Request(tx), req, event);
      const notes = computeNotifications(current.state, nextState, gradeChanges, req.user);
      if (notes.length) await insertNotifications(new sql.Request(tx), notes);
      await tx.commit();
    } catch (error) {
      try { await tx.rollback(); } catch {}
      throw error;
    }
    res.json({ ok: true, version: saved.Version, updatedAt: saved.UpdatedAt });
  } catch (error) {
    if (error.message?.startsWith('Некорректные') || error.message?.startsWith('В сохранении')) return sendError(res, 400, error.message);
    next(error);
  }
});

app.get('/api/admin/users', requireAuth, requireDirector, async (req, res, next) => {
  try {
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT UserId, Login, Role, DisplayName, LegacyKey, IsActive, CreatedAt
      FROM dbo.Users ORDER BY Role, DisplayName;
    `);
    res.json({ users: result.recordset });
  } catch (error) { next(error); }
});

app.post('/api/admin/users', requireAuth, requireDirector, async (req, res, next) => {
  try {
    const login = cleanLogin(req.body?.login);
    const password = req.body?.password;
    const legacyId = String(req.body?.legacyId || '').trim();
    if (!validateLogin(login)) return sendError(res, 400, 'Логин: 3–32 символа, латинские буквы, цифры, точка, дефис или подчёркивание.');
    validatePassword(password);
    if (!legacyId || legacyId.length > 100) return sendError(res, 400, 'Выбери сотрудника или ученика, которому создаётся учётная запись.');
    const pool = await getPool();
    const stateRow = await getStateRow(pool);
    const person = stateRow.state && findPerson(stateRow.state, legacyId);
    if (!person || !['director', 'deputy', 'teacher', 'student', 'parent'].includes(person.role)) return sendError(res, 400, 'Не найден профиль для этой учётной записи. Сначала добавь человека в журнал.');
    const passwordHash = await hashPassword(password);
    const result = await pool.request()
      .input('login', sql.NVarChar(100), login)
      .input('hash', sql.NVarChar(255), passwordHash)
      .input('role', sql.NVarChar(20), person.role)
      .input('name', sql.NVarChar(200), person.name)
      .input('legacy', sql.NVarChar(100), legacyId)
      .query(`
        INSERT INTO dbo.Users (Login, PasswordHash, Role, DisplayName, LegacyKey, IsActive, MustChangePassword)
        OUTPUT INSERTED.UserId, INSERTED.Login, INSERTED.Role, INSERTED.DisplayName, INSERTED.LegacyKey, INSERTED.IsActive
        VALUES (@login, @hash, @role, @name, @legacy, 1, 1);
      `);
    await logAudit(req, {
      action: 'user.create', objectType: 'user', objectId: result.recordset[0].UserId,
      details: { login, role: person.role, legacyId },
    });
    res.status(201).json({ user: result.recordset[0] });
  } catch (error) {
    if (error.message?.startsWith('Пароль должен')) return sendError(res, 400, error.message);
    if (error.number === 2601 || error.number === 2627) return sendError(res, 409, 'Такой логин или профиль уже привязан к учётной записи.');
    next(error);
  }
});

app.patch('/api/admin/users/:id/password', requireAuth, requireDirector, async (req, res, next) => {
  try {
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId < 1) return sendError(res, 400, 'Некорректный пользователь.');
    validatePassword(req.body?.password);
    const hash = await hashPassword(req.body.password);
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, userId)
      .input('hash', sql.NVarChar(255), hash)
      .query('UPDATE dbo.Users SET PasswordHash = @hash, MustChangePassword = 1 OUTPUT INSERTED.UserId WHERE UserId = @id;');
    if (!result.recordset.length) return sendError(res, 404, 'Пользователь не найден.');
    await pool.request().input('id', sql.Int, userId).query('DELETE FROM dbo.UserSessions WHERE UserId = @id;');
    await logAudit(req, { action: 'user.password.reset', objectType: 'user', objectId: userId });
    res.json({ ok: true });
  } catch (error) {
    if (error.message?.startsWith('Пароль должен')) return sendError(res, 400, error.message);
    next(error);
  }
});

app.patch('/api/admin/users/:id/status', requireAuth, requireDirector, async (req, res, next) => {
  try {
    const userId = Number(req.params.id);
    const active = req.body?.active;
    if (!Number.isInteger(userId) || userId < 1 || typeof active !== 'boolean') return sendError(res, 400, 'Некорректный запрос.');
    if (userId === req.user.userId && !active) return sendError(res, 400, 'Нельзя отключить собственную учётную запись.');
    const pool = await getPool();
    const result = await pool.request().input('id', sql.Int, userId).input('active', sql.Bit, active)
      .query(`UPDATE dbo.Users SET IsActive = @active OUTPUT INSERTED.UserId WHERE UserId = @id;`);
    if (!result.recordset.length) return sendError(res, 404, 'Пользователь не найден.');
    if (!active) await pool.request().input('id', sql.Int, userId).query('DELETE FROM dbo.UserSessions WHERE UserId = @id;');
    await logAudit(req, { action: 'user.status', objectType: 'user', objectId: userId, details: { active } });
    res.json({ ok: true });
  } catch (error) { next(error); }
});

// ---------- История оценок ----------
function intParam(value, min, max, fallback) {
  const n = Number(value);
  return Number.isInteger(n) ? Math.min(max, Math.max(min, n)) : fallback;
}
function textParam(value, max = 200) {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null;
}
// Фильтр по датам: даты приходят как «ГГГГ-ММ-ДД» в местном времени браузера, tz — смещение в минутах.
function addDateRange(query, where, request, column) {
  const tz = intParam(query.tz, -840, 840, 0);
  request.input('tz', sql.Int, tz);
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(query.from || ''))) {
    request.input('from', sql.NVarChar(10), query.from);
    where.push(`${column} >= DATEADD(MINUTE, @tz, CONVERT(DATETIME2, @from, 23))`);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(query.to || ''))) {
    request.input('to', sql.NVarChar(10), query.to);
    where.push(`${column} < DATEADD(MINUTE, @tz, DATEADD(DAY, 1, CONVERT(DATETIME2, @to, 23)))`);
  }
}

app.get('/api/history', requireAuth, async (req, res, next) => {
  try {
    if (!['director', 'deputy', 'teacher'].includes(req.user.role)) return sendError(res, 403, 'История оценок недоступна для этой роли.');
    const pool = await getPool();
    const request = pool.request();
    const where = [];
    const q = req.query;
    if (req.user.role === 'teacher') {
      // учитель видит историю только своих классов и предметов
      const state = (await getStateRow(pool)).state;
      const mine = (state?.assignments || []).filter((a) => String(a.teacher) === String(req.user.legacyId));
      if (!mine.length) return res.json({ rows: [], limit: 0 });
      where.push('(' + mine.map((_, i) => `(ClassName = @c${i} AND Subject = @s${i})`).join(' OR ') + ')');
      mine.forEach((a, i) => {
        request.input(`c${i}`, sql.NVarChar(50), a.cls);
        request.input(`s${i}`, sql.NVarChar(100), a.subject);
      });
    }
    const student = textParam(q.student); if (student) { request.input('student', sql.NVarChar(210), `%${student}%`); where.push('StudentName LIKE @student'); }
    const teacher = textParam(q.teacher); if (teacher) { request.input('teacher', sql.NVarChar(210), `%${teacher}%`); where.push('ChangedByName LIKE @teacher'); }
    const subject = textParam(q.subject, 100); if (subject) { request.input('subject', sql.NVarChar(100), subject); where.push('Subject = @subject'); }
    const cls = textParam(q.cls, 50); if (cls) { request.input('cls', sql.NVarChar(50), cls); where.push('ClassName = @cls'); }
    if (['lesson', 'homework', 'quarter'].includes(q.kind)) { request.input('kind', sql.NVarChar(20), q.kind); where.push('Kind = @kind'); }
    const text = textParam(q.q); if (text) {
      request.input('q', sql.NVarChar(210), `%${text}%`);
      where.push('(StudentName LIKE @q OR Subject LIKE @q OR ChangedByName LIKE @q OR ClassName LIKE @q OR Reason LIKE @q)');
    }
    addDateRange(q, where, request, 'ChangedAt');
    const limit = intParam(q.limit, 1, 500, 200);
    request.input('limit', sql.Int, limit);
    const result = await request.query(`
      SELECT TOP (@limit) HistoryId, ChangedAt, ChangedByName, ClassName, Subject, StudentId, StudentName,
             Kind, PeriodKey, OldValue, NewValue, Reason
      FROM dbo.GradeHistory
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY ChangedAt DESC, HistoryId DESC;
    `);
    res.json({ rows: result.recordset, limit });
  } catch (error) { next(error); }
});

// ---------- Журнал действий (только директор, только чтение) ----------
app.get('/api/admin/audit', requireAuth, requireDirector, async (req, res, next) => {
  try {
    const pool = await getPool();
    const request = pool.request();
    const where = [];
    const q = req.query;
    const action = textParam(q.action, 60); if (action) { request.input('action', sql.NVarChar(70), `${action}%`); where.push('Action LIKE @action'); }
    const user = textParam(q.user); if (user) { request.input('user', sql.NVarChar(210), `%${user}%`); where.push('(UserName LIKE @user OR UserLogin LIKE @user)'); }
    if (['ok', 'denied', 'error'].includes(q.result)) { request.input('result', sql.NVarChar(20), q.result); where.push('Result = @result'); }
    const text = textParam(q.q); if (text) {
      request.input('q', sql.NVarChar(210), `%${text}%`);
      where.push('(Action LIKE @q OR ObjectId LIKE @q OR UserName LIKE @q OR UserLogin LIKE @q OR Details LIKE @q)');
    }
    addDateRange(q, where, request, 'CreatedAt');
    const limit = intParam(q.limit, 1, 500, 200);
    request.input('limit', sql.Int, limit);
    const result = await request.query(`
      SELECT TOP (@limit) AuditId, CreatedAt, UserLogin, UserName, UserRole, Action, ObjectType, ObjectId, Result, Details, IpAddress
      FROM dbo.AuditLogs
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY CreatedAt DESC, AuditId DESC;
    `);
    res.json({ rows: result.recordset, limit });
  } catch (error) { next(error); }
});

// ---------- Резервные копии (только директор) ----------
app.get('/api/admin/backups', requireAuth, requireDirector, async (req, res, next) => {
  try {
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT TOP (200) BackupId, CreatedAt, CreatedByName, FileName, FilePath, SizeBytes, Reason, Verified, VerifiedAt, VerifyError
      FROM dbo.BackupHistory ORDER BY CreatedAt DESC, BackupId DESC;
    `);
    const rows = result.recordset.map(({ FilePath, ...row }) => ({ ...row, FileExists: fs.existsSync(FilePath) }));
    res.json({ rows, folder: BACKUP_DIR });
  } catch (error) { next(error); }
});

app.post('/api/admin/backups', requireAuth, requireDirector, async (req, res, next) => {
  let file = null;
  try {
    const reason = textParam(req.body?.reason, 200) || 'Вручную';
    file = await createBackupFile('manual');
    const verify = await verifyBackupFile(file);
    const id = await recordBackup({ userId: req.user.userId, userName: req.user.displayName, file, reason, verify });
    await logAudit(req, { action: 'backup.create', objectType: 'backup', objectId: id, result: verify.ok ? 'ok' : 'error', details: { file: path.basename(file), verified: verify.ok } });
    if (!verify.ok) return sendError(res, 500, `Копия создана, но не прошла проверку: ${verify.error}`);
    res.status(201).json({ ok: true, id });
  } catch (error) {
    await logAudit(req, { action: 'backup.create', objectType: 'backup', result: 'error', details: { error: String(error.message).slice(0, 500) } });
    next(error);
  }
});

async function findBackup(pool, id) {
  const result = await pool.request().input('id', sql.Int, id).query('SELECT BackupId, FileName, FilePath FROM dbo.BackupHistory WHERE BackupId = @id;');
  return result.recordset[0];
}

app.post('/api/admin/backups/:id/verify', requireAuth, requireDirector, async (req, res, next) => {
  try {
    const id = intParam(req.params.id, 1, 2147483647, 0);
    const pool = await getPool();
    const row = id && await findBackup(pool, id);
    if (!row) return sendError(res, 404, 'Резервная копия не найдена.');
    if (!insideBackupDir(row.FilePath) || !fs.existsSync(row.FilePath)) return sendError(res, 404, 'Файл копии не найден на диске.');
    const verify = await verifyBackupFile(row.FilePath);
    await pool.request().input('id', sql.Int, id).input('ok', sql.Bit, verify.ok).input('err', sql.NVarChar(1000), verify.ok ? null : verify.error)
      .query('UPDATE dbo.BackupHistory SET Verified = @ok, VerifiedAt = SYSUTCDATETIME(), VerifyError = @err WHERE BackupId = @id;');
    await logAudit(req, { action: 'backup.verify', objectType: 'backup', objectId: id, result: verify.ok ? 'ok' : 'error' });
    res.json({ ok: verify.ok, error: verify.error || null });
  } catch (error) { next(error); }
});

app.get('/api/admin/backups/:id/download', requireAuth, requireDirector, async (req, res, next) => {
  try {
    const id = intParam(req.params.id, 1, 2147483647, 0);
    const pool = await getPool();
    const row = id && await findBackup(pool, id);
    if (!row || !insideBackupDir(row.FilePath) || !fs.existsSync(row.FilePath)) return sendError(res, 404, 'Файл копии не найден.');
    await logAudit(req, { action: 'backup.download', objectType: 'backup', objectId: id });
    res.download(row.FilePath, row.FileName);
  } catch (error) { next(error); }
});

// ---------- Уведомления: пользователь видит только свои ----------
async function insertNotifications(request, rows) {
  await request.input('rows', sql.NVarChar(sql.MAX), JSON.stringify(rows)).query(`
    INSERT INTO dbo.UserNotifications (UserLegacyId, Type, Title, Body, Link)
    SELECT [to], type, title, body, link
    FROM OPENJSON(@rows) WITH ([to] NVARCHAR(100) '$.to', type NVARCHAR(30) '$.type', title NVARCHAR(200) '$.title', body NVARCHAR(500) '$.body', link NVARCHAR(30) '$.link');
  `);
}

app.get('/api/notifications', requireAuth, async (req, res, next) => {
  try {
    const pool = await getPool();
    const limit = intParam(req.query.limit, 1, 200, 50);
    const unreadOnly = req.query.unread === '1';
    const rows = await pool.request().input('me', sql.NVarChar(100), String(req.user.legacyId)).input('limit', sql.Int, limit)
      .query(`SELECT TOP (@limit) NotificationId, CreatedAt, Type, Title, Body, Link, IsRead
              FROM dbo.UserNotifications WHERE UserLegacyId = @me ${unreadOnly ? 'AND IsRead = 0' : ''}
              ORDER BY CreatedAt DESC, NotificationId DESC;`);
    const unread = await pool.request().input('me', sql.NVarChar(100), String(req.user.legacyId))
      .query('SELECT COUNT(*) AS total FROM dbo.UserNotifications WHERE UserLegacyId = @me AND IsRead = 0;');
    res.json({ rows: rows.recordset, unread: unread.recordset[0].total });
  } catch (error) { next(error); }
});

app.post('/api/notifications/read', requireAuth, async (req, res, next) => {
  try {
    const pool = await getPool();
    const request = pool.request().input('me', sql.NVarChar(100), String(req.user.legacyId));
    if (req.body?.all === true) {
      await request.query('UPDATE dbo.UserNotifications SET IsRead = 1, ReadAt = SYSUTCDATETIME() WHERE UserLegacyId = @me AND IsRead = 0;');
    } else {
      const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 200);
      if (!ids.length) return sendError(res, 400, 'Не указаны уведомления.');
      // чужие уведомления отметить нельзя: условие UserLegacyId = @me
      await request.input('ids', sql.NVarChar(sql.MAX), JSON.stringify(ids))
        .query('UPDATE dbo.UserNotifications SET IsRead = 1, ReadAt = SYSUTCDATETIME() WHERE UserLegacyId = @me AND IsRead = 0 AND NotificationId IN (SELECT value FROM OPENJSON(@ids));');
    }
    res.json({ ok: true });
  } catch (error) { next(error); }
});

// ---------- Завершение учебного года (только директор, одной транзакцией) ----------
app.post('/api/admin/year-end', requireAuth, requireDirector, async (req, res, next) => {
  try {
    const { moves, newYear } = req.body || {};
    let backupName = null;
    if (req.body?.skipBackup !== true) {
      try {
        const file = await createBackupFile('pre-transfer');
        const verify = await verifyBackupFile(file);
        if (!verify.ok) throw new Error(verify.error);
        await recordBackup({ userId: req.user.userId, userName: req.user.displayName, file, reason: 'Автоматически перед переводом учеников', verify });
        backupName = path.basename(file);
      } catch (error) {
        return sendError(res, 500, `Не удалось создать резервную копию перед переводом, перевод НЕ выполнен. ${String(error.message).slice(0, 300)}`);
      }
    }
    const pool = await getPool();
    const tx = new sql.Transaction(pool);
    await tx.begin();
    try {
      const row = await new sql.Request(tx).query('SELECT StateJson, Version FROM dbo.AppState WITH (UPDLOCK, HOLDLOCK) WHERE StateId = 1;');
      if (!row.recordset.length) throw new HttpError(409, 'Сохранение журнала ещё не создано.');
      const { next, summary } = applyYearEnd(JSON.parse(row.recordset[0].StateJson), moves, newYear);
      const json = JSON.stringify(next);
      if (Buffer.byteLength(json, 'utf8') > MAX_STATE_BYTES) throw new HttpError(413, 'Размер сохранения превышает 8 МБ.');
      const updated = await new sql.Request(tx).input('json', sql.NVarChar(sql.MAX), json)
        .query('UPDATE dbo.AppState SET StateJson = @json, Version = Version + 1, UpdatedAt = SYSUTCDATETIME() OUTPUT INSERTED.Version AS Version WHERE StateId = 1;');
      await insertAudit(new sql.Request(tx), req, { action: 'year.transfer', objectType: 'academic-year', objectId: newYear, details: { ...summary, backup: backupName } });
      await tx.commit();
      res.json({ ok: true, summary, version: updated.recordset[0].Version, backup: backupName });
    } catch (error) {
      try { await tx.rollback(); } catch {}
      throw error;
    }
  } catch (error) {
    if (error instanceof HttpError) return sendError(res, error.status, error.message);
    await logAudit(req, { action: 'year.transfer', result: 'error', details: { error: String(error.message).slice(0, 400) } });
    next(error);
  }
});

// Production: serve the built React app from the same origin as the API.
const distPath = path.resolve(__dirname, '..', 'dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath, { index: false, maxAge: '1h' }));
  app.get(/.*/, (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

app.use((error, req, res, next) => {
  console.error(`[${new Date().toISOString()}]`, error?.message || error);
  if (res.headersSent) return next(error);
  const message = process.env.NODE_ENV === 'production'
    ? 'Ошибка сервера. Проверь окно сервера и подключение к SQL Server.'
    : (error.message || 'Внутренняя ошибка сервера.');
  res.status(500).json({ error: message });
});

async function start() {
  await ensureSchema();
  await runMigrations();
  app.listen(PORT, HOST, () => {
    console.log(`SchoolJournal LAN server started. Версия ${APP_VERSION}`);
    console.log(`API: http://${HOST}:${PORT}/api/health`);
    console.log(`Database: ${process.env.SQL_SERVER || '(localdb)\\MSSQLLocalDB'} / ${process.env.SQL_DATABASE || 'SchoolJournal'}`);
    if (HOST === '127.0.0.1') console.log('Development API listens only on this PC; Vite proxies /api requests.');
  });
}

start().catch((error) => {
  console.error('\nНе удалось запустить сервер SchoolJournal.');
  console.error(error.message || error);
  console.error('\nПроверь, что LocalDB запущен, база SchoolJournal существует, установлен ODBC Driver 17/18, а Node.js 22 x64.');
  process.exit(1);
});
