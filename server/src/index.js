import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { initDb, db } from './db.js';
import * as svc from './service.js';
import { HttpError } from './service.js';
import {
  AUTH_META, DUMMY_HASH, signToken, verifyPassword, loginGuard, recordFailure,
  recordSuccess, clientIp, requireAuth, requireAdmin, TOKEN_TTL,
} from './auth.js';
import {
  ensureSeedAccounts, findUserByUsername, normalizeUsername, publicUser,
  registerUser, listUsers, createUser, updateUser, deleteUser,
  isRegisterAllowed, setSetting,
} from './users.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.resolve(rootDir, '../client/dist');
const PORT = Number(process.env.PORT || 3100);
const HOST = process.env.HOST || '0.0.0.0';

const init = await initDb();
const dialect = init.dialect;
const seeded = await ensureSeedAccounts();

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

const api = express.Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function issueLogin(res, user) {
  const token = signToken(user);
  res.setHeader('Set-Cookie', `cc_token=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${TOKEN_TTL}`);
  return { token, user: publicUser(user), expiresIn: TOKEN_TTL };
}

/* ===================== 登录 / 注册（公开接口） ===================== */
const LOGIN_DELAY_MS = 350;

api.get('/auth/config', wrap(async (req, res) => {
  res.json({ ok: true, data: { allowRegister: await isRegisterAllowed() } });
}));

api.post('/auth/login', wrap(async (req, res) => {
  const ip = clientIp(req);
  const guard = loginGuard(ip);
  if (!guard.allowed) {
    return res.status(429).json({
      ok: false, code: 'RATE_LIMITED',
      error: `尝试次数过多，请 ${guard.retryAfterSec} 秒后再试`,
      retryAfterSec: guard.retryAfterSec,
    });
  }
  const username = normalizeUsername(req.body && req.body.username);
  const password = String(req.body && req.body.password != null ? req.body.password : '');
  if (!username || !password) {
    return res.status(400).json({ ok: false, code: 'BAD_REQUEST', error: '请输入账号和密码' });
  }
  // 固定延迟，拉平单次尝试耗时
  await new Promise((r) => setTimeout(r, LOGIN_DELAY_MS));
  const user = await findUserByUsername(username, true);
  let ok = false;
  if (user) {
    ok = verifyPassword(password, user.password_hash);
  } else {
    // 账号不存在时也跑一次哈希，避免通过响应时间枚举账号
    verifyPassword(password, DUMMY_HASH);
  }
  if (!ok) {
    const r = recordFailure(ip);
    if (r.locked) {
      return res.status(429).json({
        ok: false, code: 'RATE_LIMITED',
        error: `密码错误次数过多，登录已锁定，请 ${r.retryAfterSec} 秒后再试`,
        retryAfterSec: r.retryAfterSec,
      });
    }
    return res.status(401).json({ ok: false, code: 'BAD_CREDENTIALS', error: `账号或密码错误，还可尝试 ${r.remaining} 次` });
  }
  recordSuccess(ip);
  res.json({ ok: true, data: issueLogin(res, user) });
}));

api.post('/auth/register', wrap(async (req, res) => {
  const ip = clientIp(req);
  const guard = loginGuard(ip);
  if (!guard.allowed) {
    return res.status(429).json({
      ok: false, code: 'RATE_LIMITED',
      error: `尝试次数过多，请 ${guard.retryAfterSec} 秒后再试`,
      retryAfterSec: guard.retryAfterSec,
    });
  }
  if (!(await isRegisterAllowed())) {
    return res.status(403).json({ ok: false, code: 'REGISTER_DISABLED', error: '当前暂未开放注册，请联系管理员' });
  }
  const { username, password } = req.body || {};
  await new Promise((r) => setTimeout(r, LOGIN_DELAY_MS));
  const user = await registerUser({ username, password });
  res.status(201).json({ ok: true, data: issueLogin(res, user) });
}));

api.post('/auth/logout', (req, res) => {
  res.setHeader('Set-Cookie', 'cc_token=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
  res.json({ ok: true, data: { ok: true } });
});

api.get('/auth/me', requireAuth, (req, res) => {
  res.json({ ok: true, data: { id: req.user.id, username: req.user.username, role: req.user.role } });
});

/* 以下全部接口必须登录后才能访问 */
api.use(requireAuth);

api.get('/meta', (req, res) => {
  res.json({ ok: true, data: { dbClient: dialect, appName: 'CrediCustomer 赊账客户管理系统', version: '2.0.0' } });
});

/* ===================== 账务接口（全部按 req.user.id 隔离） ===================== */
/* 概览 */
api.get('/overview', wrap(async (req, res) => res.json({ ok: true, data: await svc.getOverview(req.user.id, req.query.sort) })));

/* 客户 */
api.get('/customers', wrap(async (req, res) => {
  res.json({ ok: true, data: await svc.listCustomers({ userId: req.user.id, q: req.query.q, sort: req.query.sort }) });
}));
api.post('/customers', wrap(async (req, res) => {
  res.status(201).json({ ok: true, data: await svc.createCustomer(req.user.id, req.body || {}) });
}));
api.get('/customers/:id', wrap(async (req, res) => {
  res.json({ ok: true, data: await svc.getCustomerDetail(Number(req.params.id), req.user.id) });
}));
api.put('/customers/:id', wrap(async (req, res) => {
  res.json({ ok: true, data: await svc.updateCustomer(Number(req.params.id), req.user.id, req.body || {}) });
}));
api.delete('/customers/:id', wrap(async (req, res) => {
  res.json({ ok: true, data: await svc.deleteCustomer(Number(req.params.id), req.user.id) });
}));

/* 赊账 */
api.post('/customers/:id/credits', wrap(async (req, res) => {
  res.status(201).json({ ok: true, data: await svc.addCredit(Number(req.params.id), req.user.id, req.body || {}) });
}));
api.delete('/credits/:id', wrap(async (req, res) => {
  res.json({ ok: true, data: await svc.deleteCredit(Number(req.params.id), req.user.id) });
}));

/* 还款 */
api.post('/customers/:id/repayments', wrap(async (req, res) => {
  res.status(201).json({ ok: true, data: await svc.addRepayment(Number(req.params.id), req.user.id, req.body || {}) });
}));
api.delete('/repayments/:id', wrap(async (req, res) => {
  res.json({ ok: true, data: await svc.deleteRepayment(Number(req.params.id), req.user.id) });
}));

/* 报表 */
api.get('/reports/monthly', wrap(async (req, res) => {
  res.json({ ok: true, data: await svc.reportMonthly(req.user.id, req.query.months || 6) });
}));
api.get('/reports/aging', wrap(async (req, res) => {
  res.json({ ok: true, data: await svc.reportAging(req.user.id) });
}));
api.get('/reports/ranking', wrap(async (req, res) => {
  res.json({ ok: true, data: await svc.reportRanking(req.user.id, req.query.limit || 8, req.query.sort) });
}));
api.get('/reports/repay-methods', wrap(async (req, res) => {
  res.json({ ok: true, data: await svc.reportRepayMethods(req.user.id) });
}));

/* 客户对账 CSV 导出 */
api.get('/reports/export.csv', wrap(async (req, res) => {
  const list = await svc.listCustomers({ userId: req.user.id, sort: 'balance' });
  const esc = (v) => {
    const s = String(v == null ? '' : v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const yuan = (c) => (c / 100).toFixed(2);
  const lines = [['客户姓名', '手机号', '累计赊账(元)', '已还金额(元)', '当前欠款(元)', '最近赊账日期', '备注'].join(',')];
  for (const c of list) {
    lines.push([c.name, c.phone, yuan(c.total_credit), yuan(c.total_repaid), yuan(c.balance), c.last_credit_date || '', c.remark].map(esc).join(','));
  }
  const csv = '\uFEFF' + lines.join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="credicustomer-${svc.todayStr()}.csv"`);
  res.send(csv);
}));

/* ===================== 管理员：账号管理 & 系统配置 ===================== */
api.use('/admin', requireAdmin);

api.get('/admin/users', wrap(async (req, res) => {
  res.json({ ok: true, data: await listUsers() });
}));

api.post('/admin/users', wrap(async (req, res) => {
  const { username, password, role } = req.body || {};
  const user = await createUser({ username, password, role });
  res.status(201).json({ ok: true, data: user });
}));

api.put('/admin/users/:id', wrap(async (req, res) => {
  const { password, role } = req.body || {};
  const out = await updateUser(Number(req.params.id), { password, role }, req.user);
  res.json({ ok: true, data: out });
}));

api.delete('/admin/users/:id', wrap(async (req, res) => {
  res.json({ ok: true, data: await deleteUser(Number(req.params.id), req.user) });
}));

api.get('/admin/settings', wrap(async (req, res) => {
  res.json({ ok: true, data: { allowRegister: await isRegisterAllowed() } });
}));

api.put('/admin/settings', wrap(async (req, res) => {
  const raw = req.body && req.body.allowRegister;
  if (typeof raw !== 'boolean') throw new HttpError(400, '参数 allowRegister 应为布尔值');
  const v = await setSetting('allow_register', raw ? '1' : '0');
  res.json({ ok: true, data: { allowRegister: v === '1' } });
}));

app.use('/api', api);

/* 未知 API */
app.use('/api', (req, res) => res.status(404).json({ ok: false, error: '接口不存在' }));

/* 前端静态资源 */
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir, { index: false, maxAge: '1h' }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
} else {
  app.get('/', (req, res) => res.type('text/plain; charset=utf-8').send('CrediCustomer API 已启动，前端尚未构建。'));
}

/* 统一错误处理 */
app.use((err, req, res, next) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ ok: false, code: err.code, error: err.message });
  }
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ ok: false, code: 'BAD_REQUEST', error: '请求体格式错误' });
  }
  console.error('[ERROR]', err);
  res.status(500).json({ ok: false, error: '服务器内部错误' });
});

const server = app.listen(PORT, HOST, () => {
  console.log(`[CrediCustomer] listening on http://${HOST}:${PORT} (db: ${dialect}, seed admin: ${seeded.admin}, seed user: ${seeded.legacy}, token ttl: ${AUTH_META.tokenTtlSec}s)`);
});

function shutdown() {
  server.close(async () => {
    try { await db.close(); } catch (e) { /* ignore */ }
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);