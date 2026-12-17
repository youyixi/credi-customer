import { db } from './db.js';
import { hashPassword } from './auth.js';
import { nowStr, HttpError } from './service.js';

/* ============================================================
 * 账号与系统配置
 * - 首次启动自动初始化内置管理员 admin/admin 与老账号 hello（密码取 AUTH_PASSWORD，默认 55555）
 * - 旧版无 user_id 的数据自动归属到 hello 账号
 * - 系统配置存 credi_settings：allow_register = '1' | '0'
 * ============================================================ */

export const BUILTIN_ADMIN_USERNAME = String(process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase();
const BUILTIN_ADMIN_PASSWORD = String(process.env.ADMIN_PASSWORD || 'admin');
export const LEGACY_USERNAME = String(process.env.AUTH_USERNAME || 'hello').trim().toLowerCase();
const LEGACY_PASSWORD = String(process.env.AUTH_PASSWORD || '55555');

const USERNAME_RE = /^[a-z0-9_\u4e00-\u9fa5]{2,20}$/;

export function normalizeUsername(input) {
  return String(input == null ? '' : input).trim().toLowerCase();
}

export function validateUsername(username) {
  const u = normalizeUsername(username);
  if (!USERNAME_RE.test(u)) {
    throw new HttpError(400, '账号需为 2–20 位字母、数字、下划线或中文');
  }
  return u;
}

export function validatePassword(password) {
  const p = String(password == null ? '' : password);
  if (p.length < 4 || p.length > 64) {
    throw new HttpError(400, '密码长度需为 4–64 位');
  }
  return p;
}

/* ---------- 系统配置 ---------- */
export async function getSetting(key, defaultValue = '') {
  const row = await db.get('SELECT value FROM credi_settings WHERE `key` = ?', [key]);
  return row ? row.value : defaultValue;
}

export async function setSetting(key, value) {
  const ts = nowStr();
  const exist = await db.get('SELECT `key` FROM credi_settings WHERE `key` = ?', [key]);
  if (exist) {
    await db.run('UPDATE credi_settings SET value = ?, updated_at = ? WHERE `key` = ?', [String(value), ts, key]);
  } else {
    await db.run('INSERT INTO credi_settings (`key`, value, updated_at) VALUES (?, ?, ?)', [key, String(value), ts]);
  }
  return getSetting(key);
}

export async function isRegisterAllowed() {
  return (await getSetting('allow_register', '0')) === '1';
}

/* ---------- 初始化账号与归属旧数据 ---------- */
async function ensureAccount(username, password, role) {
  const name = normalizeUsername(username);
  let user = await db.get('SELECT * FROM credi_users WHERE username = ?', [name]);
  if (!user) {
    const ts = nowStr();
    const res = await db.run(
      'INSERT INTO credi_users (username, password_hash, role, cred_version, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)',
      [name, hashPassword(password), role, ts, ts]
    );
    user = await db.get('SELECT * FROM credi_users WHERE id = ?', [res.id]);
    console.log(`[users] 已初始化${role === 'admin' ? '管理员' : '账号'}：${name}`);
  }
  return user;
}

export async function ensureSeedAccounts() {
  // 1. 内置管理员 admin / admin
  await ensureAccount(BUILTIN_ADMIN_USERNAME, BUILTIN_ADMIN_PASSWORD, 'admin');
  // 2. 老账号 hello（保留原密码 AUTH_PASSWORD）
  const hello = await ensureAccount(LEGACY_USERNAME, LEGACY_PASSWORD, 'user');
  // 3. 旧版数据（user_id = 0）归属给 hello
  for (const t of ['credi_customers', 'credi_credits', 'credi_repayments']) {
    const r = await db.run(`UPDATE ${t} SET user_id = ? WHERE user_id = 0`, [hello.id]);
    if (r.changes > 0) console.log(`[users] 已将 ${t} 的 ${r.changes} 条历史数据归属到账号 ${hello.username}`);
  }
  // 4. 默认配置：不开放注册
  const exist = await db.get('SELECT `key` FROM credi_settings WHERE `key` = ?', ['allow_register']);
  if (!exist) await setSetting('allow_register', '0');
  return { admin: BUILTIN_ADMIN_USERNAME, legacy: hello.username, legacyUserId: Number(hello.id) };
}

/* ---------- 账号查询 ---------- */
export function publicUser(u) {
  return { id: Number(u.id), username: u.username, role: u.role };
}

export async function findUserByUsername(username, withHash = false) {
  const row = await db.get('SELECT * FROM credi_users WHERE username = ?', [normalizeUsername(username)]);
  if (!row) return null;
  if (withHash) return row;
  return publicUser(row);
}

export async function listUsers() {
  const rows = await db.all(
    `SELECT u.id, u.username, u.role, u.created_at,
      (SELECT COUNT(*) FROM credi_customers c WHERE c.user_id = u.id) AS customer_count,
      IFNULL((SELECT SUM(cr.amount_cents) FROM credi_credits cr WHERE cr.user_id = u.id), 0) AS total_credit,
      IFNULL((SELECT SUM(rp.amount_cents) FROM credi_repayments rp WHERE rp.user_id = u.id), 0) AS total_repaid
     FROM credi_users u ORDER BY CASE WHEN u.role = 'admin' THEN 0 ELSE 1 END, u.id ASC`
  );
  return rows.map((r) => ({
    id: Number(r.id),
    username: r.username,
    role: r.role,
    created_at: r.created_at,
    builtin: r.username === BUILTIN_ADMIN_USERNAME,
    customer_count: Number(r.customer_count),
    balance: Math.max(0, Number(r.total_credit) - Number(r.total_repaid)),
  }));
}

/* ---------- 创建 / 修改 / 删除账号 ---------- */
export async function createUser({ username, password, role = 'user' }) {
  const name = validateUsername(username);
  const pwd = validatePassword(password);
  const r = role === 'admin' ? 'admin' : 'user';
  const exist = await db.get('SELECT id FROM credi_users WHERE username = ?', [name]);
  if (exist) throw new HttpError(409, `账号「${name}」已存在`);
  const ts = nowStr();
  const res = await db.run(
    'INSERT INTO credi_users (username, password_hash, role, cred_version, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)',
    [name, hashPassword(pwd), r, ts, ts]
  );
  const row = await db.get('SELECT id, username, role, created_at FROM credi_users WHERE id = ?', [res.id]);
  return { id: Number(row.id), username: row.username, role: row.role, created_at: row.created_at, builtin: false, customer_count: 0, balance: 0 };
}

/** 自助注册：仅在开启注册时可用，只能创建普通账号 */
export async function registerUser({ username, password }) {
  if (!(await isRegisterAllowed())) {
    throw new HttpError(403, '当前暂未开放注册，请联系管理员');
  }
  const user = await createUser({ username, password, role: 'user' });
  const full = await db.get('SELECT * FROM credi_users WHERE id = ?', [user.id]);
  return full;
}

export async function updateUser(id, { password, role }, actor) {
  const target = await db.get('SELECT * FROM credi_users WHERE id = ?', [id]);
  if (!target) throw new HttpError(404, '账号不存在');
  let changes = [];
  let bumpVersion = false;

  if (role && role !== target.role) {
    if (role !== 'admin' && role !== 'user') throw new HttpError(400, '角色不合法');
    if (target.username === BUILTIN_ADMIN_USERNAME) throw new HttpError(400, '内置管理员账号不能修改角色');
    if (Number(target.id) === Number(actor.id)) throw new HttpError(400, '不能修改自己的账号角色');
    if (target.role === 'admin' && role === 'user') {
      const c = await db.get("SELECT COUNT(*) AS c FROM credi_users WHERE role = 'admin'");
      if (Number(c.c) <= 1) throw new HttpError(400, '至少需要保留一个管理员账号');
    }
    await db.run('UPDATE credi_users SET role = ?, updated_at = ? WHERE id = ?', [role, nowStr(), id]);
    changes.push(role === 'admin' ? '已设为管理员' : '已设为普通账号');
  }

  if (password != null && password !== '') {
    const pwd = validatePassword(password);
    await db.run(
      'UPDATE credi_users SET password_hash = ?, cred_version = cred_version + 1, updated_at = ? WHERE id = ?',
      [hashPassword(pwd), nowStr(), id]
    );
    bumpVersion = true;
    changes.push('密码已重置');
  }

  if (!changes.length) throw new HttpError(400, '没有需要修改的内容');
  const row = await db.get('SELECT id, username, role, created_at FROM credi_users WHERE id = ?', [id]);
  return { id: Number(row.id), username: row.username, role: row.role, created_at: row.created_at, bumped: bumpVersion };
}

export async function deleteUser(id, actor) {
  const target = await db.get('SELECT * FROM credi_users WHERE id = ?', [id]);
  if (!target) throw new HttpError(404, '账号不存在');
  if (Number(target.id) === Number(actor.id)) throw new HttpError(400, '不能删除当前登录的账号');
  if (target.username === BUILTIN_ADMIN_USERNAME) throw new HttpError(400, '内置管理员账号不能删除');
  if (target.role === 'admin') {
    const c = await db.get("SELECT COUNT(*) AS c FROM credi_users WHERE role = 'admin'");
    if (Number(c.c) <= 1) throw new HttpError(400, '至少需要保留一个管理员账号');
  }
  // 删除账号同时清理该账号名下的全部客户与账目数据
  await db.run('DELETE FROM credi_repayments WHERE user_id = ?', [id]);
  await db.run('DELETE FROM credi_credits WHERE user_id = ?', [id]);
  await db.run('DELETE FROM credi_customers WHERE user_id = ?', [id]);
  await db.run('DELETE FROM credi_users WHERE id = ?', [id]);
  return { ok: true };
}