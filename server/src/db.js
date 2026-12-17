import 'dotenv/config';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const client = (process.env.DB_CLIENT || 'sqlite').toLowerCase();

let adapter;

if (client === 'mysql') {
  const mysql = await import('mysql2/promise');
  const pool = mysql.createPool({
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER || 'root',
    password: process.env.MYSQL_PASSWORD || '',
    database: process.env.MYSQL_DATABASE || 'credicustomer',
    waitForConnections: true,
    connectionLimit: 10,
    charset: 'utf8mb4',
    supportBigNumbers: true,
    bigNumberStrings: false,
    dateStrings: true,
    // MySQL 8.x 默认 caching_sha2_password；本机 / 内网未启用 TLS 时允许获取服务端公钥
    allowPublicKeyRetrieval: true,
  });

  adapter = {
    dialect: 'mysql',
    async all(sql, params = []) {
      const [rows] = await pool.query(sql, params);
      return rows;
    },
    async get(sql, params = []) {
      const [rows] = await pool.query(sql, params);
      return rows[0] || null;
    },
    async run(sql, params = []) {
      const [res] = await pool.query(sql, params);
      return { id: Number(res.insertId) || 0, changes: Number(res.affectedRows) || 0 };
    },
    async exec(sql) {
      await pool.query(sql);
    },
    async close() {
      await pool.end();
    },
  };
} else {
  const Database = (await import('better-sqlite3')).default;
  const file = path.resolve(rootDir, process.env.SQLITE_FILE || './data/credicustomer.db');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  adapter = {
    dialect: 'sqlite',
    async all(sql, params = []) {
      return db.prepare(sql).all(params);
    },
    async get(sql, params = []) {
      return db.prepare(sql).get(params) || null;
    },
    async run(sql, params = []) {
      const r = db.prepare(sql).run(params);
      return { id: Number(r.lastInsertRowid), changes: Number(r.changes) };
    },
    async exec(sql) {
      db.exec(sql);
    },
    async close() {
      db.close();
    },
  };
}

/* ============================================================
 * 表结构（全部以 credi_ 为前缀）
 *   credi_users       账号（admin 管理员 / user 普通账号）
 *   credi_settings    系统配置（如 allow_register 是否开放注册）
 *   credi_customers   客户（按 user_id 归属账号）
 *   credi_credits     赊账记录（按 user_id 归属账号）
 *   credi_repayments  还款记录（按 user_id 归属账号）
 * ============================================================ */
const SQLITE_DDL = [
  `CREATE TABLE IF NOT EXISTS credi_users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    cred_version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS credi_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS credi_customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    phone TEXT,
    remark TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS credi_credits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    customer_id INTEGER NOT NULL,
    amount_cents INTEGER NOT NULL,
    item TEXT,
    note TEXT,
    credit_date TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS credi_repayments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    customer_id INTEGER NOT NULL,
    credit_id INTEGER,
    amount_cents INTEGER NOT NULL,
    method TEXT,
    note TEXT,
    repay_date TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
];

const MYSQL_DDL = [
  `CREATE TABLE IF NOT EXISTS credi_users (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(32) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(16) NOT NULL DEFAULT 'user',
    cred_version INT NOT NULL DEFAULT 1,
    created_at VARCHAR(19) NOT NULL,
    updated_at VARCHAR(19) NOT NULL,
    UNIQUE KEY uk_credi_users_username (username)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS credi_settings (
    \`key\` VARCHAR(64) NOT NULL PRIMARY KEY,
    value VARCHAR(255) NOT NULL,
    updated_at VARCHAR(19) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS credi_customers (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    name VARCHAR(64) NOT NULL,
    phone VARCHAR(32) NULL,
    remark VARCHAR(255) NULL,
    created_at VARCHAR(19) NOT NULL,
    updated_at VARCHAR(19) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS credi_credits (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    customer_id INT NOT NULL,
    amount_cents BIGINT NOT NULL,
    item VARCHAR(100) NULL,
    note VARCHAR(255) NULL,
    credit_date VARCHAR(10) NOT NULL,
    created_at VARCHAR(19) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS credi_repayments (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    customer_id INT NOT NULL,
    credit_id INT NULL,
    amount_cents BIGINT NOT NULL,
    method VARCHAR(16) NULL,
    note VARCHAR(255) NULL,
    repay_date VARCHAR(10) NOT NULL,
    created_at VARCHAR(19) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

/* 需要 user_id 归属列的账务表 */
const DATA_TABLES = ['credi_customers', 'credi_credits', 'credi_repayments'];

export async function tableExists(name) {
  if (adapter.dialect === 'mysql') {
    const r = await adapter.get(
      'SELECT COUNT(*) AS c FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?',
      [name]
    );
    return Number(r && r.c) > 0;
  }
  const r = await adapter.get("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?", [name]);
  return !!r;
}

async function columnExists(table, column) {
  if (adapter.dialect === 'mysql') {
    const r = await adapter.get(
      'SELECT COUNT(*) AS c FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?',
      [table, column]
    );
    return Number(r && r.c) > 0;
  }
  const cols = await adapter.all(`PRAGMA table_info(${table})`);
  return cols.some((c) => c.name === column);
}

async function ensureIndex(name, table, cols) {
  if (adapter.dialect === 'mysql') {
    const r = await adapter.get(
      'SELECT COUNT(*) AS c FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ?',
      [table, name]
    );
    if (Number(r && r.c) > 0) return;
    await adapter.exec(`CREATE INDEX ${name} ON ${table} (${cols.join(', ')})`);
    return;
  }
  await adapter.exec(`CREATE INDEX IF NOT EXISTS ${name} ON ${table} (${cols.join(', ')})`);
}

/* 旧版本地测试库迁移：无前缀 customers / credits / repayments -> credi_ 前缀（保留原 id 与数据） */
async function migrateLegacyTables() {
  const pairs = [
    ['customers', 'credi_customers'],
    ['credits', 'credi_credits'],
    ['repayments', 'credi_repayments'],
  ];
  for (const [oldName, newName] of pairs) {
    const hasOld = await tableExists(oldName);
    const hasNew = await tableExists(newName);
    if (hasOld && !hasNew) {
      await adapter.exec(`ALTER TABLE ${oldName} RENAME TO ${newName}`);
      console.log(`[db] 已迁移旧表 ${oldName} -> ${newName}`);
    }
  }
}

export async function initDb() {
  const ddls = adapter.dialect === 'mysql' ? MYSQL_DDL : SQLITE_DDL;
  const isLegacy = (await tableExists('customers')) && !(await tableExists('credi_customers'));

  // 1. 先创建新表（用户 / 配置），再迁移旧账务表，最后补建不存在的账务表
  for (const ddl of ddls.slice(0, 2)) await adapter.exec(ddl);
  await migrateLegacyTables();
  for (const ddl of ddls.slice(2)) await adapter.exec(ddl);

  // 2. 旧表没有 user_id 列：新增并先置 0，随后在 ensureSeedAccounts() 中归属给 hello 账号
  for (const t of DATA_TABLES) {
    if (!(await columnExists(t, 'user_id'))) {
      const type = adapter.dialect === 'mysql' ? 'INT' : 'INTEGER';
      await adapter.exec(`ALTER TABLE ${t} ADD COLUMN user_id ${type} NOT NULL DEFAULT 0`);
      console.log(`[db] ${t} 新增 user_id 列`);
    }
  }

  // 3. 索引（全部以 idx_credi_ 命名）
  await ensureIndex('idx_credi_customers_user', 'credi_customers', ['user_id']);
  await ensureIndex('idx_credi_credits_user_customer', 'credi_credits', ['user_id', 'customer_id']);
  await ensureIndex('idx_credi_credits_customer', 'credi_credits', ['customer_id']);
  await ensureIndex('idx_credi_credits_date', 'credi_credits', ['credit_date']);
  await ensureIndex('idx_credi_repayments_user_customer', 'credi_repayments', ['user_id', 'customer_id']);
  await ensureIndex('idx_credi_repayments_customer', 'credi_repayments', ['customer_id']);
  await ensureIndex('idx_credi_repayments_date', 'credi_repayments', ['repay_date']);

  return { dialect: adapter.dialect, migratedFromLegacy: isLegacy };
}

export const db = adapter;