<template>
  <div class="page">
    <div style="display:flex;align-items:center;justify-content:space-between;margin:0 2px 12px">
      <button class="btn btn-ghost btn-sm" type="button" @click="goBack">
        <svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg>
        <span>返回客户</span>
      </button>
      <div style="display:flex;gap:8px" v-if="d">
        <button class="btn btn-ghost btn-sm" type="button" @click="openEdit"><span>编辑</span></button>
        <button class="btn btn-danger btn-sm" type="button" @click="askRemoveCustomer"><span>删除客户</span></button>
      </div>
    </div>

    <div v-if="loading" class="card" style="text-align:center;color:var(--muted);padding:40px">正在加载…</div>
    <div v-else-if="loadErr" class="card">
      <div class="empty">
        <div class="e-ico">😵</div>
        <div class="e-title">{{ loadErr }}</div>
        <div class="e-sub">请返回客户列表重试</div>
      </div>
    </div>

    <template v-else-if="d">
      <!-- 客户卡片 -->
      <div class="detail-hero">
        <div class="detail-top">
          <div class="avatar" :style="{ background: avatarBg(d.customer.name) }"><span>{{ d.customer.name.slice(0, 1) }}</span></div>
          <div style="flex:1;min-width:0">
            <div class="detail-name">{{ d.customer.name }}</div>
            <div class="detail-phone">{{ d.customer.phone || '未填手机号' }}</div>
          </div>
        </div>
        <div v-if="d.customer.remark" class="detail-remark"><span>备注：{{ d.customer.remark }}</span></div>

        <div class="detail-balance">
          <div>
            <div class="db-label">当前欠款</div>
            <div class="db-num" :class="{ zero: d.summary.balance === 0 }">{{ yuan(d.summary.balance) }}</div>
          </div>
          <span class="db-status" :class="d.summary.balance > 0 ? 'debt' : 'ok'">{{ d.summary.balance > 0 ? '有待收欠款' : '已全部结清' }}</span>
        </div>

        <div class="detail-stats">
          <div class="ds-item"><div class="ds-label">累计赊账</div><div class="ds-val">{{ yuan(d.summary.totalCredit) }}</div></div>
          <div class="ds-item"><div class="ds-label">已还金额</div><div class="ds-val" style="color:var(--green)">{{ yuan(d.summary.totalRepaid) }}</div></div>
          <div class="ds-item"><div class="ds-label">往来笔数</div><div class="ds-val">{{ d.summary.creditCount + d.summary.repaymentCount }}</div></div>
        </div>

        <div class="detail-actions">
          <button class="btn btn-primary" type="button" @click="openCredit">
            <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg>
            <span>记一笔赊账</span>
          </button>
          <button class="btn btn-success" type="button" :disabled="d.summary.balance <= 0" @click="openRepay">
            <svg viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5" /></svg>
            <span>登记还款</span>
          </button>
        </div>
      </div>

      <!-- 切换 -->
      <div class="detail-tabs">
        <button type="button" :class="{ active: tab === 'timeline' }" @click="tab = 'timeline'"><span>往来明细</span></button>
        <button type="button" :class="{ active: tab === 'credits' }" @click="tab = 'credits'"><span>赊账逐笔（{{ d.credits.length }}）</span></button>
      </div>

      <!-- 往来明细 -->
      <div v-if="tab === 'timeline'" class="card">
        <template v-if="d.timeline.length">
          <div v-for="t in d.timeline" :key="t.type + t.id" class="txn">
            <div class="txn-ico" :class="t.type"><span>{{ t.type === 'credit' ? '赊' : '还' }}</span></div>
            <div class="txn-main">
              <div class="txn-title"><span>{{ t.title }}</span></div>
              <div class="txn-meta">{{ t.date }}<template v-if="t.note"> · {{ t.note }}</template><template v-if="t.type === 'credit' && t.outstanding_cents === 0"> · 已结清</template></div>
            </div>
            <div class="txn-amt" :class="t.type">{{ t.type === 'credit' ? '+' : '-' }}{{ yuan(t.amount_cents) }}</div>
            <button class="txn-del" type="button" title="删除记录" @click="askRemoveTxn(t)">
              <svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" /></svg>
            </button>
          </div>
        </template>
        <div v-else class="empty">
          <div class="e-ico">📄</div>
          <div class="e-title">还没有往来记录</div>
          <div class="e-sub">点击「记一笔赊账」开始记录</div>
        </div>
      </div>

      <!-- 赊账逐笔 -->
      <div v-else class="card">
        <template v-if="d.credits.length">
          <div v-for="c in sortedCredits" :key="c.id" class="credit-card">
            <div class="cc-top">
              <div style="min-width:0">
                <div class="cc-title">{{ c.item || '赊账' }}</div>
                <div class="cc-date">{{ c.credit_date }}<template v-if="c.note"> · {{ c.note }}</template></div>
              </div>
              <div class="cc-right">
                <div class="cc-amt">{{ yuan(c.amount_cents) }}</div>
                <div class="cc-out" :class="c.outstanding_cents === 0 ? 'done' : 'left'">
                  {{ c.outstanding_cents === 0 ? '已结清' : '剩 ' + yuan(c.outstanding_cents) }}
                </div>
              </div>
            </div>
            <div class="cc-progress">
              <i :class="{ full: c.outstanding_cents === 0 }" :style="{ width: paidPercent(c) + '%' }"></i>
            </div>
            <div class="cc-date" style="margin-top:5px">已还 {{ yuan(c.repaid_cents) }} / {{ yuan(c.amount_cents) }}</div>
          </div>
        </template>
        <div v-else class="empty">
          <div class="e-ico">🧾</div>
          <div class="e-title">还没有赊账记录</div>
          <div class="e-sub">点击「记一笔赊账」开始记录</div>
        </div>
      </div>
    </template>

    <!-- 记一笔赊账 -->
    <Sheet v-model:show="showCredit" title="记一笔赊账">
      <form @submit.prevent="submitCredit">
        <div v-if="creditErr" class="form-err"><span>{{ creditErr }}</span></div>
        <div class="amount-box">
          <span>¥</span>
          <input v-model="creditForm.amount" type="text" inputmode="decimal" placeholder="0.00" autocomplete="off" aria-label="赊账金额" />
        </div>
        <div class="quick-nums">
          <button v-for="n in [50, 100, 500, 1000]" :key="n" type="button" class="quick-num" @click="creditForm.amount = String(n)"><span>¥{{ n }}</span></button>
        </div>
        <div class="field">
          <label for="cr-item">赊账项目</label>
          <input id="cr-item" v-model="creditForm.item" type="text" maxlength="50" placeholder="例如：水泥 30 吨 / 烟酒一批" />
        </div>
        <div class="field-row">
          <div class="field">
            <label for="cr-date">赊账日期</label>
            <DatePicker id="cr-date" v-model="creditForm.date" />
          </div>
          <div class="field">
            <label for="cr-note">备注</label>
            <input id="cr-note" v-model="creditForm.note" type="text" maxlength="80" placeholder="选填" />
          </div>
        </div>
        <button class="btn btn-primary btn-block" type="submit" :disabled="saving">
          <span>{{ saving ? '保存中…' : '确认记账' }}</span>
        </button>
      </form>
    </Sheet>

    <!-- 登记还款 -->
    <Sheet v-model:show="showRepay" title="登记还款">
      <form @submit.prevent="submitRepay">
        <div v-if="repayErr" class="form-err"><span>{{ repayErr }}</span></div>
        <div style="background:var(--green-soft);border-radius:12px;padding:10px 14px;margin-bottom:14px;display:flex;justify-content:space-between;align-items:center">
          <span style="font-size:12.5px;color:#0b7a48">当前欠款</span>
          <b style="font-size:17px;color:#0b7a48">{{ yuan(d ? d.summary.balance : 0) }}</b>
        </div>
        <div class="amount-box">
          <span>¥</span>
          <input v-model="repayForm.amount" type="text" inputmode="decimal" placeholder="0.00" autocomplete="off" aria-label="还款金额" />
        </div>
        <div class="quick-nums">
          <button v-for="n in [100, 500, 1000]" :key="n" type="button" class="quick-num green" @click="repayForm.amount = String(n)"><span>¥{{ n }}</span></button>
          <button type="button" class="quick-num green" @click="fillFull"><span>全部结清</span></button>
        </div>
        <div class="field">
          <label>还款方式</label>
          <div class="chips">
            <button v-for="m in METHODS" :key="m" type="button" class="chip" :class="{ active: repayForm.method === m }" @click="repayForm.method = m"><span>{{ m }}</span></button>
          </div>
        </div>
        <div class="field" v-if="unpaidCredits.length">
          <label>冲抵哪笔赊账（选填）</label>
          <Select v-model="repayForm.credit_id" :options="creditOptions" title="选择要冲抵的赊账" placeholder="不指定（按最早赊账自动冲抵）" />
        </div>
        <div class="field-row">
          <div class="field">
            <label for="rp-date">还款日期</label>
            <DatePicker id="rp-date" v-model="repayForm.date" />
          </div>
          <div class="field">
            <label for="rp-note">备注</label>
            <input id="rp-note" v-model="repayForm.note" type="text" maxlength="80" placeholder="选填，例如：部分还款" />
          </div>
        </div>
        <button class="btn btn-success btn-block" type="submit" :disabled="saving">
          <span>{{ saving ? '保存中…' : '确认还款' }}</span>
        </button>
      </form>
    </Sheet>

    <!-- 编辑客户 -->
    <Sheet v-model:show="showEdit" title="编辑客户">
      <form @submit.prevent="submitEdit">
        <div v-if="editErr" class="form-err"><span>{{ editErr }}</span></div>
        <div class="field">
          <label for="ed-name">客户姓名 *</label>
          <input id="ed-name" v-model="editForm.name" type="text" maxlength="30" />
        </div>
        <div class="field">
          <label for="ed-phone">手机号</label>
          <input id="ed-phone" v-model="editForm.phone" type="tel" maxlength="20" />
        </div>
        <div class="field">
          <label for="ed-remark">备注</label>
          <textarea id="ed-remark" v-model="editForm.remark" maxlength="120"></textarea>
        </div>
        <button class="btn btn-primary btn-block" type="submit" :disabled="saving">
          <span>{{ saving ? '保存中…' : '保存修改' }}</span>
        </button>
      </form>
    </Sheet>

    <!-- 删除确认弹窗 -->
    <ConfirmDialog
      v-model:show="confirmState.show"
      :title="confirmState.title"
      :message="confirmState.message"
      :confirm-text="confirmState.confirmText"
      :loading="confirmLoading"
      @confirm="runConfirm"
    />
  </div>
</template>

<script setup>
import { ref, computed, reactive, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api, yuan, todayStr, avatarBg, METHODS } from '../api.js';
import { showToast } from '../toast.js';
import Sheet from '../components/Sheet.vue';
import DatePicker from '../components/DatePicker.vue';
import Select from '../components/Select.vue';
import ConfirmDialog from '../components/ConfirmDialog.vue';

const route = useRoute();
const router = useRouter();

let id = Number(route.params.id);
const d = ref(null);
const loading = ref(true);
const loadErr = ref('');
const tab = ref('timeline');
const saving = ref(false);

const sortedCredits = computed(() => {
  if (!d.value) return [];
  return [...d.value.credits].sort((a, b) => (a.credit_date === b.credit_date ? b.id - a.id : a.credit_date < b.credit_date ? 1 : -1));
});
const unpaidCredits = computed(() => {
  if (!d.value) return [];
  return [...d.value.credits].filter((c) => c.outstanding_cents > 0).sort((a, b) => (a.credit_date < b.credit_date ? -1 : 1));
});

const creditOptions = computed(() => [
  { value: '', label: '不指定（按最早赊账自动冲抵）' },
  ...unpaidCredits.value.map((c) => ({
    value: String(c.id),
    label: `${c.credit_date} · ${c.item || '赊账'} · 剩 ${yuan(c.outstanding_cents)}`,
  })),
]);

function paidPercent(c) {
  if (!c.amount_cents) return 0;
  return Math.min(100, Math.round((c.repaid_cents / c.amount_cents) * 100));
}

async function load() {
  loading.value = true;
  loadErr.value = '';
  try {
    d.value = await api.customers.detail(id);
  } catch (e) {
    loadErr.value = e.message || '加载失败';
  } finally {
    loading.value = false;
  }
}

function goBack() {
  if (window.history.length > 1) router.back();
  else router.replace('/customers');
}

/* ---- 记一笔赊账 ---- */
const showCredit = ref(false);
const creditErr = ref('');
const creditForm = ref({ amount: '', item: '', date: '', note: '' });

function openCredit() {
  creditErr.value = '';
  creditForm.value = { amount: '', item: '', date: todayStr(), note: '' };
  showCredit.value = true;
}
async function submitCredit() {
  creditErr.value = '';
  if (!creditForm.value.amount || Number(creditForm.value.amount) <= 0) { creditErr.value = '请输入正确的赊账金额'; return; }
  saving.value = true;
  try {
    await api.customers.addCredit(id, {
      amount: Number(creditForm.value.amount),
      item: creditForm.value.item,
      note: creditForm.value.note,
      date: creditForm.value.date || todayStr(),
    });
    showCredit.value = false;
    showToast('赊账已记录');
    await load();
  } catch (e) {
    creditErr.value = e.message || '保存失败';
  } finally {
    saving.value = false;
  }
}

/* ---- 登记还款 ---- */
const showRepay = ref(false);
const repayErr = ref('');
const repayForm = ref({ amount: '', method: '现金', date: '', note: '', credit_id: '' });

function openRepay() {
  if (d.value.summary.balance <= 0) { showToast('该客户已全部结清', 'err'); return; }
  repayErr.value = '';
  repayForm.value = { amount: '', method: '现金', date: todayStr(), note: '', credit_id: '' };
  showRepay.value = true;
}
function fillFull() {
  repayForm.value.amount = (d.value.summary.balance / 100).toFixed(2);
}
async function submitRepay() {
  repayErr.value = '';
  if (!repayForm.value.amount || Number(repayForm.value.amount) <= 0) { repayErr.value = '请输入正确的还款金额'; return; }
  saving.value = true;
  try {
    await api.customers.addRepayment(id, {
      amount: Number(repayForm.value.amount),
      method: repayForm.value.method,
      note: repayForm.value.note,
      date: repayForm.value.date || todayStr(),
      credit_id: repayForm.value.credit_id || null,
    });
    showRepay.value = false;
    showToast('还款已登记');
    await load();
  } catch (e) {
    repayErr.value = e.message || '保存失败';
  } finally {
    saving.value = false;
  }
}

/* ---- 编辑客户 ---- */
const showEdit = ref(false);
const editErr = ref('');
const editForm = ref({ name: '', phone: '', remark: '' });

function openEdit() {
  editErr.value = '';
  editForm.value = { name: d.value.customer.name, phone: d.value.customer.phone || '', remark: d.value.customer.remark || '' };
  showEdit.value = true;
}
async function submitEdit() {
  editErr.value = '';
  if (!editForm.value.name.trim()) { editErr.value = '请填写客户姓名'; return; }
  saving.value = true;
  try {
    await api.customers.update(id, editForm.value);
    showEdit.value = false;
    showToast('客户信息已更新');
    await load();
  } catch (e) {
    editErr.value = e.message || '保存失败';
  } finally {
    saving.value = false;
  }
}

/* ---- 删除（统一使用站内确认弹窗） ---- */
const confirmState = reactive({ show: false, title: '', message: '', confirmText: '确认删除', action: null });
const confirmLoading = ref(false);

function askConfirm(opts) {
  confirmState.title = opts.title;
  confirmState.message = opts.message;
  confirmState.confirmText = opts.confirmText || '确认删除';
  confirmState.action = opts.action;
  confirmState.show = true;
}

async function runConfirm() {
  if (!confirmState.action || confirmLoading.value) return;
  const action = confirmState.action;
  confirmLoading.value = true;
  try {
    await action();
    confirmState.show = false;
  } catch (e) {
    confirmState.show = false;
    showToast(e.message || '操作失败', 'err');
  } finally {
    confirmLoading.value = false;
    confirmState.action = null;
  }
}

function askRemoveCustomer() {
  const c = d.value.customer;
  askConfirm({
    title: `删除客户「${c.name}」？`,
    message: '该客户名下的全部赊账与还款记录也会一并删除，且无法恢复。',
    confirmText: '删除客户',
    action: async () => {
      await api.customers.remove(id);
      showToast('客户已删除');
      router.replace('/customers');
    },
  });
}

function askRemoveTxn(t) {
  const label = t.type === 'credit'
    ? `赊账「${t.title}」${yuan(t.amount_cents)}`
    : `还款「${t.title}」${yuan(t.amount_cents)}`;
  askConfirm({
    title: t.type === 'credit' ? '删除这笔赊账？' : '删除这笔还款？',
    message: `确定删除${label}吗？删除后将重新计算欠款，且无法恢复。`,
    confirmText: '删除记录',
    action: async () => {
      if (t.type === 'credit') await api.credits.remove(t.id);
      else await api.repayments.remove(t.id);
      showToast('记录已删除');
      await load();
    },
  });
}

watch(() => route.params.id, (v) => {
  const next = Number(v);
  if (!Number.isFinite(next) || next === id) return;
  id = next;
  tab.value = 'timeline';
  load();
});

onMounted(load);
</script>