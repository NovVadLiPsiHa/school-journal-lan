// Версионируемые, безопасные и повторно запускаемые миграции.
// Только CREATE ... IF NOT EXISTS: ничего не удаляется и существующие таблицы не меняются.
const { sql, getPool } = require('./db');
const { createBackupFile, verifyBackupFile, recordBackup } = require('./backup');

const idx = (name, table, cols) => `
  IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'${name}' AND object_id = OBJECT_ID(N'dbo.${table}'))
    CREATE INDEX ${name} ON dbo.${table}(${cols});`;

// Триггер запрещает UPDATE и DELETE: записи истории и аудита нельзя тихо исправить или стереть.
const immutable = (table, message) => `
  IF OBJECT_ID(N'dbo.TR_${table}_Immutable', N'TR') IS NULL
    EXEC(N'CREATE TRIGGER dbo.TR_${table}_Immutable ON dbo.${table} INSTEAD OF UPDATE, DELETE AS
      BEGIN SET NOCOUNT ON; THROW 51000, N''${message}'', 1; END');`;

const MIGRATIONS = [
  {
    id: '2026-11-24-001-audit-logs',
    up: [
      `IF OBJECT_ID(N'dbo.AuditLogs', N'U') IS NULL
       CREATE TABLE dbo.AuditLogs (
         AuditId BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_AuditLogs PRIMARY KEY,
         CreatedAt DATETIME2 NOT NULL CONSTRAINT DF_AuditLogs_CreatedAt DEFAULT SYSUTCDATETIME(),
         UserId INT NULL,
         UserLogin NVARCHAR(100) NULL,
         UserName NVARCHAR(200) NULL,
         UserRole NVARCHAR(20) NULL,
         Action NVARCHAR(60) NOT NULL,
         ObjectType NVARCHAR(60) NULL,
         ObjectId NVARCHAR(200) NULL,
         Result NVARCHAR(20) NOT NULL CONSTRAINT DF_AuditLogs_Result DEFAULT N'ok',
         Details NVARCHAR(MAX) NULL,
         IpAddress NVARCHAR(64) NULL
       );`,
      idx('IX_AuditLogs_CreatedAt', 'AuditLogs', 'CreatedAt DESC'),
      idx('IX_AuditLogs_Action', 'AuditLogs', 'Action, CreatedAt DESC'),
      idx('IX_AuditLogs_UserId', 'AuditLogs', 'UserId, CreatedAt DESC'),
      immutable('AuditLogs', 'Записи журнала действий нельзя изменять или удалять.'),
    ],
  },
  {
    id: '2026-11-24-002-grade-history',
    up: [
      `IF OBJECT_ID(N'dbo.GradeHistory', N'U') IS NULL
       CREATE TABLE dbo.GradeHistory (
         HistoryId BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_GradeHistory PRIMARY KEY,
         ChangedAt DATETIME2 NOT NULL CONSTRAINT DF_GradeHistory_ChangedAt DEFAULT SYSUTCDATETIME(),
         ChangedByUserId INT NULL,
         ChangedByName NVARCHAR(200) NOT NULL,
         ChangedByLegacyId NVARCHAR(100) NULL,
         ClassName NVARCHAR(50) NOT NULL,
         Subject NVARCHAR(100) NOT NULL,
         StudentId NVARCHAR(100) NOT NULL,
         StudentName NVARCHAR(200) NOT NULL,
         Kind NVARCHAR(20) NOT NULL,
         PeriodKey NVARCHAR(20) NOT NULL,
         OldValue NVARCHAR(10) NULL,
         NewValue NVARCHAR(10) NULL,
         Reason NVARCHAR(500) NULL,
         CONSTRAINT CK_GradeHistory_Kind CHECK (Kind IN (N'lesson', N'homework', N'quarter'))
       );`,
      idx('IX_GradeHistory_ChangedAt', 'GradeHistory', 'ChangedAt DESC'),
      idx('IX_GradeHistory_Student', 'GradeHistory', 'StudentId, ChangedAt DESC'),
      idx('IX_GradeHistory_ClassSubject', 'GradeHistory', 'ClassName, Subject, ChangedAt DESC'),
      immutable('GradeHistory', 'История оценок неизменяема: записи нельзя изменять или удалять.'),
    ],
  },
  {
    id: '2026-11-24-003-backup-history',
    up: [
      `IF OBJECT_ID(N'dbo.BackupHistory', N'U') IS NULL
       CREATE TABLE dbo.BackupHistory (
         BackupId INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_BackupHistory PRIMARY KEY,
         CreatedAt DATETIME2 NOT NULL CONSTRAINT DF_BackupHistory_CreatedAt DEFAULT SYSUTCDATETIME(),
         CreatedByUserId INT NULL,
         CreatedByName NVARCHAR(200) NULL,
         FileName NVARCHAR(260) NOT NULL,
         FilePath NVARCHAR(500) NOT NULL,
         SizeBytes BIGINT NULL,
         Reason NVARCHAR(200) NULL,
         Verified BIT NOT NULL CONSTRAINT DF_BackupHistory_Verified DEFAULT 0,
         VerifiedAt DATETIME2 NULL,
         VerifyError NVARCHAR(1000) NULL
       );`,
      idx('IX_BackupHistory_CreatedAt', 'BackupHistory', 'CreatedAt DESC'),
    ],
  },
  {
    id: '2026-11-25-004-parent-role-and-attendance-history',
    up: [
      // роль «parent» в таблице Users: расширяем существующее CHECK-ограничение на роль, данные не трогаем
      `DECLARE @name SYSNAME;
       SELECT TOP 1 @name = cc.name FROM sys.check_constraints cc
       WHERE cc.parent_object_id = OBJECT_ID(N'dbo.Users') AND cc.definition LIKE N'%Role%' AND cc.definition NOT LIKE N'%parent%';
       IF @name IS NOT NULL
       BEGIN
         EXEC(N'ALTER TABLE dbo.Users DROP CONSTRAINT ' + @name);
         ALTER TABLE dbo.Users ADD CONSTRAINT CK_Users_Role_v2 CHECK (Role IN (N'director', N'deputy', N'teacher', N'student', N'parent'));
       END;`,
      // тип записи «посещаемость» в истории оценок
      `IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_GradeHistory_Kind' AND definition NOT LIKE N'%attendance%')
       BEGIN
         ALTER TABLE dbo.GradeHistory DROP CONSTRAINT CK_GradeHistory_Kind;
         ALTER TABLE dbo.GradeHistory ADD CONSTRAINT CK_GradeHistory_Kind CHECK (Kind IN (N'lesson', N'homework', N'quarter', N'attendance'));
       END;`,
    ],
  },
  {
    id: '2026-11-25-005-user-notifications',
    up: [
      `IF OBJECT_ID(N'dbo.UserNotifications', N'U') IS NULL
       CREATE TABLE dbo.UserNotifications (
         NotificationId BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_UserNotifications PRIMARY KEY,
         UserLegacyId NVARCHAR(100) NOT NULL,
         CreatedAt DATETIME2 NOT NULL CONSTRAINT DF_UserNotifications_CreatedAt DEFAULT SYSUTCDATETIME(),
         Type NVARCHAR(30) NOT NULL,
         Title NVARCHAR(200) NOT NULL,
         Body NVARCHAR(500) NULL,
         Link NVARCHAR(30) NULL,
         IsRead BIT NOT NULL CONSTRAINT DF_UserNotifications_IsRead DEFAULT 0,
         ReadAt DATETIME2 NULL
       );`,
      idx('IX_UserNotifications_User', 'UserNotifications', 'UserLegacyId, IsRead, CreatedAt DESC'),
    ],
  },
];

async function runMigrations() {
  const pool = await getPool();
  await pool.request().query(`
    IF OBJECT_ID(N'dbo.SchemaMigrations', N'U') IS NULL
      CREATE TABLE dbo.SchemaMigrations (
        MigrationId NVARCHAR(100) NOT NULL CONSTRAINT PK_SchemaMigrations PRIMARY KEY,
        AppliedAt DATETIME2 NOT NULL CONSTRAINT DF_SchemaMigrations_AppliedAt DEFAULT SYSUTCDATETIME()
      );
  `);
  const done = new Set((await pool.request().query('SELECT MigrationId FROM dbo.SchemaMigrations;')).recordset.map((r) => r.MigrationId));
  const pending = MIGRATIONS.filter((m) => !done.has(m.id));
  if (!pending.length) return { applied: [], backupFile: null };

  // Перед изменением структуры: копия базы, если в ней уже есть данные.
  let backupFile = null;
  const counts = (await pool.request().query('SELECT (SELECT COUNT(*) FROM dbo.Users) AS users, (SELECT COUNT(*) FROM dbo.AppState) AS state;')).recordset[0];
  if ((counts.users > 0 || counts.state > 0) && process.env.SKIP_PRESTART_BACKUP !== '1') {
    console.log('Создаю резервную копию перед обновлением структуры базы…');
    backupFile = await createBackupFile('pre-migration');
    const check = await verifyBackupFile(backupFile);
    if (!check.ok) {
      throw new Error(`Резервная копия перед миграцией не прошла проверку, обновление остановлено. ${check.error}`);
    }
    console.log(`Резервная копия создана и проверена: ${backupFile}`);
  }

  const applied = [];
  for (const migration of pending) {
    for (const statement of migration.up) {
      try {
        await pool.request().query(statement);
      } catch (error) {
        throw new Error(`Миграция ${migration.id} остановлена: ${error.message}`);
      }
    }
    await pool.request().input('id', sql.NVarChar(100), migration.id)
      .query('INSERT INTO dbo.SchemaMigrations (MigrationId) VALUES (@id);');
    applied.push(migration.id);
    console.log(`Миграция применена: ${migration.id}`);
  }

  if (backupFile) {
    await recordBackup({ userName: 'Система', file: backupFile, reason: 'Автоматически перед обновлением структуры', verify: { ok: true } });
  }
  return { applied, backupFile };
}

module.exports = { runMigrations, MIGRATIONS };
