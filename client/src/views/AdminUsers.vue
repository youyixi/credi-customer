<template>
  <div class="page">
    <div class="page-head">
      <div>
        <div class="page-title"><span>账号管理</span></div>
        <div class="page-sub">共 {{ users.length }} 个账号 · 每个账号的账本数据相互独立</div>
      </div>
      <button class="btn btn-primary" type="button" @click="openCreate">
        <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg>
        <span>新增账号</span>
      </button>
    </div>

    <!-- 系统配置：注册开关 -->
    <div class="card admin-setting-card">
      <div class="as-left">
        <div class="as-title">开放新用户注册</div>
        <div class="as-desc">
          {{ allowRegister ? '已开启：登录页会显示「立即注册」，新注册的账号为普通账号' : '已关闭：登录页不显示注册入口，仅管理员可创建账号' }}
        </div>
      </div>
      <button
        type="button"
        class="switch"
        :class="{ on: allowRegister, busy: settingSaving }"
        role="switch"
        :aria-checked="allowRegister"
        aria-label="是否开放注册"
        :disabled="settingSaving"
        @click="toggleRegister"
      ><span class="switch-knob"></span></button>
    </div>

    <div class="section-head">
      <div class="section-title"><span>全部账号</span></div>
    </div>

    <div v-if="loading" class="card" style="text-align:center;color:var(--muted);padding:36px">正在加载…</div>
    <template v-else>
      <div v-for="u in users" :key="u.id" class="card user-card">
        <div class="user-main">
          <div class="avatar" :style="{ background: avatarBg(u.username) }"><span>{{ u.username.slice(0, 1).toUpperCase() }}</span></div>
          <div class="user-info">
            <div class="user-name-row">
              <span class="user-name">{{ u.username }}</span>
              <span class="role-badge" :class="u.role">{{ u.role === 'admin' ? '管理员' : '普通账号' }}</span>
              <span v-if="me.id === u.id" class="me-badge">当前登录</span>
              <span v-if="u.builtin" class="me-badge builtin">内置</span>
            </div>
            <div class="user-sub">创建于 {{ u.created_at }} · 客户 {{ u.customer_count }} 位 · 待收 {{ yuan(u.balance) }}</div>
          </div>
        </div>
        <div class="user-actions">
          <button class="btn btn-ghost btn-sm" type="button" @click="openReset(u)"><span>重置密码</span></button>
          <button v-if="!u.builtin && me.id !== u.id" class="btn btn-ghost btn-sm" type="button" @click="toggleRole(u)">
            <span>{{ u.role === 'admin' ? '设为普通账号' : '设为管理员' }}</span>
          </button>
          <button v-if="!u.builtin && me.id !== u.id" class="btn btn-danger btn-sm" type="button" @click="askDelete(u)"><span>删除</span></button>
        </div>
      </div>
      <div class="foot-note">管理员只能管理账号；各账号的客户与账目数据相互隔离。删除账号会同时清除其名下全部账目。</div>
    </template>

    <!-- 新增账号 -->
    <Sheet v-model:show="showCreate" title="新增账号">
      <form @submit.prevent="submitCreate">
        <div v-if="createErr" class="form-err"><span>{{ createErr }}</span></div>
        <div class="field">
          <label for="nu-name">账号 *</label>
          <input id="nu-name" v-model="createForm.username" type="text" maxlength="20" placeholder="2–20 位字母、数字、下划线或中文" autocomplete="off" autocapitalize="none" />
        </div>
        <div class="field">
          <label for="nu-pwd">初始密码 *</label>
          <input id="nu-pwd" v-model="createForm.password" type="text" maxlength="64" placeholder="4–64 位，请告知使用者" autocomplete="off" />
        </div>
        <div class="field">
          <label>账号角色</label>
          <div class="chips">
            <button type="button" class="chip" :class="{ active: createForm.role === 'user' }" @click="createForm.role = 'user'"><span>普通账号</span></button>
            <button type="button" class="chip" :class="{ active: createForm.role === 'admin' }" @click="createForm.role = 'admin'"><span>管理员</span></button>
          </div>
          <div class="hint">{{ createForm.role === 'admin' ? '管理员可管理全部账号与注册开关，账本数据同样独立' : '普通账号仅能查看和操作自己的客户与账目' }}</div>
        </div>
        <button class="btn btn-primary btn-block" type="submit" :disabled="saving">
          <span>{{ saving ? '保存中…' : '创建账号' }}</span>
        </button>
      </form>
    </Sheet>

    <!-- 重置密码 -->
    <Sheet v-model:show="showReset" :title="'重置密码 · ' + (resetTarget ? resetTarget.username : '')">
      <form @submit.prevent="submitReset">
        <div v-if="resetErr" class="form-err"><span>{{ resetErr }}</span></div>
        <div class="field">
          <label for="rs-pwd">新密码 *</label>
          <input id="rs-pwd" v-model="resetPwd" type="text" maxlength="64" placeholder="4–64 位" autocomplete="off" />
          <div class="hint">重置后该账号原有的登录态会立即失效，需要用新密码重新登录。</div>
        </div>
        <button class="btn btn-primary btn-block" type="submit" :disabled="saving">
          <span>{{ saving ? '保存中…' : '确认重置' }}</span>
        </button>
      </form>
    </Sheet>

    <!-- 删除确认 -->
    <ConfirmDialog
      v-model:show="confirm.show"
      :title="confirm.title"
      :message="confirm.message"
      confirm-text="删除账号"
      :loading="confirm.loading"
      @confirm="doDelete"
    />
  </div>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { api, yuan, avatarBg, getUser, clearAuth } from '../api.js';
import { showToast } from '../toast.js';
import Sheet from '../components/Sheet.vue';
import ConfirmDialog from '../components/ConfirmDialog.vue';

const router = useRouter();
const me = ref(getUser() || { id: 0, username: '', role: 'admin' });

const users = ref([]);
const allowRegister = ref(false);
const loading = ref(true);
const saving = ref(false);
const settingSaving = ref(false);

async function load() {
  try {
    const [list, cfg] = await Promise.all([api.admin.users(), api.admin.settings()]);
    users.value = list;
    allowRegister.value = !!(cfg && cfg.allowRegister);
  } catch (e) {
    showToast(e.message || '加载失败', 'err');
  } finally {
    loading.value = false;
  }
}

async function toggleRegister() {
  if (settingSaving.value) return;
  settingSaving.value = true;
  try {
    const cfg = await api.admin.updateSettings({ allowRegister: !allowRegister.value });
    allowRegister.value = cfg.allowRegister;
    showToast(allowRegister.value ? '已开启注册，登录页将显示注册入口' : '已关闭注册');
  } catch (e) {
    showToast(e.message || '设置失败', 'err');
  } finally {
    settingSaving.value = false;
  }
}

/* ---- 新增 ---- */
const showCreate = ref(false);
const createErr = ref('');
const createForm = reactive({ username: '', password: '', role: 'user' });

function openCreate() {
  createErr.value = '';
  createForm.username = '';
  createForm.password = '';
  createForm.role = 'user';
  showCreate.value = true;
}

async function submitCreate() {
  createErr.value = '';
  const username = createForm.username.trim();
  if (!username) { createErr.value = '请填写账号'; return; }
  if (createForm.password.length < 4) { createErr.value = '密码长度需为 4–64 位'; return; }
  saving.value = true;
  try {
    await api.admin.createUser({ username, password: createForm.password, role: createForm.role });
    showCreate.value = false;
    showToast('账号已创建');
    await load();
  } catch (e) {
    createErr.value = e.message || '创建失败';
  } finally {
    saving.value = false;
  }
}

/* ---- 重置密码 ---- */
const showReset = ref(false);
const resetErr = ref('');
const resetTarget = ref(null);
const resetPwd = ref('');

function openReset(u) {
  resetErr.value = '';
  resetTarget.value = u;
  resetPwd.value = '';
  showReset.value = true;
}

async function submitReset() {
  resetErr.value = '';
  if (resetPwd.value.length < 4) { resetErr.value = '密码长度需为 4–64 位'; return; }
  saving.value = true;
  try {
    await api.admin.updateUser(resetTarget.value.id, { password: resetPwd.value });
    showReset.value = false;
    if (me.value.id === resetTarget.value.id) {
      showToast('密码已重置，请用新密码重新登录');
      clearAuth();
      router.replace('/login');
      return;
    }
    showToast('密码已重置');
    await load();
  } catch (e) {
    resetErr.value = e.message || '重置失败';
  } finally {
    saving.value = false;
  }
}

/* ---- 角色切换 ---- */
async function toggleRole(u) {
  const next = u.role === 'admin' ? 'user' : 'admin';
  try {
    await api.admin.updateUser(u.id, { role: next });
    showToast(next === 'admin' ? `已将 ${u.username} 设为管理员` : `已将 ${u.username} 设为普通账号`);
    await load();
  } catch (e) {
    showToast(e.message || '操作失败', 'err');
  }
}

/* ---- 删除 ---- */
const confirm = reactive({ show: false, title: '', message: '', target: null, loading: false });

function askDelete(u) {
  confirm.title = `删除账号「${u.username}」？`;
  confirm.message = u.customer_count > 0
    ? `该账号名下有 ${u.customer_count} 位客户及全部赊账、还款记录，删除后将一并清除且无法恢复。`
    : '删除后该账号将无法登录，且无法恢复。';
  confirm.target = u;
  confirm.loading = false;
  confirm.show = true;
}

async function doDelete() {
  if (!confirm.target) return;
  confirm.loading = true;
  try {
    await api.admin.deleteUser(confirm.target.id);
    confirm.show = false;
    showToast('账号已删除');
    await load();
  } catch (e) {
    confirm.show = false;
    showToast(e.message || '删除失败', 'err');
  } finally {
    confirm.loading = false;
  }
}

onMounted(load);
</script>