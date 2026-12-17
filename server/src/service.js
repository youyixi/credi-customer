import { db } from './db.js';

/* ============================================================
 * CrediCustomer 业务逻辑（所有账务数据按 user_id 隔离）
 * 每个导出函数都要求传入当前登录账号 userId，SQL 一律带 user_id 条件，
 * 跨账号读取 / 修改 / 删除都会按“不存在”处理（404）。
 * ============================================================ */

/* ---------- 时间与金额工具 ---------- */
const pad = (n) => String(n).padStart(2, '0');

export function nowStr(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
export function todayStr(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function monthKey(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
export function isValidDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}
/** 将前端金额（元）转为分；非法抛错 */
export function parseAmountToCents(input) {
  const num = Number(input);
  if (!Number.isFinite(num) || num <= 0) throw new HttpError(400, '金额必须为大于 0 的数字');
  const cents = Math.round(num * 100);
  if (cents <= 0) throw new HttpError(400, '金额必须大于 0');
  if (cents > 99999999999) throw new HttpError(400, '金额过大');
  return cents;
}

export class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function requireUserId(userId) {
  const id = Number(userId);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(401, '未登录或登录已过期，请重新登录');
  return id;
}

/* ---------- 欠款分摊（先进先出） ---------- */
export function allocate(credits, repayments) {
  const list = [...credits].sort((a, b) =>
    a.credit_date === b.credit_date ? a.id - b.id : a.credit_date < b.credit_date ? -1 : 1
  );
  const info = new Map();
  for (const c of list) {
    info.set(c.id, { repaidCents: 0, outstandingCents: Number(c.amount_cents) });
  }
  let generalPool = 0;
  for (const r of repayments) {
    const amt = Number(r.amount_cents);
    if (r.credit_id != null && info.has(Number(r.credit_id))) {
      const it = info.get(Number(r.credit_id));
      it.repaidCents += amt;
      it.outstandingCents = Math.max(0, it.outstandingCents - amt);
    } else {
      generalPool += amt;
    }
  }
  for (const c of list) {
    if (generalPool <= 0) break;
    const it = info.get(c.id);
    if (it.outstandingCents > 0) {
      const pay = Math.min(it.outstandingCents, generalPool);
      it.outstandingCents -= pay;
      it.repaidCents += pay;
      generalPool -= pay;
    }
  }
  return info;
}

async function loadLedger(customerId, userId) {
  const uid = requireUserId(userId);
  const customer = await db.get('SELECT * FROM credi_customers WHERE id = ? AND user_id = ?', [customerId, uid]);
  if (!customer) throw new HttpError(404, '客户不存在');
  const credits = await db.all(
    'SELECT * FROM credi_credits WHERE customer_id = ? AND user_id = ? ORDER BY credit_date ASC, id ASC',
    [customerId, uid]
  );
  const repayments = await db.all(
    'SELECT * FROM credi_repayments WHERE customer_id = ? AND user_id = ? ORDER BY repay_date ASC, id ASC',
    [customerId, uid]
  );
  const alloc = allocate(credits, repayments);
  const creditsOut = credits.map((c) => {
    const a = alloc.get(c.id);
    return {
      ...c,
      amount_cents: Number(c.amount_cents),
      repaid_cents: a.repaidCents,
      outstanding_cents: a.outstandingCents,
    };
  });
  const totalCredit = credits.reduce((s, c) => s + Number(c.amount_cents), 0);
  const totalRepaid = repayments.reduce((s, r) => s + Number(r.amount_cents), 0);
  const balance = totalCredit - totalRepaid;
  return {
    customer,
    credits: creditsOut,
    repayments: repayments.map((r) => ({ ...r, amount_cents: Number(r.amount_cents) })),
    summary: {
      totalCredit,
      totalRepaid,
      balance: Math.max(0, balance),
      creditCount: credits.length,
      repaymentCount: repayments.length,
    },
  };
}

/* ---------- 客户 ---------- */
export async function listCustomers({ userId, q = '', sort = 'balance' } = {}) {
  const uid = requireUserId(userId);
  const kw = String(q || '').trim();
  const params = [uid];
  let where = 'WHERE c.user_id = ?';
  if (kw) {
    where += " AND (c.name LIKE ? OR IFNULL(c.phone, '') LIKE ?)";
    params.push(`%${kw}%`, `%${kw}%`);
  }
  const rows = await db.all(
    `SELECT c.*,
      IFNULL((SELECT SUM(amount_cents) FROM credi_credits WHERE customer_id = c.id AND user_id = c.user_id), 0) AS total_credit,
      IFNULL((SELECT SUM(amount_cents) FROM credi_repayments WHERE customer_id = c.id AND user_id = c.user_id), 0) AS total_repaid,
      (SELECT MAX(credit_date) FROM credi_credits WHERE customer_id = c.id AND user_id = c.user_id) AS last_credit_date,
      (SELECT MAX(repay_date) FROM credi_repayments WHERE customer_id = c.id AND user_id = c.user_id) AS last_repay_date
     FROM credi_customers c ${where}`,
    params
  );
  let list = rows.map((r) => {
    const totalCredit = Number(r.total_credit);
    const totalRepaid = Number(r.total_repaid);
    return {
      id: r.id,
      name: r.name,
      phone: r.phone || '',
      remark: r.remark || '',
      created_at: r.created_at,
      updated_at: r.updated_at,
      total_credit: totalCredit,
      total_repaid: totalRepaid,
      balance: Math.max(0, totalCredit - totalRepaid),
      last_credit_date: r.last_credit_date || null,
      last_repay_date: r.last_repay_date || null,
      // 欠款账龄：按“先赊先还”冲抵后，最早一笔仍未结清的赊账
      debt_since: null,
      debt_item: '',
      debt_days: 0,
    };
  });

  // 为仍有欠款的客户计算账龄（最早未结清赊账日期与已欠天数）
  const today = new Date(todayStr() + 'T00:00:00');
  for (const item of list) {
    if (item.balance <= 0) continue;
    const { credits } = await loadLedger(item.id, uid);
    const oldest = credits.find((c) => c.outstanding_cents > 0);
    if (oldest) {
      item.debt_since = oldest.credit_date;
      item.debt_item = oldest.item || '赊账';
      const d0 = new Date(oldest.credit_date + 'T00:00:00');
      item.debt_days = Math.max(0, Math.floor((today - d0) / 86400000));
    }
  }

  if (sort === 'name') {
    list.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'));
  } else if (sort === 'recent') {
    list.sort((a, b) => (b.last_credit_date || '').localeCompare(a.last_credit_date || '') || b.id - a.id);
  } else if (sort === 'time' || sort === 'oldest') {
    // 默认重点欠款对象排序：欠款时间越久越靠前（最早未结清赊账日期升序），日期相同欠款多的在前；已结清客户排最后
    list.sort((a, b) => {
      const ad = a.balance > 0 ? a.debt_since : null;
      const bd = b.balance > 0 ? b.debt_since : null;
      if (ad && bd) {
        if (ad !== bd) return ad < bd ? -1 : 1;
        return b.balance - a.balance || b.id - a.id;
      }
      if (ad) return -1;
      if (bd) return 1;
      return b.id - a.id;
    });
  } else {
    // amount / balance：按欠款金额从高到低
    list.sort((a, b) => b.balance - a.balance || b.id - a.id);
  }
  return list;
}

export async function getCustomerDetail(id, userId) {
  const uid = requireUserId(userId);
  const ledger = await loadLedger(id, uid);
  const timeline = [
    ...ledger.credits.map((c) => ({
      type: 'credit',
      id: c.id,
      date: c.credit_date,
      created_at: c.created_at,
      amount_cents: c.amount_cents,
      title: c.item || '赊账',
      note: c.note || '',
      outstanding_cents: c.outstanding_cents,
    })),
    ...ledger.repayments.map((r) => ({
      type: 'repayment',
      id: r.id,
      date: r.repay_date,
      created_at: r.created_at,
      amount_cents: r.amount_cents,
      title: r.method || '还款',
      note: r.note || '',
      credit_id: r.credit_id,
    })),
  ].sort((a, b) =>
    a.date === b.date ? (a.created_at < b.created_at ? 1 : -1) : a.date < b.date ? 1 : -1
  );
  return { ...ledger, timeline };
}

export async function createCustomer(userId, { name, phone = '', remark = '' }) {
  const uid = requireUserId(userId);
  const n = String(name || '').trim();
  if (!n) throw new HttpError(400, '客户姓名不能为空');
  if (n.length > 30) throw new HttpError(400, '客户姓名不能超过 30 个字');
  const ts = nowStr();
  const res = await db.run(
    'INSERT INTO credi_customers (user_id, name, phone, remark, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    [uid, n, String(phone || '').trim(), String(remark || '').trim(), ts, ts]
  );
  return db.get('SELECT * FROM credi_customers WHERE id = ? AND user_id = ?', [res.id, uid]);
}

export async function updateCustomer(id, userId, { name, phone = '', remark = '' }) {
  const uid = requireUserId(userId);
  const exist = await db.get('SELECT id FROM credi_customers WHERE id = ? AND user_id = ?', [id, uid]);
  if (!exist) throw new HttpError(404, '客户不存在');
  const n = String(name || '').trim();
  if (!n) throw new HttpError(400, '客户姓名不能为空');
  if (n.length > 30) throw new HttpError(400, '客户姓名不能超过 30 个字');
  await db.run('UPDATE credi_customers SET name = ?, phone = ?, remark = ?, updated_at = ? WHERE id = ? AND user_id = ?', [
    n,
    String(phone || '').trim(),
    String(remark || '').trim(),
    nowStr(),
    id,
    uid,
  ]);
  return db.get('SELECT * FROM credi_customers WHERE id = ? AND user_id = ?', [id, uid]);
}

export async function deleteCustomer(id, userId) {
  const uid = requireUserId(userId);
  const exist = await db.get('SELECT id FROM credi_customers WHERE id = ? AND user_id = ?', [id, uid]);
  if (!exist) throw new HttpError(404, '客户不存在');
  await db.run('DELETE FROM credi_repayments WHERE customer_id = ? AND user_id = ?', [id, uid]);
  await db.run('DELETE FROM credi_credits WHERE customer_id = ? AND user_id = ?', [id, uid]);
  await db.run('DELETE FROM credi_customers WHERE id = ? AND user_id = ?', [id, uid]);
  return { ok: true };
}

/* ---------- 赊账 ---------- */
export async function addCredit(customerId, userId, { amount, item = '', note = '', date }) {
  const uid = requireUserId(userId);
  const exist = await db.get('SELECT id FROM credi_customers WHERE id = ? AND user_id = ?', [customerId, uid]);
  if (!exist) throw new HttpError(404, '客户不存在');
  const cents = parseAmountToCents(amount);
  const d = date || todayStr();
  if (!isValidDate(d)) throw new HttpError(400, '日期格式应为 YYYY-MM-DD');
  const ts = nowStr();
  const res = await db.run(
    'INSERT INTO credi_credits (user_id, customer_id, amount_cents, item, note, credit_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [uid, customerId, cents, String(item || '').trim(), String(note || '').trim(), d, ts]
  );
  return db.get('SELECT * FROM credi_credits WHERE id = ? AND user_id = ?', [res.id, uid]);
}

export async function deleteCredit(id, userId) {
  const uid = requireUserId(userId);
  const credit = await db.get('SELECT * FROM credi_credits WHERE id = ? AND user_id = ?', [id, uid]);
  if (!credit) throw new HttpError(404, '赊账记录不存在');
  const ledger = await loadLedger(credit.customer_id, uid);
  // 校验删除后客户余额不为负（已有还款且还款被这笔赊账“占用”时）
  const totalCreditAfter = ledger.summary.totalCredit - Number(credit.amount_cents);
  if (totalCreditAfter < ledger.summary.totalRepaid) {
    throw new HttpError(400, '该笔赊账已有还款对应，删除后余额将为负，请先删除对应还款记录');
  }
  await db.run('DELETE FROM credi_credits WHERE id = ? AND user_id = ?', [id, uid]);
  return { ok: true };
}

/* ---------- 还款 ---------- */
export async function addRepayment(customerId, userId, { amount, method = '现金', note = '', date, credit_id = null }) {
  const uid = requireUserId(userId);
  const ledger = await loadLedger(customerId, uid);
  const cents = parseAmountToCents(amount);
  const d = date || todayStr();
  if (!isValidDate(d)) throw new HttpError(400, '日期格式应为 YYYY-MM-DD');
  if (ledger.summary.balance <= 0) throw new HttpError(400, '该客户当前没有欠款，无需还款');
  if (cents > ledger.summary.balance) {
    throw new HttpError(400, `还款金额不能大于当前欠款 ¥${(ledger.summary.balance / 100).toFixed(2)}`);
  }
  let creditId = null;
  if (credit_id != null && credit_id !== '') {
    creditId = Number(credit_id);
    const c = ledger.credits.find((x) => x.id === creditId);
    if (!c) throw new HttpError(400, '指定的赊账记录不属于该客户');
    if (c.outstanding_cents <= 0) throw new HttpError(400, '该笔赊账已结清');
    if (cents > c.outstanding_cents) {
      throw new HttpError(400, `该笔赊账剩余 ¥${(c.outstanding_cents / 100).toFixed(2)}，还款金额不能超过剩余欠款`);
    }
  }
  const ts = nowStr();
  const res = await db.run(
    'INSERT INTO credi_repayments (user_id, customer_id, credit_id, amount_cents, method, note, repay_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [uid, customerId, creditId, cents, String(method || '现金').trim(), String(note || '').trim(), d, ts]
  );
  return db.get('SELECT * FROM credi_repayments WHERE id = ? AND user_id = ?', [res.id, uid]);
}

export async function deleteRepayment(id, userId) {
  const uid = requireUserId(userId);
  const r = await db.get('SELECT * FROM credi_repayments WHERE id = ? AND user_id = ?', [id, uid]);
  if (!r) throw new HttpError(404, '还款记录不存在');
  await db.run('DELETE FROM credi_repayments WHERE id = ? AND user_id = ?', [id, uid]);
  return { ok: true };
}

/* ---------- 概览 ---------- */
export async function getOverview(userId, sort = 'time') {
  const uid = requireUserId(userId);
  // 重点欠款对象：默认按欠款时间从久到近（time），可传 amount 按欠款金额排序
  const key = (sort === 'amount' || sort === 'balance') ? 'amount' : 'time';
  const customers = await listCustomers({ userId: uid, sort: key });
  const totalCredit = customers.reduce((s, c) => s + c.total_credit, 0);
  const totalRepaid = customers.reduce((s, c) => s + c.total_repaid, 0);
  const totalOutstanding = customers.reduce((s, c) => s + c.balance, 0);
  const debtors = customers.filter((c) => c.balance > 0);

  const mk = monthKey();
  const td = todayStr();
  const monthCredit = await db.get(
    'SELECT IFNULL(SUM(amount_cents), 0) AS s FROM credi_credits WHERE user_id = ? AND substr(credit_date, 1, 7) = ?',
    [uid, mk]
  );
  const monthRepaid = await db.get(
    'SELECT IFNULL(SUM(amount_cents), 0) AS s FROM credi_repayments WHERE user_id = ? AND substr(repay_date, 1, 7) = ?',
    [uid, mk]
  );
  const todayCredit = await db.get(
    'SELECT IFNULL(SUM(amount_cents), 0) AS s FROM credi_credits WHERE user_id = ? AND credit_date = ?',
    [uid, td]
  );
  const todayRepaid = await db.get(
    'SELECT IFNULL(SUM(amount_cents), 0) AS s FROM credi_repayments WHERE user_id = ? AND repay_date = ?',
    [uid, td]
  );

  const recentCredits = await db.all(
    `SELECT cr.id, cr.customer_id, cr.amount_cents, cr.item, cr.credit_date AS date, cr.created_at, c.name AS customer_name
     FROM credi_credits cr JOIN credi_customers c ON c.id = cr.customer_id AND c.user_id = cr.user_id
     WHERE cr.user_id = ? ORDER BY cr.created_at DESC, cr.id DESC LIMIT 10`,
    [uid]
  );
  const recentRepays = await db.all(
    `SELECT rp.id, rp.customer_id, rp.amount_cents, rp.method, rp.repay_date AS date, rp.created_at, c.name AS customer_name
     FROM credi_repayments rp JOIN credi_customers c ON c.id = rp.customer_id AND c.user_id = rp.user_id
     WHERE rp.user_id = ? ORDER BY rp.created_at DESC, rp.id DESC LIMIT 10`,
    [uid]
  );
  const recent = [
    ...recentCredits.map((x) => ({ type: 'credit', ...x, amount_cents: Number(x.amount_cents) })),
    ...recentRepays.map((x) => ({ type: 'repayment', ...x, amount_cents: Number(x.amount_cents) })),
  ]
    .sort((a, b) => (a.created_at === b.created_at ? b.id - a.id : a.created_at < b.created_at ? 1 : -1))
    .slice(0, 8);

  return {
    totals: {
      totalCredit,
      totalRepaid,
      totalOutstanding,
      customerCount: customers.length,
      debtorCount: debtors.length,
      monthCredit: Number(monthCredit.s),
      monthRepaid: Number(monthRepaid.s),
      todayCredit: Number(todayCredit.s),
      todayRepaid: Number(todayRepaid.s),
    },
    topDebtors: debtors.slice(0, 5),
    recent,
  };
}

/* ---------- 报表 ---------- */
export async function reportMonthly(userId, months = 6) {
  const uid = requireUserId(userId);
  const n = Math.min(Math.max(Number(months) || 6, 1), 24);
  const now = new Date();
  const keys = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    keys.push(monthKey(d));
  }
  const start = keys[0] + '-01';
  const creditRows = await db.all(
    'SELECT substr(credit_date, 1, 7) AS m, SUM(amount_cents) AS s FROM credi_credits WHERE user_id = ? AND credit_date >= ? GROUP BY substr(credit_date, 1, 7)',
    [uid, start]
  );
  const repayRows = await db.all(
    'SELECT substr(repay_date, 1, 7) AS m, SUM(amount_cents) AS s FROM credi_repayments WHERE user_id = ? AND repay_date >= ? GROUP BY substr(repay_date, 1, 7)',
    [uid, start]
  );
  const cMap = new Map(creditRows.map((r) => [r.m, Number(r.s)]));
  const rMap = new Map(repayRows.map((r) => [r.m, Number(r.s)]));
  return keys.map((k) => ({
    month: k,
    credit: cMap.get(k) || 0,
    repaid: rMap.get(k) || 0,
    net: (cMap.get(k) || 0) - (rMap.get(k) || 0),
  }));
}

export async function reportAging(userId) {
  const uid = requireUserId(userId);
  const customers = await db.all('SELECT id FROM credi_customers WHERE user_id = ?', [uid]);
  const buckets = [
    { key: '0-30', label: '0–30 天', amount: 0, count: 0 },
    { key: '31-60', label: '31–60 天', amount: 0, count: 0 },
    { key: '61-90', label: '61–90 天', amount: 0, count: 0 },
    { key: '90+', label: '90 天以上', amount: 0, count: 0 },
  ];
  const today = new Date(todayStr() + 'T00:00:00');
  for (const cu of customers) {
    const l = await loadLedger(cu.id, uid);
    for (const c of l.credits) {
      if (c.outstanding_cents <= 0) continue;
      const d0 = new Date(c.credit_date + 'T00:00:00');
      const days = Math.max(0, Math.floor((today - d0) / 86400000));
      const b = days <= 30 ? buckets[0] : days <= 60 ? buckets[1] : days <= 90 ? buckets[2] : buckets[3];
      b.amount += c.outstanding_cents;
      b.count += 1;
    }
  }
  const total = buckets.reduce((s, b) => s + b.amount, 0);
  return buckets.map((b) => ({ ...b, ratio: total > 0 ? b.amount / total : 0 }));
}

export async function reportRanking(userId, limit = 8, sort = 'time') {
  const uid = requireUserId(userId);
  // 默认按欠款时间从久到近，可传 amount 按欠款金额
  const key = (sort === 'amount' || sort === 'balance') ? 'amount' : 'time';
  const list = await listCustomers({ userId: uid, sort: key });
  const arr = list.filter((c) => c.balance > 0).slice(0, Number(limit) || 8);
  return arr;
}

export async function reportRepayMethods(userId) {
  const uid = requireUserId(userId);
  const rows = await db.all(
    "SELECT IFNULL(NULLIF(method, ''), '其他') AS method, SUM(amount_cents) AS s, COUNT(*) AS cnt FROM credi_repayments WHERE user_id = ? GROUP BY IFNULL(NULLIF(method, ''), '其他') ORDER BY s DESC",
    [uid]
  );
  return rows.map((r) => ({ method: r.method, amount: Number(r.s), count: Number(r.cnt) }));
}