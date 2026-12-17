<template>
  <div class="page">
    <div v-if="loading" class="card" style="text-align:center;color:var(--muted);padding:40px">正在加载…</div>
    <template v-else>
      <div class="hero-grid-desk">
        <!-- 主卡片 -->
        <div class="hero">
          <div class="hero-top">
            <div class="hero-label">
              <span class="hero-eye">
                <svg viewBox="0 0 24 24"><path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.6"/></svg>
              </span>
              <span>当前应收总额（未收回赊账）</span>
            </div>
          </div>
          <div class="hero-amount"><small>¥</small>{{ yuanPlain(data.totals.totalOutstanding) }}</div>
          <div class="hero-sub">
            共 {{ data.totals.customerCount }} 位客户，其中 <b>{{ data.totals.debtorCount }}</b> 位仍有欠款 · 累计赊出 {{ yuan(data.totals.totalCredit) }}，已收回 {{ yuan(data.totals.totalRepaid) }}
          </div>
          <div class="hero-mini">
            <div class="hero-mini-item">
              <div class="hm-label">本月赊出</div>
              <div class="hm-val">{{ yuan(data.totals.monthCredit) }}</div>
            </div>
            <div class="hero-mini-item">
              <div class="hm-label">本月收回</div>
              <div class="hm-val">{{ yuan(data.totals.monthRepaid) }}</div>
            </div>
          </div>
          <div class="hero-actions">
            <router-link to="/customers?new=1" class="ha-btn">
              <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg>
              <span>新增客户</span>
            </router-link>
            <router-link to="/customers" class="ha-btn ghost">
              <svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h10" /></svg>
              <span>查看客户</span>
            </router-link>
          </div>
        </div>

        <!-- 小 KPI -->
        <div class="kpi-grid desk">
          <div class="kpi">
            <div class="kpi-ico blue">
              <svg viewBox="0 0 24 24"><path d="M12 3v18M17 7.5c-.7-1.6-2.6-2.7-5-2.7-2.9 0-4.8 1.5-4.8 3.7 0 4.9 10 2.7 10 7.8 0 2.3-2 3.9-5.2 3.9-2.5 0-4.6-1.1-5.4-2.9" /></svg>
            </div>
            <div>
              <div class="kpi-label">累计赊出</div>
              <div class="kpi-val">{{ yuan(data.totals.totalCredit) }}</div>
            </div>
          </div>
          <div class="kpi">
            <div class="kpi-ico green">
              <svg viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5" /></svg>
            </div>
            <div>
              <div class="kpi-label">累计收回</div>
              <div class="kpi-val">{{ yuan(data.totals.totalRepaid) }}</div>
            </div>
          </div>
          <div class="kpi">
            <div class="kpi-ico orange">
              <svg viewBox="0 0 24 24"><path d="M12 8v4l3 2" /><circle cx="12" cy="12" r="9" /></svg>
            </div>
            <div>
              <div class="kpi-label">今日赊出</div>
              <div class="kpi-val">{{ yuan(data.totals.todayCredit) }}</div>
            </div>
          </div>
          <div class="kpi">
            <div class="kpi-ico purple">
              <svg viewBox="0 0 24 24"><path d="M3 17l6-6 4 4 8-8" /><path d="M14 7h7v7" /></svg>
            </div>
            <div>
              <div class="kpi-label">今日收回</div>
              <div class="kpi-val">{{ yuan(data.totals.todayRepaid) }}</div>
            </div>
          </div>
        </div>
      </div>

      <!-- 欠款排行 -->
      <div class="section-head">
        <div class="section-title"><span>欠款重点关注</span></div>
        <div class="seg">
          <button type="button" :class="{ active: debtorSort === 'time' }" @click="switchSort('time')"><span>欠款最久</span></button>
          <button type="button" :class="{ active: debtorSort === 'amount' }" @click="switchSort('amount')"><span>金额最高</span></button>
        </div>
      </div>
      <div class="card">
        <template v-if="data.topDebtors.length">
          <div v-for="(c, i) in data.topDebtors" :key="c.id" class="debtor-row" @click="go(c.id)" style="cursor:pointer">
            <div class="debtor-rank" :class="{ top: i < 3 }">{{ i + 1 }}</div>
            <div class="avatar" :style="{ background: avatarBg(c.name) }"><span>{{ c.name.slice(0, 1) }}</span></div>
            <div style="flex:1;min-width:0">
              <div class="cust-name">{{ c.name }}<span class="cust-sub" style="margin-left:6px;font-weight:400">{{ c.phone }}</span></div>
              <div class="cust-sub" style="margin-top:1px">最早未结清 {{ c.debt_since }} · {{ c.debt_item }}</div>
              <div class="debtor-bar"><i :style="{ width: barWidth(c) + '%', background: debtorSort === 'time' ? 'linear-gradient(90deg,#ff8a65,#f04438)' : 'linear-gradient(90deg,#ffb44d,#f79009)' }"></i></div>
            </div>
            <div style="text-align:right;flex-shrink:0;margin-left:8px">
              <div class="debtor-amt">{{ yuan(c.balance) }}</div>
              <div class="cust-balance-label" :style="debtorSort === 'time' ? 'color:#e5483f;font-weight:600' : ''">已欠 {{ c.debt_days }} 天</div>
            </div>
          </div>
        </template>
        <div v-else class="empty">
          <div class="e-ico">✨</div>
          <div class="e-title">太棒了，当前没有欠款客户</div>
          <div class="e-sub">所有赊账都已收回</div>
        </div>
      </div>
      <div style="text-align:center;margin-top:10px">
        <router-link class="section-more" to="/reports"><span>查看全部报表 →</span></router-link>
      </div>

      <!-- 最近动态 -->
      <div class="section-head">
        <div class="section-title"><span>最近往来</span></div>
        <router-link class="section-more" to="/customers"><span>去记一笔 →</span></router-link>
      </div>
      <div class="card">
        <template v-if="data.recent.length">
          <div v-for="r in data.recent" :key="r.type + r.id" class="txn" @click="go(r.customer_id)" style="cursor:pointer">
            <div class="txn-ico" :class="r.type"><span>{{ r.type === 'credit' ? '赊' : '还' }}</span></div>
            <div class="txn-main">
              <div class="txn-title"><span>{{ r.customer_name }}</span><span style="font-weight:400;color:var(--muted)"> · {{ r.type === 'credit' ? (r.item || '赊账') : (r.method || '还款') }}</span></div>
              <div class="txn-meta">{{ r.date }}</div>
            </div>
            <div class="txn-amt" :class="r.type">{{ r.type === 'credit' ? '+' : '-' }}{{ yuan(r.amount_cents) }}</div>
          </div>
        </template>
        <div v-else class="empty">
          <div class="e-ico">📒</div>
          <div class="e-title">还没有往来记录</div>
          <div class="e-sub">先新增客户，再为他记一笔赊账</div>
        </div>
      </div>
      <div class="foot-note">CrediCustomer · 数据实时统计</div>
    </template>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { api, yuan, yuanPlain, avatarBg } from '../api.js';
import { showToast } from '../toast.js';

const router = useRouter();
const loading = ref(true);
const data = ref({
  totals: { totalCredit: 0, totalRepaid: 0, totalOutstanding: 0, customerCount: 0, debtorCount: 0, monthCredit: 0, monthRepaid: 0, todayCredit: 0, todayRepaid: 0 },
  topDebtors: [],
  recent: [],
});

// 重点欠款对象排序：默认按欠款时间（越久越靠前），可切换为按金额
const debtorSort = ref('time');

function barWidth(c) {
  const arr = data.value.topDebtors;
  if (debtorSort.value === 'time') {
    const max = Math.max(...arr.map((x) => x.debt_days || 0), 1);
    return Math.max(6, Math.round(((c.debt_days || 0) / max) * 100));
  }
  const max = Math.max(...arr.map((x) => x.balance), 1);
  return Math.max(6, Math.round((c.balance / max) * 100));
}
function go(id) { router.push(`/customers/${id}`); }

async function load(silent = false) {
  if (!silent) loading.value = true;
  try {
    data.value = await api.overview(debtorSort.value);
  } catch (e) {
    showToast(e.message || '加载失败', 'err');
  } finally {
    loading.value = false;
  }
}
function switchSort(s) {
  if (debtorSort.value === s) return;
  debtorSort.value = s;
  load(true);
}

onMounted(() => load());
</script>