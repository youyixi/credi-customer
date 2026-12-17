<template>
  <!-- 登录页：独立全屏布局，不显示侧栏 / 底部导航 -->
  <template v-if="isLogin">
    <router-view />
  </template>

  <div v-else class="shell">
    <!-- 桌面端侧栏 -->
    <aside class="sidebar">
      <div class="side-brand">
        <div class="side-logo">C</div>
        <div>
          <div class="side-name">CrediCustomer</div>
          <div class="side-sub">赊账客户管理系统</div>
        </div>
      </div>
      <nav class="side-nav">
        <router-link to="/" class="side-link" :class="{ active: isActive('/') }">
          <svg viewBox="0 0 24 24"><path d="M3 10.5L12 3l9 7.5" /><path d="M5 9.5V20a1 1 0 001 1h4v-6h4v6h4a1 1 0 001-1V9.5" /></svg>
          <span>概览</span>
        </router-link>
        <router-link to="/customers" class="side-link" :class="{ active: isActive('/customers') }">
          <svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5" /><path d="M16 4.8a3.2 3.2 0 010 6.4M17.5 14.8c2 .8 3.6 2.6 4 5.2" /></svg>
          <span>客户</span>
        </router-link>
        <router-link to="/reports" class="side-link" :class="{ active: isActive('/reports') }">
          <svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-8M22 20H2" /></svg>
          <span>统计报表</span>
        </router-link>
        <router-link v-if="isAdmin" to="/admin/users" class="side-link" :class="{ active: isActive('/admin/users') }">
          <svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5" /><path d="M17 8v6M14 11h6" /></svg>
          <span>账号管理</span>
        </router-link>
      </nav>
      <div class="side-foot">
        <div class="side-user">
          <span class="side-user-avatar">{{ (user.username || '?').slice(0, 1).toUpperCase() }}</span>
          <div class="side-user-info">
            <div class="side-user-name">{{ user.username }}</div>
            <div class="side-user-role">{{ isAdmin ? '管理员' : '普通账号' }}</div>
          </div>
        </div>
        <div style="margin-top:8px">v{{ meta.version }}</div>
        <button class="side-logout" type="button" @click="logout">
          <svg viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" /><path d="M16 17l5-5-5-5M21 12H9" /></svg>
          <span>退出登录</span>
        </button>
      </div>
    </aside>

    <div class="main">
      <!-- 移动端顶栏 -->
      <div class="page m-top-wrap" style="padding-bottom:0">
        <div class="m-top">
          <div class="m-brand">
            <div class="m-logo">C</div>
            <div>
              <div class="m-brand-name">CrediCustomer</div>
              <div class="m-brand-sub">赊账客户管理系统</div>
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:8px">
            <span class="m-user-chip">{{ user.username }}<template v-if="isAdmin"> · 管理员</template></span>
            <button class="logout-chip" type="button" @click="logout"><span>退出</span></button>
          </div>
        </div>
      </div>

      <router-view v-slot="{ Component }">
        <transition name="page" mode="out-in">
          <component :is="Component" />
        </transition>
      </router-view>
    </div>

    <!-- 移动端底部导航 -->
    <nav class="tabbar">
      <router-link to="/" class="tab" :class="{ active: isActive('/') }">
        <svg viewBox="0 0 24 24"><path d="M3 10.5L12 3l9 7.5" /><path d="M5 9.5V20a1 1 0 001 1h4v-6h4v6h4a1 1 0 001-1V9.5" /></svg>
        <span>概览</span>
      </router-link>
      <router-link to="/customers" class="tab" :class="{ active: isActive('/customers') }">
        <svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5" /><path d="M16 4.8a3.2 3.2 0 010 6.4M17.5 14.8c2 .8 3.6 2.6 4 5.2" /></svg>
        <span>客户</span>
      </router-link>
      <router-link to="/reports" class="tab" :class="{ active: isActive('/reports') }">
        <svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-8M22 20H2" /></svg>
        <span>报表</span>
      </router-link>
      <router-link v-if="isAdmin" to="/admin/users" class="tab" :class="{ active: isActive('/admin/users') }">
        <svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5" /><path d="M17 8v6M14 11h6" /></svg>
        <span>账号</span>
      </router-link>
    </nav>

    <div class="toast-wrap" :class="{ show: toast.show }">
      <div class="toast-msg" :class="{ err: toast.type === 'err' }"><span>{{ toast.msg }}</span></div>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api, clearAuth, getToken, getUser, setUser } from './api.js';
import { toast } from './toast.js';

const route = useRoute();
const router = useRouter();

const isLogin = computed(() => route.name === 'login');
const user = reactive({ id: 0, username: '', role: '' });
const meta = reactive({ version: '2.0.0' });
const isAdmin = computed(() => user.role === 'admin');
let metaLoaded = false;

function isActive(path) {
  if (path === '/') return route.path === '/' || route.name === 'dashboard';
  return route.path.startsWith(path);
}

function syncUser(u) {
  if (!u) return;
  user.id = u.id || 0;
  user.username = u.username || '';
  user.role = u.role || 'user';
}

async function loadMeta() {
  if (metaLoaded || !getToken()) return;
  try {
    const m = await api.meta();
    if (m && m.version) meta.version = m.version;
    metaLoaded = true;
  } catch (e) { /* 401 由 api.js 统一处理 */ }
}

async function verifyAuth() {
  if (!getToken()) return;
  const cached = getUser();
  if (cached) syncUser(cached);
  try {
    const me = await api.auth.me();
    syncUser(me);
    setUser(me);
    // 普通账号误入管理员页面时退回首页
    if (route.meta.admin && me.role !== 'admin') router.replace('/');
  } catch (e) { /* 登录态失效时 api.js 会自动清理并跳回登录页 */ }
}

async function logout() {
  try { await api.auth.logout(); } catch (e) { /* ignore */ }
  clearAuth();
  metaLoaded = false;
  router.replace('/login');
}

watch(() => route.name, (n) => {
  if (n && n !== 'login') {
    verifyAuth();
    loadMeta();
  }
}, { immediate: true });
</script>