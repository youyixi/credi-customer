<template>
  <div class="barchart">
    <div class="chart-legend">
      <span><i style="background:#5b6eff"></i>赊出</span>
      <span><i style="background:#22c97a"></i>收回</span>
    </div>
    <svg class="chart-svg" :viewBox="`0 0 ${W} ${H}`" preserveAspectRatio="xMidYMid meet" role="img" aria-label="月度赊出与收回柱状图">
      <!-- 网格与 Y 轴 -->
      <g v-for="(g, i) in gridLines" :key="'g' + i">
        <line :x1="padL" :x2="W - padR" :y1="g.y" :y2="g.y" stroke="#eef1f6" stroke-width="1" />
        <text :x="padL - 8" :y="g.y + 4" text-anchor="end" font-size="11" fill="#98a2b3">{{ g.label }}</text>
      </g>
      <!-- 柱 -->
      <g v-for="(d, i) in data" :key="d.month">
        <rect
          v-if="d.credit > 0"
          :x="groupX(i) + gap / 2"
          :y="y(d.credit)"
          :width="barW"
          :height="Math.max(2, chartH - (y(d.credit) - top))"
          rx="4"
          fill="#5b6eff"
          opacity="0.92"
        ><title>{{ d.month }} 赊出 {{ money(d.credit) }}</title></rect>
        <rect
          v-if="d.repaid > 0"
          :x="groupX(i) + gap / 2 + barW + 3"
          :y="y(d.repaid)"
          :width="barW"
          :height="Math.max(2, chartH - (y(d.repaid) - top))"
          rx="4"
          fill="#22c97a"
          opacity="0.95"
        ><title>{{ d.month }} 收回 {{ money(d.repaid) }}</title></rect>
        <text :x="groupX(i) + groupW / 2" :y="H - 8" text-anchor="middle" font-size="11" fill="#667085">{{ label(d.month) }}</text>
      </g>
      <!-- 空态 -->
      <text v-if="!data.length" :x="W / 2" :y="H / 2" text-anchor="middle" font-size="13" fill="#98a2b3">暂无数据</text>
    </svg>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { compactYuan, yuan } from '../api.js';

const props = defineProps({ data: { type: Array, default: () => [] } });

const W = 640, H = 250, padL = 52, padR = 14, top = 14, bottom = 28;
const chartH = H - top - bottom;

const maxVal = computed(() => {
  let m = 0;
  for (const d of props.data) m = Math.max(m, d.credit || 0, d.repaid || 0);
  if (m <= 0) return 100;
  const pow = Math.pow(10, Math.floor(Math.log10(m)));
  const n = m / pow;
  const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return nice * pow;
});

const gridLines = computed(() => {
  const arr = [];
  for (let i = 0; i <= 4; i++) {
    const v = (maxVal.value / 4) * i;
    arr.push({ y: top + chartH - (chartH * i) / 4, label: compactYuan(v) });
  }
  return arr;
});

const groupW = computed(() => (W - padL - padR) / Math.max(props.data.length, 1));
const gap = 12;
const barW = computed(() => Math.max(6, Math.min(26, (groupW.value - gap - 3) / 2)));

function groupX(i) { return padL + i * groupW.value; }
function y(v) { return top + chartH - (Math.min(v, maxVal.value) / maxVal.value) * chartH; }
function money(c) { return yuan(c); }
function label(m) { const parts = String(m).split('-'); return Number(parts[1]) + '月'; }
</script>
