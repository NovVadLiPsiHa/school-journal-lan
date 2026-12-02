const sql = require('mssql/msnodesqlv8');

const config = {
  server: process.env.SQL_SERVER || '(localdb)\\MSSQLLocalDB',
  database: process.env.SQL_DATABASE || 'SchoolJournal',
  driver: process.env.SQL_ODBC_DRIVER || 'ODBC Driver 18 for SQL Server',
  options: {
    trustedConnection: true,
    encrypt: true,
    trustServerCertificate: true,
    enableArithAbort: true,
  },
  pool: { max: 10, min: 0, idleTimeoutMillis: 30000 },
  connectionTimeout: 15000,
  requestTimeout: 30000,
};

let poolPromise;

async function getPool() {
  if (!poolPromise) {
    poolPromise = new sql.ConnectionPool(config).connect().catch((error) => {
      poolPromise = null;
      throw error;
    });
  }
  return poolPromise;
}

// Выполняем DDL по отдельности. SQL Server может компилировать весь batch
// до выполнения IF/ALTER TABLE; поэтому создание индекса на только что
// добавленном LegacyKey должно идти отдельным запросом.
async function ensureSchema() {
  const pool = await getPool();

  const usersTable = await pool.request().query(`
    SELECT OBJECT_ID(N'dbo.Users', N'U') AS UsersObjectId;
  `);
  if (!usersTable.recordset[0]?.UsersObjectId) {
    throw new Error('Таблица dbo.Users не найдена. Сначала выполните SQL-скрипт создания таблиц SchoolJournal.');
  }

  const legacyColumn = await pool.request().query(`
    SELECT COL_LENGTH(N'dbo.Users', N'LegacyKey') AS ColumnLength;
  `);
  if (legacyColumn.recordset[0]?.ColumnLength == null) {
    await pool.request().query(`
      ALTER TABLE dbo.Users ADD LegacyKey NVARCHAR(100) NULL;
    `);
  }

  const legacyIndex = await pool.request().query(`
    SELECT 1 AS Found
    FROM sys.indexes
    WHERE name = N'UX_Users_LegacyKey'
      AND object_id = OBJECT_ID(N'dbo.Users');
  `);
  if (!legacyIndex.recordset.length) {
    await pool.request().query(`
      CREATE UNIQUE INDEX UX_Users_LegacyKey
      ON dbo.Users(LegacyKey)
      WHERE LegacyKey IS NOT NULL;
    `);
  }

  await pool.request().query(`
    IF OBJECT_ID(N'dbo.AppState', N'U') IS NULL
    BEGIN
      CREATE TABLE dbo.AppState (
        StateId INT NOT NULL CONSTRAINT PK_AppState PRIMARY KEY,
        StateJson NVARCHAR(MAX) NOT NULL,
        Version INT NOT NULL CONSTRAINT DF_AppState_Version DEFAULT 1,
        UpdatedAt DATETIME2 NOT NULL CONSTRAINT DF_AppState_UpdatedAt DEFAULT SYSUTCDATETIME(),
        CONSTRAINT CK_AppState_Singleton CHECK (StateId = 1),
        CONSTRAINT CK_AppState_Json CHECK (ISJSON(StateJson) = 1)
      );
    END;
  `);

  const sessionsTable = await pool.request().query(`
    SELECT OBJECT_ID(N'dbo.UserSessions', N'U') AS SessionsObjectId;
  `);
  if (!sessionsTable.recordset[0]?.SessionsObjectId) {
    await pool.request().query(`
      CREATE TABLE dbo.UserSessions (
        SessionHash CHAR(64) NOT NULL CONSTRAINT PK_UserSessions PRIMARY KEY,
        UserId INT NOT NULL,
        ExpiresAt DATETIME2 NOT NULL,
        CreatedAt DATETIME2 NOT NULL CONSTRAINT DF_UserSessions_CreatedAt DEFAULT SYSUTCDATETIME(),
        LastSeenAt DATETIME2 NOT NULL CONSTRAINT DF_UserSessions_LastSeenAt DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_UserSessions_Users FOREIGN KEY (UserId) REFERENCES dbo.Users(UserId) ON DELETE CASCADE
      );
    `);
  }

  const sessionsIndex = await pool.request().query(`
    SELECT 1 AS Found
    FROM sys.indexes
    WHERE name = N'IX_UserSessions_ExpiresAt'
      AND object_id = OBJECT_ID(N'dbo.UserSessions');
  `);
  if (!sessionsIndex.recordset.length) {
    await pool.request().query(`
      CREATE INDEX IX_UserSessions_ExpiresAt ON dbo.UserSessions(ExpiresAt);
    `);
  }

  await pool.request().query(`
    DELETE FROM dbo.UserSessions WHERE ExpiresAt <= SYSUTCDATETIME();
  `);

  return { ok: true };
}

module.exports = { sql, getPool, ensureSchema };
