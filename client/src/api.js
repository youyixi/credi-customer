const TOKEN_KEY = 'cc_token';
const USER_KEY = 'cc_user';

export function getToken() {
  try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; }
}
export function setToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch (e) { /* ignore */ }
}
export function clearToken() { setToken(''); }

export function getUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}
export function setUser(user) {
  try {
    if (user) localStorage.setItem(USER_KEY, JSON.stringify({ id: user.id, username: user.username, role: user.role }));
    else localStorage.removeItem(USER_KEY);
  } catch (e) { /* ignore */ }
}
export function clearAuth() {
  clearToken();
  try { localStorage.removeItem(USER_KEY); } catch (e) { /* ignore */ }
}

async function request(path, options = {}) {
  const token = getToken();
  const headers = { 'Content-Type': 'application/json' };
  if (token) {
    headers.Authorization = 'Bearer ' + token;
    // 网关可能改写 Authorization，额外携带自定义头保证鉴权透传
    headers['X-CC-Token'] = token;
  }
  let res;
  try {
    res = await fetch('/api' + path, { ...options, headers: { ...headers, ...(options.headers || {}) } });
  } catch (e) {
    const err = new Error('网络异常，请检查网络后重试');
    err.network = true;
    throw err;
  }
  let json = null;
  try { json = await res.json(); } catch (e) { /* ignore */ }
  if (!res.ok || !json || json.ok === false) {
    const err = new Error((json && json.error) || '请求失败，请稍后重试');
    err.status = res.status;
    err.code = json && json.code;
    err.retryAfter = (json && json.retryAfterSec) || 0;
    // 登录态失效：清除本地登录信息并回到登录页（登录/注册接口本身的 401 不跳转，交给页面展示）
    if (res.status === 401 && !path.startsWith('/auth/login') && !path.startsWith('/auth/register')) {
      clearAuth();
      if (!window.location.hash.startsWith('#/login')) {
        window.location.hash = '#/login';
      }
    }
    throw err;
  }
  return json.data;
}

export const api = {
  auth: {
    config: () => request('/auth/config'),
    login: (username, password) => request('/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }),
    register: (username, password) => request('/auth/register', { method: 'POST', body: JSON.stringify({ username, password }) }),
    me: () => request('/auth/me'),
    logout: () => request('/auth/logout', { method: 'POST' }),
  },
  admin: {
    users: () => request('/admin/users'),
    createUser: (data) => request('/admin/users', { method: 'POST', body: JSON.stringify(data) }),
    updateUser: (id, data) => request(`/admin/users/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    deleteUser: (id) => request(`/admin/users/${id}`, { method: 'DELETE' }),
    settings: () => request('/admin/settings'),
    updateSettings: (data) => request('/admin/settings', { method: 'PUT', body: JSON.stringify(data) }),
  },
  meta: () => request('/meta'),
  overview: (sort = 'time') => request(`/overview?sort=${encodeURIComponent(sort)}`),
  customers: {
    list: (q = '', sort = 'balance') => request(`/customers?q=${encodeURIComponent(q)}&sort=${encodeURIComponent(sort)}`),
    create: (data) => request('/customers', { method: 'POST', body: JSON.stringify(data) }),
    detail: (id) => request(`/customers/${id}`),
    update: (id, data) => request(`/customers/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    remove: (id) => request(`/customers/${id}`, { method: 'DELETE' }),
    addCredit: (id, data) => request(`/customers/${id}/credits`, { method: 'POST', body: JSON.stringify(data) }),
    addRepayment: (id, data) => request(`/customers/${id}/repayments`, { method: 'POST', body: JSON.stringify(data) }),
  },
  credits: { remove: (id) => request(`/credits/${id}`, { method: 'DELETE' }) },
  repayments: { remove: (id) => request(`/repayments/${id}`, { method: 'DELETE' }) },
  reports: {
    exportCsv: async () => {
      const token = getToken();
      const headers = token ? { Authorization: 'Bearer ' + token, 'X-CC-Token': token } : {};
      const res = await fetch('/api/reports/export.csv', { headers });
      if (!res.ok) throw new Error('导出失败，请稍后重试');
      return res.blob();
    },
    monthly: (months = 6) => request(`/reports/monthly?months=${months}`),
    aging: () => request('/reports/aging'),
    ranking: (limit = 8, sort = 'time') => request(`/reports/ranking?limit=${limit}&sort=${encodeURIComponent(sort)}`),
    repayMethods: () => request('/reports/repay-methods'),
  },
};

export function yuan(cents) {
  const n = Number(cents || 0) / 100;
  return '¥' + n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function yuanPlain(cents) {
  const n = Number(cents || 0) / 100;
  return n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function compactYuan(cents) {
  const n = Number(cents || 0) / 100;
  if (Math.abs(n) >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, '') + '万';
  if (Math.abs(n) >= 1000) return Math.round(n).toLocaleString('zh-CN');
  return String(Math.round(n));
}

export function todayStr() {
  const d = new Date();
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function shortDate(s) {
  if (!s) return '';
  const str = String(s);
  return str.length >= 10 ? str.slice(5, 10) : str;
}

export const METHODS = ['现金', '微信', '支付宝', '银行卡', '其他'];

const AVATAR_PALETTE = [
  'linear-gradient(135deg,#4a5df9,#7c5cff)',
  'linear-gradient(135deg,#12b76a,#0ea371)',
  'linear-gradient(135deg,#f79009,#f0650b)',
  'linear-gradient(135deg,#ef5da8,#c33dff)',
  'linear-gradient(135deg,#14a6d8,#2f6df6)',
  'linear-gradient(135deg,#8b5cf6,#5b4fe9)',
];
export function avatarBg(name) {
  let h = 0;
  const s = String(name || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 997;
  return AVATAR_PALETTE[h % AVATAR_PALETTE.length];
}