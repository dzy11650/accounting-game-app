/**
 * t6 会计正确性修复回归测试
 * 覆盖：合同负债不重复计入、房租不双重过账、利润表分项勾稽、totalAssets 子科目、
 *      增值税免税结平/留抵结转、小微优惠显式选择、研发加计顺序与去重、分红累计上限、
 *      STORY 示例分录借贷平衡。
 * 运行: node --test src/__tests__/accounting-fixes.test.js
 */
import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import {
  createCompany, applyFunding, applyTaxType, applyBusiness, monthEnd,
  settleTax, declareDividend, buildReports, sumAccount, totalAssets,
  applyCompanySpecialEvent, vatOnSale, vatOnPurchase,
} from '../lib/engine.js'
import { STORY } from '../data/story.js'

function seededRng(seed) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

beforeEach((t) => {
  t.mock.method(Math, 'random', seededRng(20261224))
})

function assertBalanceSheet(state, label) {
  const r = buildReports(state)
  const asset = r.balance.rows.filter((x) => x.side === 'asset').reduce((s, x) => s + x.value, 0)
  const right = r.balance.rows.filter((x) => x.side !== 'asset').reduce((s, x) => s + x.value, 0)
  assert.ok(
    Math.abs(asset - right) < 0.05,
    `${label}: 资产负债表不平 → 资产=${asset.toFixed(2)}, 负债+权益=${right.toFixed(2)}, gap=${(asset - right).toFixed(2)}`,
  )
}

function assertIncomeReconciles(state, label) {
  const r = buildReports(state)
  const rowsSum = r.income.rows.filter((x) => x.item !== '净利润').reduce((s, x) => s + x.value, 0)
  const net = r.income.rows.find((x) => x.item === '净利润').value
  assert.ok(Math.abs(rowsSum - net) < 0.01, `${label}: 利润表分项和=${rowsSum.toFixed(2)} != 净利润=${net}`)
  const yp = +(state.balances['本年利润'] || 0).toFixed(2)
  assert.ok(Math.abs(net - yp) < 0.05, `${label}: 净利润=${net} 与本年利润=${yp} 不勾稽`)
}

test('合同负债子科目只汇总一次（会员费+SaaS年费）且资产负债表平衡', () => {
  const s = createCompany('shop', 'easy')
  applyFunding(s, 'full')
  applyBusiness(s, [{ side: 'debit', account: '银行存款', amount: 10 }, { side: 'credit', account: '合同负债-会员费', amount: 10 }], '会员充值', 1)
  applyBusiness(s, [{ side: 'debit', account: '银行存款', amount: 6 }, { side: 'credit', account: '合同负债-SaaS年费', amount: 6 }], 'SaaS预收', 1)
  const row = buildReports(s).balance.rows.find((x) => x.item === '合同负债')
  assert.strictEqual(row.value, 16, `合同负债应为 16，实际 ${row.value}（若为 32 则重复计入）`)
  assertBalanceSheet(s, '合同负债充值后')
})

test('房租：Game 流程与 monthEnd 均不双重过账', () => {
  const s = createCompany('shop', 'easy')
  applyFunding(s, 'full')
  const eco = s.co.economics
  const costMult = s.diffEcon.costMult
  const grossMonthly = eco.rent * s.scale * costMult
  const months = 3
  const discount = 0.05
  const monthlyRent = +(grossMonthly * (1 - discount)).toFixed(1)
  const deposit = +grossMonthly.toFixed(1)
  const prepaid = +(monthlyRent * months).toFixed(1)
  s.choices.rentMonths = months
  s.choices.rentDiscount = discount
  const mk = (d, da, c, ca, desc) => [
    { side: 'debit', account: d, amount: da, desc },
    { side: 'credit', account: c, amount: ca, desc },
  ]
  const rentEntries = [
    ...mk('预付账款', deposit, '银行存款', deposit, '房租'),
    ...mk('预付账款-房租', prepaid, '银行存款', prepaid, '房租'),
    ...mk('管理费用-房租', monthlyRent, '预付账款-房租', monthlyRent, '房租'),
  ]
  applyBusiness(s, rentEntries, '付押金+预付房租', 0)
  assert.strictEqual(
    +(s.balances['预付账款-房租'] || 0).toFixed(2),
    +(prepaid - monthlyRent).toFixed(2),
    '房租分录只能过账一次，不能手改 balances 造成双重扣减',
  )
  const engineMonthly = +(grossMonthly * (1 - discount)).toFixed(2)
  monthEnd(s)
  const expectedAfterMonthEnd = +(prepaid - monthlyRent - engineMonthly).toFixed(2)
  assert.strictEqual(
    +(s.balances['预付账款-房租'] || 0).toFixed(2),
    expectedAfterMonthEnd,
    '月末摊销只能扣减一次',
  )
  assertBalanceSheet(s, '房租月末结账后')
  assertIncomeReconciles(s, '房租月末结账后')
})

test('利润表补营业外收支/信用减值损失后分项和=净利润', () => {
  const s = createCompany('shop', 'easy')
  applyFunding(s, 'full')
  applyBusiness(s, [{ side: 'debit', account: '银行存款', amount: 10 }, { side: 'credit', account: '营业外收入-补贴', amount: 10 }], '补贴', 1)
  applyBusiness(s, [{ side: 'debit', account: '营业外支出-罚款', amount: 2 }, { side: 'credit', account: '银行存款', amount: 2 }], '罚款', 1)
  applyBusiness(s, [{ side: 'debit', account: '信用减值损失', amount: 3 }, { side: 'credit', account: '坏账准备', amount: 3 }], '计提坏账', 1)
  monthEnd(s)
  s.balances['本年利润'] = +(s.balances['本年利润'] || 0).toFixed(2)
  settleTax(s, ['smallBenefit'])
  const r = buildReports(s)
  const items = r.income.rows.map((x) => x.item)
  assert.ok(items.includes('加：营业外收入') && items.includes('减：营业外支出') && items.includes('减：信用减值损失'))
  assert.strictEqual(r.income.rows.find((x) => x.item === '加：营业外收入').value, 10)
  assert.strictEqual(r.income.rows.find((x) => x.item === '减：营业外支出').value, -2)
  assert.strictEqual(r.income.rows.find((x) => x.item === '减：信用减值损失').value, -3)
  assertIncomeReconciles(s, '利润表勾稽')
  assertBalanceSheet(s, '利润表勾稽')
})

test('totalAssets 纳入无形资产-软件等子科目，且与资产负债表资产合计一致', () => {
  const s = createCompany('tech', 'easy')
  applyFunding(s, 'full')
  const before = totalAssets(s.balances)
  applyBusiness(s, [{ side: 'debit', account: '无形资产-软件', amount: 10 }, { side: 'credit', account: '银行存款', amount: 10 }], '研发资本化', 1)
  const after = totalAssets(s.balances)
  assert.ok(Math.abs(before - after) < 0.01, `资本化只是资产内部转换，总资产应不变：before=${before}, after=${after}`)
  const r = buildReports(s)
  assert.strictEqual(r.balance.rows.find((x) => x.item.includes('无形资产')).value, 10)
  const assetRows = r.balance.rows.filter((x) => x.side === 'asset').reduce((t, x) => t + x.value, 0)
  assert.ok(Math.abs(assetRows - after) < 0.05, `totalAssets=${after} 应与资产合计=${assetRows.toFixed(2)} 一致`)
})

test('vatSmall 免税：销项税结平并转营业外收入，不留负债挂账', () => {
  const s = createCompany('shop', 'easy')
  applyFunding(s, 'full')
  applyTaxType(s, 'small')
  const vr = vatOnSale(s, 10, s.co.revenueAccount)
  applyBusiness(s, vr.entries, '卖货10', 1)
  s.quarterRevenue = 10
  const res = settleTax(s, ['vatSmall'])
  assert.strictEqual(res.vatPayable, 0)
  assert.strictEqual(sumAccount(s.balances, '应交税费-销项'), 0, '免税后销项税应结平')
  assert.strictEqual(sumAccount(s.balances, '应交税费-未交增值税'), 0)
  assert.strictEqual(sumAccount(s.balances, '营业外收入-增值税减免'), 0.3)
  monthEnd(s)
  assertBalanceSheet(s, '免税月末')
  assertIncomeReconciles(s, '免税月末')
})

test('一般人进项>销项：留抵结转下期，销项/进项余额可结平', () => {
  const s = createCompany('shop', 'easy')
  applyFunding(s, 'full')
  applyTaxType(s, 'general')
  const buy1 = vatOnPurchase(s, 10, false)
  applyBusiness(s, buy1.entries, '采购1', 1)
  const sale1 = vatOnSale(s, 5, s.co.revenueAccount)
  applyBusiness(s, sale1.entries, '卖货1', 1)
  const r1 = settleTax(s, [])
  assert.strictEqual(r1.vatPayable, 0)
  assert.strictEqual(sumAccount(s.balances, '应交税费-销项'), 0, '销项应被结平')
  assert.strictEqual(sumAccount(s.balances, '应交税费-进项'), -0.65, '剩余进项 0.65 应留抵')
  // 下月：进项 0.65(留抵)+0.65(新购)=1.3，销项 1.3 → 不缴税且留抵用完
  const buy2 = vatOnPurchase(s, 5, false)
  applyBusiness(s, buy2.entries, '采购2', 2)
  const sale2 = vatOnSale(s, 10, s.co.revenueAccount)
  applyBusiness(s, sale2.entries, '卖货2', 2)
  const r2 = settleTax(s, [])
  assert.strictEqual(r2.vatPayable, 0)
  assert.strictEqual(sumAccount(s.balances, '应交税费-销项'), 0)
  assert.strictEqual(sumAccount(s.balances, '应交税费-进项'), 0, '留抵应已用完')
  // 再下月无进项，销项 1.3 全额缴纳
  const sale3 = vatOnSale(s, 10, s.co.revenueAccount)
  applyBusiness(s, sale3.entries, '卖货3', 3)
  const r3 = settleTax(s, [])
  assert.strictEqual(r3.vatPayable, 1.3)
  assert.strictEqual(sumAccount(s.balances, '应交税费-销项'), 0)
  assert.strictEqual(sumAccount(s.balances, '应交税费-未交增值税'), 0)
})

test('smallBenefit 必须显式选择：未选 25%，选了且≤300万 5%，超 300万 仍 25%', () => {
  const make = (profit) => {
    const s = createCompany('shop', 'easy')
    applyFunding(s, 'full')
    s.balances['银行存款'] = 200
    s.balances['本年利润'] = profit
    return s
  }
  assert.strictEqual(settleTax(make(100), []).cit, 25, '未选 smallBenefit 应按 25%')
  assert.strictEqual(settleTax(make(100), ['smallBenefit']).cit, 5, '选了 smallBenefit 且 ≤300 万应按 5%')
  assert.strictEqual(settleTax(make(400), ['smallBenefit']).cit, 100, '超过 300 万应恢复 25%')
})

test('rndDeduction：monthEnd 后仍可加计（累计研发费用），且同一笔研发不重复加计', () => {
  const build = () => {
    const s = createCompany('tech', 'easy')
    applyFunding(s, 'full')
    applyBusiness(s, [{ side: 'debit', account: '银行存款', amount: 100 }, { side: 'credit', account: '主营业务收入', amount: 100 }], '收入', 1)
    applyBusiness(s, [{ side: 'debit', account: '研发费用', amount: 20 }, { side: 'credit', account: '银行存款', amount: 20 }], '研发费用化', 1)
    return s
  }
  const a = build()
  monthEnd(a) // 程序引导顺序：monthEnd 先清零研发费用
  const withPlan = settleTax(a, ['rndDeduction', 'smallBenefit'])
  const b = build()
  monthEnd(b)
  const noPlan = settleTax(b, ['smallBenefit'])
  assert.ok(withPlan.cit < noPlan.cit, `加计应少缴税：with=${withPlan.cit}, without=${noPlan.cit}`)
  assert.ok(Math.abs((noPlan.cit - withPlan.cit) - 20 * 0.05) < 0.05, '加计 100% 应多扣 20，按 5% 少缴 1')
  // 第二个月新增利润，不应重复加计已用过的 20 万研发费用
  applyBusiness(a, [{ side: 'debit', account: '银行存款', amount: 50 }, { side: 'credit', account: '主营业务收入', amount: 50 }], '收入2', 2)
  monthEnd(a)
  const profitBefore = +(a.balances['本年利润'] || 0).toFixed(2)
  const r2 = settleTax(a, ['rndDeduction', 'smallBenefit'])
  assert.ok(Math.abs(r2.cit - +(profitBefore * 0.05).toFixed(2)) < 0.02, `第二次不应重复加计：cit=${r2.cit}, base profit=${profitBefore}`)
})

test('declareDividend / special_dividend：按可分配利润计算并限制累计分红上限', () => {
  const s = createCompany('listed', 'easy')
  applyFunding(s, 'full')
  applyBusiness(s, [{ side: 'debit', account: '银行存款', amount: 100 }, { side: 'credit', account: '主营业务收入', amount: 100 }], '收入', 1)
  monthEnd(s)
  const profit = +(s.balances['本年利润'] || 0).toFixed(2)
  assert.ok(profit > 90, `测试前提利润应>90，实际 ${profit}`)
  const r1 = declareDividend(s, 1)
  assert.strictEqual(r1.ok, true)
  assert.ok(Math.abs(r1.gross - profit) < 0.01, `比例1应分出全部可分配利润：gross=${r1.gross}, profit=${profit}`)
  assert.ok(Math.abs(sumAccount(s.balances, '利润分配-应付股利') - r1.gross) < 0.01, '借方利润分配应等于含税分红')
  const r2 = declareDividend(s, 0.3)
  assert.strictEqual(r2.ok, false, '可分配利润用完后不得再分红')
  assertBalanceSheet(s, '分红后')

  // 多次按 30% 累计也不得超过可分配利润
  const t = createCompany('listed', 'easy')
  applyFunding(t, 'full')
  applyBusiness(t, [{ side: 'debit', account: '银行存款', amount: 100 }, { side: 'credit', account: '主营业务收入', amount: 100 }], '收入', 1)
  monthEnd(t)
  const p2 = +(t.balances['本年利润'] || 0).toFixed(2)
  let totalGross = 0
  for (let i = 0; i < 25; i++) {
    const r = declareDividend(t, 0.3)
    if (!r.ok) break
    totalGross = +(totalGross + r.gross).toFixed(2)
  }
  assert.ok(totalGross <= p2 + 0.02, `累计分红 ${totalGross} 不得超过可分配利润 ${p2}`)
  assert.ok(totalGross > p2 * 0.9, '正常多次分红应覆盖大部分可分配利润')
  assertBalanceSheet(t, '多次分红后')

  // 公司专属事件 special_dividend 同样受上限约束
  const u = createCompany('listed', 'easy')
  applyFunding(u, 'full')
  applyBusiness(u, [{ side: 'debit', account: '银行存款', amount: 100 }, { side: 'credit', account: '主营业务收入', amount: 100 }], '收入', 1)
  monthEnd(u)
  const p3 = +(u.balances['本年利润'] || 0).toFixed(2)
  const e1 = applyCompanySpecialEvent(u, { action: { type: 'special_dividend', ratio: 1 } })
  assert.strictEqual(e1.success, true)
  assert.ok(Math.abs(sumAccount(u.balances, '利润分配-应付股利') - p3) < 0.01)
  const e2 = applyCompanySpecialEvent(u, { action: { type: 'special_dividend', ratio: 0.3 } })
  assert.strictEqual(e2.success, false, 'special_dividend 也不得超额分红')
  assertBalanceSheet(u, '专属事件分红后')
})

test('STORY 所有 demoEntries 借贷相等', () => {
  let checked = 0
  for (const ch of STORY) {
    for (const step of ch.steps) {
      let opts = step.options
      if (typeof opts === 'function') {
        try { opts = opts(createCompany('shop', 'easy')) } catch { opts = [] }
      }
      if (!Array.isArray(opts)) continue
      for (const o of opts) {
        if (!o.demoEntries) continue
        let d = 0
        let c = 0
        for (const e of o.demoEntries) {
          if (e.side === 'debit') d += e.amount
          else if (e.side === 'credit') c += e.amount
        }
        assert.ok(Math.abs(d - c) < 1e-6, `${ch.title} / ${o.label} 示例分录借贷不平：借 ${d} / 贷 ${c}`)
        checked++
      }
    }
  }
  assert.ok(checked >= 3, `应检查到示例分录，实际 ${checked}`)
})
