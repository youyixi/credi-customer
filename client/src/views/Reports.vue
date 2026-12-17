<template>
  <div class="page">
    <div class="page-head">
      <div>
        <div class="page-title"><span>统计报表</span></div>
        <div class="page-sub">赊出、回款与账龄全景分析</div>
      </div>
      <button type="button" class="btn btn-ghost btn-sm" @click="downloadCsv">
        <svg viewBox="0 0 24 24"><path d="M12 3v12M7 11l5 5 5-5M4 20h16" /></svg>
        <span>导出客户对账 CSV</span>
      </button>
    </div>

    <div class="report-kpis">
      <div class="rk"><div class="rk-label">累计赊出</div><div class="rk-val">{{ yuan(totals.totalCredit) }}</div></div>
      <div class="rk"><div class="rk-label">累计收回</div><div class="rk-val" style="color:var(--green)">{{ yuan(totals.totalRepaid) }}</div></div>
      <div class="rk"><div class="rk-label">回款率</div><div class="rk-val">{{ recoveryRate }}%</div></div>
    </div>

    <!-- 月度趋势 -->
    <div class="card" style="margin-bottom:12px">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
        <div class="section-title"><span>月度赊出 vs 收回</span></div>
        <div class="seg">
          <button type="button" :class="{ active: months === 6 }" @click="changeMonths(6)"><span>近 6 月</span></button>
          <button type="button" :class="{ active: months === 12 }" @click="changeMonths(12)"><span>近 12 月</span></button>
        </div>
      </div>
      <BarChart :data="monthly" />
      <div style="margin-top:10px;font-size:12px;color:var(--muted);border-top:1px solid var(--line);padding-top:10px">
        本期累计赊出 <b style="color:#5b6eff">{{ yuan(periodCredit) }}</b>，收回 <b style="color:var(--green)">{{ yuan(periodRepaid) }}</b>，净增欠款 <b>{{ yuan(periodCredit - periodRepaid) }}</b>
      </div>
    </div>

    <div class="desk-two">
      <!-- 账龄分析 -->
      <div class="card" style="margin-bottom:12px">
        <div class="section-title" style="margin-bottom:16px"><span>账龄分析（未收回欠款）</span></div>
        <template v-if="agingTotal > 0">
          <div v-for="(a, i) in aging" :key="a.key" class="aging-row">
            <div class="aging-top">
              <span>{{ a.label }}</span>
              <b>{{ yuan(a.amount) }}</b>
            </div>
            <div class="aging-track">
              <div class="aging-fill" :style="{ width: Math.max(a.amount > 0 ? 3 : 0, Math.round(a.ratio * 100)) + '%', background: agingColors[i] }"></div>
            </div>
            <div class="aging-sub">{{ a.count }} 笔 · 占比 {{ (a.ratio * 100).toFixed(1) }}%</div>
          </div>
        </template>
        <div v-else class="empty" style="padding:26px 0">
          <div class="e-title">暂无未收回欠款</div>
          <div class="e-sub">所有赊账都已结清</div>
        </div>
      </div>

      <!-- 欠款排行 -->
      <div class="card" style="margin-bottom:12px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px">
          <div class="section-title"><span>欠款客户排行 TOP {{ ranking.length || 8 }}</span></div>
          <div class="seg">
            <button type="button" :class="{ active: rankingSort === 'time' }" @click="changeRankingSort('time')"><span>欠款最久</span></button>
            <button type="button" :class="{ active: rankingSort === 'amount' }" @click="changeRankingSort('amount')"><span>金额最高</span></button>
          </div>
        </div>
        <template v-if="ranking.length">
          <div v-for="(c, i) in ranking" :key="c.id" class="debtor-row" style="cursor:pointer" @click="go(c.id)">
            <div class="debtor-rank" :class="{ top: i < 3 }">{{ i + 1 }}</div>
            <div class="avatar" :style="{ background: avatarBg(c.name), width: '36px', height: '36px', borderRadius: '11px', fontSize: '14px' }"><span>{{ c.name.slice(0, 1) }}</span></div>
            <div style="flex:1;min-width:0">
              <div class="cust-name" style="font-size:14.5px">{{ c.name }}</div>
              <div class="cust-sub">最早未结清 {{ c.debt_since }} · 已欠 {{ c.debt_days }} 天</div>
              <div class="cust-sub">累计赊账 {{ yuan(c.total_credit) }} · 已还 {{ yuan(c.total_repaid) }}</div>
            </div>
            <div style="text-align:right;flex-shrink:0;margin-left:8px">
              <div class="debtor-amt">{{ yuan(c.balance) }}</div>
              <div class="cust-balance-label" :style="rankingSort === 'time' ? 'color:#e5483f;font-weight:600' : ''">已欠 {{ c.debt_days }} 天</div>
            </div>
          </div>
        </template>
        <div v-else class="empty" style="padding:26px 0">
          <div class="e-title">暂无欠款客户</div>
        </div>
      </div>
    </div>

    <!-- 还款方式 -->
    <div class="card">
      <div class="section-title" style="margin-bottom:16px"><span>回款方式分布</span></div>
      <template v-if="methods.length">
        <div v-for="m in methods" :key="m.method" class="method-row">
          <div class="method-name">{{ m.method }}</div>
          <div class="method-track"><div class="method-fill" :style="{ width: methodPercent(m.amount) + '%' }"></div></div>
          <div class="method-val">{{ yuan(m.amount) }} · {{ m.count }} 笔</div>
        </div>
      </template>
      <div v-else class="empty" style="padding:22px 0"><div class="e-title">暂无还款记录</div></div>
    </div>

    <div class="foot-note">报表数据基于全部历史记录实时汇总</div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { api, yuan, avatarBg } from '../api.js';
import { showToast } from '../toast.js';
import BarChart from '../components/BarChart.vue';

const router = useRouter();
const months = ref(6);
const monthly = ref([]);
const aging = ref([]);
const ranking = ref([]);
const rankingSort = ref('time');
const methods = ref([]);
const totals = ref({ totalCredit: 0, totalRepaid: 0, totalOutstanding: 0 });

const agingColors = ['#22c97a', '#5b6eff', '#f79009', '#f04438'];
const agingTotal = computed(() => aging.value.reduce((s, a) => s + a.amount, 0));
const periodCredit = computed(() => monthly.value.reduce((s, m) => s + m.credit, 0));
const periodRepaid = computed(() => monthly.value.reduce((s, m) => s + m.repaid, 0));
const recoveryRate = computed(() => {
  if (!totals.value.totalCredit) return '0.0';
  return ((totals.value.totalRepaid / totals.value.totalCredit) * 100).toFixed(1);
});
const methodMax = computed(() => Math.max(...methods.value.map((m) => m.amount), 1));
function methodPercent(v) { return Math.max(3, Math.round((v / methodMax.value) * 100)); }

async function loadMonthly() {
  monthly.value = await api.reports.monthly(months.value);
}
function changeMonths(m) {
  months.value = m;
  loadMonthly().catch((e) => showToast(e.message || '加载失败', 'err'));
}
function go(id) { router.push(`/customers/${id}`); }
async function downloadCsv() {
  try {
    const blob = await api.reports.exportCsv();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const d = new Date();
    const p = (x) => String(x).padStart(2, '0');
    a.href = url;
    a.download = `credicustomer-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  } catch (e) {
    showToast(e.message || '导出失败', 'err');
  }
}
async function changeRankingSort(s) {
  if (rankingSort.value === s) return;
  rankingSort.value = s;
  try {
    ranking.value = await api.reports.ranking(8, s);
  } catch (e) {
    showToast(e.message || '加载失败', 'err');
  }
}

onMounted(async () => {
  try {
    const [ov, ag, rk, rm] = await Promise.all([
      api.overview(),
      api.reports.aging(),
      api.reports.ranking(8, 'time'),
      api.reports.repayMethods(),
      loadMonthly(),
    ]);
    totals.value = ov.totals;
    aging.value = ag;
    ranking.value = rk;
    methods.value = rm;
  } catch (e) {
    showToast(e.message || '报表加载失败', 'err');
  }
});
</script>