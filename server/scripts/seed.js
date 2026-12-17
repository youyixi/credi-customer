import 'dotenv/config';
import { initDb, db } from '../src/db.js';
import * as svc from '../src/service.js';

await initDb();

const reset = process.argv.includes('--reset');
if (reset) {
  await db.run('DELETE FROM repayments');
  await db.run('DELETE FROM credits');
  await db.run('DELETE FROM customers');
  console.log('已清空旧数据');
}

const d = (daysAgo) => svc.todayStr(new Date(Date.now() - daysAgo * 86400000));

const customers = [
  {
    name: '陈建国', phone: '13800001111', remark: '建材店老板，老客户，月底结',
    credits: [
      { amount: 12600, item: '水泥 30 吨', date: d(142), note: '工地急用' },
      { amount: 4820.5, item: '钢筋辅料', date: d(96), note: '' },
      { amount: 8600, item: '瓷砖一批', date: d(37), note: '两车' },
      { amount: 3250, item: '乳胶漆', date: d(6), note: '' },
    ],
    repayments: [
      { amount: 10000, method: '银行卡', date: d(120), note: '部分还款' },
      { amount: 5000, method: '微信', date: d(60), note: '' },
      { amount: 4600, method: '现金', date: d(15), note: '凑整还款' },
    ],
  },
  {
    name: '王秀兰', phone: '13900002222', remark: '水果摊，记性不好，每次记账要念一遍',
    credits: [
      { amount: 680, item: '烟酒杂货', date: d(68), note: '' },
      { amount: 1250, item: '饮料两箱', date: d(22), note: '' },
      { amount: 460, item: '水果筐', date: d(3), note: '' },
    ],
    repayments: [
      { amount: 500, method: '现金', date: d(48), note: '' },
      { amount: 300, method: '支付宝', date: d(9), note: '' },
    ],
  },
  {
    name: '李强', phone: '13700003333', remark: '装修队工头，经常垫资',
    credits: [
      { amount: 8800, item: '水电材料', date: d(132), note: '' },
      { amount: 15400, item: '木工板材', date: d(88), note: '三套全屋' },
      { amount: 6200, item: '五金配件', date: d(28), note: '' },
    ],
    repayments: [
      { amount: 8800, method: '银行卡', date: d(70), note: '第一笔结清' },
      { amount: 5000, method: '微信', date: d(12), note: '' },
    ],
  },
  {
    name: '张伟', phone: '13600004444', remark: '餐饮供货，每天拿货月结',
    credits: [
      { amount: 2300, item: '冻品一批', date: d(52), note: '' },
      { amount: 3100, item: '调料粮油', date: d(25), note: '' },
      { amount: 1880, item: '蔬菜配送', date: d(2), note: '' },
    ],
    repayments: [
      { amount: 2300, method: '微信', date: d(30), note: '' },
      { amount: 1500, method: '微信', date: d(5), note: '' },
    ],
  },
  {
    name: '刘芳', phone: '13500005555', remark: '便利店主，客单价小但笔数多',
    credits: [
      { amount: 420, item: '矿泉水 20 箱', date: d(75), note: '' },
      { amount: 360, item: '方便面', date: d(19), note: '' },
      { amount: 540, item: '日用品', date: d(1), note: '' },
    ],
    repayments: [
      { amount: 420, method: '现金', date: d(55), note: '' },
    ],
  },
  {
    name: '赵德明', phone: '13400006666', remark: '五金店，信誉好',
    credits: [
      { amount: 5600, item: '电动工具', date: d(110), note: '' },
      { amount: 2750, item: '管件一批', date: d(40), note: '' },
    ],
    repayments: [
      { amount: 5600, method: '银行卡', date: d(90), note: '按时结清' },
      { amount: 1000, method: '现金', date: d(10), note: '' },
    ],
  },
  {
    name: '孙丽', phone: '13300007777', remark: '老邻居，偶尔周转',
    credits: [
      { amount: 1500, item: '手机分期垫付', date: d(31), note: '' },
    ],
    repayments: [],
  },
  {
    name: '周海涛', phone: '13200008888', remark: '批发商，单笔金额大',
    credits: [
      { amount: 26000, item: '整批货柜', date: d(160), note: '分三期还' },
      { amount: 18000, item: '旺季补货', date: d(64), note: '' },
    ],
    repayments: [
      { amount: 16000, method: '银行卡', date: d(130), note: '第一期' },
      { amount: 10000, method: '银行卡', date: d(95), note: '第二期' },
      { amount: 8000, method: '银行卡', date: d(20), note: '第三期' },
    ],
  },
];

let cCount = 0, crCount = 0, rpCount = 0;
for (const cu of customers) {
  const c = await svc.createCustomer({ name: cu.name, phone: cu.phone, remark: cu.remark });
  cCount++;
  await db.run('UPDATE customers SET created_at = ? WHERE id = ?', [
    svc.nowStr(new Date(Date.now() - 175 * 86400000)), c.id,
  ]);
  for (const cr of cu.credits) {
    await svc.addCredit(c.id, cr);
    crCount++;
  }
  for (const rp of cu.repayments) {
    await svc.addRepayment(c.id, rp);
    rpCount++;
  }
}
console.log(`种子数据完成：客户 ${cCount}，赊账 ${crCount} 笔，还款 ${rpCount} 笔`);
await db.close();