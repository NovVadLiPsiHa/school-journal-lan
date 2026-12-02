const { sql, getPool } = require('./db');

function clientIp(req) {
  return String(req?.ip || '').slice(0, 64);
}

function trimDetails(details) {
  if (details == null) return null;
  const text = typeof details === 'string' ? details : JSON.stringify(details);
  return text.length > 4000 ? `${text.slice(0, 3997)}...` : text;
}

// Запись в журнал действий через уже созданный Request (например, внутри транзакции).
// Ошибки НЕ скрываются: если запись не удалась, транзакция откатывается.
async function insertAudit(request, req, event) {
  const actor = event.actor || req?.user || {};
  await request
    .input('uid', sql.Int, Number.isInteger(actor.userId) ? actor.userId : null)
    .input('login', sql.NVarChar(100), actor.login ? String(actor.login).slice(0, 100) : null)
    .input('uname', sql.NVarChar(200), actor.displayName ? String(actor.displayName).slice(0, 200) : null)
    .input('role', sql.NVarChar(20), actor.role ? String(actor.role).slice(0, 20) : null)
    .input('action', sql.NVarChar(60), String(event.action).slice(0, 60))
    .input('otype', sql.NVarChar(60), event.objectType ? String(event.objectType).slice(0, 60) : null)
    .input('oid', sql.NVarChar(200), event.objectId != null ? String(event.objectId).slice(0, 200) : null)
    .input('result', sql.NVarChar(20), event.result || 'ok')
    .input('details', sql.NVarChar(sql.MAX), trimDetails(event.details))
    .input('ip', sql.NVarChar(64), clientIp(req))
    .query(`
      INSERT INTO dbo.AuditLogs (UserId, UserLogin, UserName, UserRole, Action, ObjectType, ObjectId, Result, Details, IpAddress)
      VALUES (@uid, @login, @uname, @role, @action, @otype, @oid, @result, @details, @ip);
    `);
}

// Обычная запись: журнал не должен ломать основную операцию, поэтому ошибка только в консоль.
async function logAudit(req, event) {
  try {
    const pool = await getPool();
    await insertAudit(pool.request(), req, event);
  } catch (error) {
    console.error('Не удалось записать в журнал действий:', error.message);
  }
}

module.exports = { insertAudit, logAudit, clientIp };
