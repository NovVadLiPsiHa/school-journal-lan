const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { sql, getPool } = require('./db');

// Папка копий: по умолчанию <проект>/backups. LocalDB работает от вашей учётной записи Windows,
// поэтому может писать в папку вашего проекта. Другую папку можно задать переменной BACKUP_DIR.
const BACKUP_DIR = path.resolve(process.env.BACKUP_DIR || path.join(__dirname, '..', 'backups'));

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

// Полная копия базы. BACKUP DATABASE нельзя выполнять внутри транзакции, поэтому отдельный запрос.
async function createBackupFile(label = 'manual') {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const safeLabel = String(label).replace(/[^a-z0-9-]/gi, '').slice(0, 30) || 'manual';
  const file = path.join(BACKUP_DIR, `SchoolJournal_${safeLabel}_${stamp()}_${crypto.randomBytes(2).toString('hex')}.bak`);
  const pool = await getPool();
  await pool.request().input('path', sql.NVarChar(500), file).query(`
    DECLARE @q NVARCHAR(MAX) = N'BACKUP DATABASE ' + QUOTENAME(DB_NAME()) + N' TO DISK = @p WITH INIT, CHECKSUM, NAME = N''SchoolJournal full backup'';';
    EXEC sp_executesql @q, N'@p NVARCHAR(500)', @p = @path;
  `);
  return file;
}

// RESTORE VERIFYONLY проверяет, что файл читается и контрольные суммы совпадают.
// Это не полное тестовое восстановление: его нужно делать отдельно (см. README_RU.md).
async function verifyBackupFile(file) {
  try {
    const pool = await getPool();
    await pool.request().input('path', sql.NVarChar(500), file).query('RESTORE VERIFYONLY FROM DISK = @path WITH CHECKSUM;');
    return { ok: true };
  } catch (error) {
    return { ok: false, error: String(error.message || error).slice(0, 1000) };
  }
}

async function recordBackup({ userId = null, userName = null, file, reason = null, verify }) {
  const pool = await getPool();
  const size = fs.existsSync(file) ? fs.statSync(file).size : null;
  const result = await pool.request()
    .input('uid', sql.Int, userId)
    .input('uname', sql.NVarChar(200), userName)
    .input('name', sql.NVarChar(260), path.basename(file))
    .input('path', sql.NVarChar(500), file)
    .input('size', sql.BigInt, size)
    .input('reason', sql.NVarChar(200), reason ? String(reason).slice(0, 200) : null)
    .input('verified', sql.Bit, verify.ok)
    .input('err', sql.NVarChar(1000), verify.ok ? null : verify.error)
    .query(`
      INSERT INTO dbo.BackupHistory (CreatedByUserId, CreatedByName, FileName, FilePath, SizeBytes, Reason, Verified, VerifiedAt, VerifyError)
      OUTPUT INSERTED.BackupId
      VALUES (@uid, @uname, @name, @path, @size, @reason, @verified, SYSUTCDATETIME(), @err);
    `);
  return result.recordset[0].BackupId;
}

// путь из базы должен лежать внутри папки копий
function insideBackupDir(file) {
  const rel = path.relative(BACKUP_DIR, path.resolve(file));
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel);
}

module.exports = { BACKUP_DIR, createBackupFile, verifyBackupFile, recordBackup, insideBackupDir };
