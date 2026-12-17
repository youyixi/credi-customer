<template>
  <div class="page">
    <div class="page-head">
      <div>
        <div class="page-title"><span>客户</span></div>
        <div class="page-sub">共 {{ list.length }} 位客户 · {{ debtCount }} 位有待收欠款</div>
      </div>
      <button class="btn btn-primary" type="button" @click="openCreate">
        <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg>
        <span>新增客户</span>
      </button>
    </div>

    <div class="summary-strip">
      <div class="ss-item"><div class="ss-label">待收总额</div><div class="ss-val red">{{ yuan(totalBalance) }}</div></div>
      <div class="ss-item"><div class="ss-label">客户总数</div><div class="ss-val">{{ list.length }}</div></div>
      <div class="ss-item"><div class="ss-label">已结清</div><div class="ss-val green">{{ list.length - debtCount }}</div></div>
    </div>

    <div class="search-row">
      <div class="search-box">
        <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
        <input v-model="q" type="search" placeholder="搜索客户姓名 / 手机号" aria-label="搜索客户" />
      </div>
    </div>
    <div class="chips" style="margin-bottom:14px">
      <button class="chip" :class="{ active: sort === 'time' }" type="button" @click="sort = 'time'"><span>欠款最久</span></button>
      <button class="chip" :class="{ active: sort === 'balance' }" type="button" @click="sort = 'balance'"><span>欠款最多</span></button>
      <button class="chip" :class="{ active: sort === 'recent' }" type="button" @click="sort = 'recent'"><span>最近赊账</span></button>
      <button class="chip" :class="{ active: sort === 'name' }" type="button" @click="sort = 'name'"><span>按姓名</span></button>
    </div>

    <div v-if="loading" class="card" style="text-align:center;color:var(--muted);padding:36px">正在加载…</div>
    <template v-else>
      <div v-if="list.length" class="cust-grid">
        <div v-for="c in list" :key="c.id" class="cust-item" @click="go(c.id)">
          <div class="avatar" :style="{ background: avatarBg(c.name) }"><span>{{ c.name.slice(0, 1) }}</span></div>
          <div class="cust-main">
            <div class="cust-name-row">
              <span class="cust-name">{{ c.name }}</span>
              <span v-if="c.balance > 0" class="badge-dot">欠款</span>
              <span v-else class="badge-dot ok">已结清</span>
            </div>
            <div class="cust-sub">{{ c.phone || '未填手机号' }}<template v-if="c.balance > 0 && c.debt_since"> · 已欠 {{ c.debt_days }} 天</template><template v-else-if="c.last_credit_date"> · 最近赊账 {{ shortDate(c.last_credit_date) }}</template></div>
          </div>
          <div class="cust-right">
            <div class="cust-balance" :class="c.balance > 0 ? 'debt' : 'zero'">{{ yuan(c.balance) }}</div>
            <div class="cust-balance-label">累计赊账 {{ yuan(c.total_credit) }}</div>
          </div>
        </div>
      </div>
      <div v-else class="card">
        <div class="empty">
          <div class="e-ico">🔍</div>
          <div class="e-title">{{ q ? '没有找到匹配的客户' : '还没有客户' }}</div>
          <div class="e-sub">{{ q ? '换个关键词试试' : '点击右上角「新增客户」开始记账' }}</div>
        </div>
      </div>
    </template>

    <!-- 新增客户弹层 -->
    <Sheet v-model:show="showCreate" title="新增客户">
      <form @submit.prevent="submitCreate">
        <div v-if="err" class="form-err"><span>{{ err }}</span></div>
        <div class="field">
          <label for="c-name">客户姓名 *</label>
          <input id="c-name" v-model="form.name" type="text" maxlength="30" placeholder="例如：陈建国" autocomplete="off" />
        </div>
        <div class="field">
          <label for="c-phone">手机号</label>
          <input id="c-phone" v-model="form.phone" type="tel" maxlength="20" placeholder="选填，方便联系" autocomplete="off" />
        </div>
        <div class="field">
          <label for="c-remark">备注</label>
          <textarea id="c-remark" v-model="form.remark" maxlength="120" placeholder="选填，例如：老客户、月底结账"></textarea>
        </div>
        <button class="btn btn-primary btn-block" type="submit" :disabled="saving">
          <span>{{ saving ? '保存中…' : '保存客户' }}</span>
        </button>
      </form>
    </Sheet>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { api, yuan, shortDate, avatarBg } from '../api.js';
import { showToast } from '../toast.js';
import Sheet from '../components/Sheet.vue';

const router = useRouter();
const route = useRoute();

const list = ref([]);
const loading = ref(true);
const q = ref('');
const sort = ref('balance');
let timer = null;

const totalBalance = computed(() => list.value.reduce((s, c) => s + c.balance, 0));
const debtCount = computed(() => list.value.filter((c) => c.balance > 0).length);

async function load() {
  loading.value = true;
  try {
    list.value = await api.customers.list(q.value.trim(), sort.value);
  } catch (e) {
    showToast(e.message || '加载失败', 'err');
  } finally {
    loading.value = false;
  }
}

watch(q, () => {
  clearTimeout(timer);
  timer = setTimeout(load, 250);
});
watch(sort, load);

/* 新增客户 */
const showCreate = ref(false);
const saving = ref(false);
const err = ref('');
const form = ref({ name: '', phone: '', remark: '' });

function openCreate() {
  form.value = { name: '', phone: '', remark: '' };
  err.value = '';
  showCreate.value = true;
}

async function submitCreate() {
  err.value = '';
  if (!form.value.name.trim()) { err.value = '请填写客户姓名'; return; }
  saving.value = true;
  try {
    const c = await api.customers.create(form.value);
    showCreate.value = false;
    showToast('客户已添加');
    router.push(`/customers/${c.id}`);
  } catch (e) {
    err.value = e.message || '保存失败';
  } finally {
    saving.value = false;
  }
}

function go(id) { router.push(`/customers/${id}`); }

onMounted(() => {
  load();
  if (route.query.new === '1') openCreate();
});
</script>