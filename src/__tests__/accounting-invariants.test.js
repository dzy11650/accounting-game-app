/**
 * t8 会计不变量回归测试
 * 在 t6 会计修复验收结果之上，用多公司/多难度/多月结路径守护以下不变量：
 *   资产负债表 资产 = 负债 + 权益；利润表分项和 = 净利润 = 本年利润
 *   合同负债 / 预付房租不重复计入；小规模免税与一般人留抵结转
 *   累计分红不超过可分配利润；STORY demoEntries 借贷相等；totalAssets 含无形资产-软件
 * 所有随机路径注入固定 rng（beforeEach 固定 Math.random）。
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

const COMPANIES = ['shop', 'tech', 'factory', 'trade', 'finance', 'listed']
const DIFFS = ['easy', 'hard', 'hardcore']

test('多公司/多难度/两月结账：资产=负债+权益 且 利润表分项和=净利润', () => {
  for (const co of COMPANIES) {
    for (const diff of DIFFS) {
      const s = createCompany(co, diff)
      applyFunding(s, 'part')
      applyTaxType(s, 'general')
      // 第 1 月：采购、销售、成本结转 + 金融公司放贷
      const buy1 = vatOnPurchase(s, 8, false)
      applyBusiness(s, buy1.entries, '采购', 0)
      const sale1 = vatOnSale(s, 12, s.co.revenueAccount)
      applyBusiness(s, sale1.entries, '销售', 0)
      if (s.co.costOfSale) applyBusiness(s, s.co.costOfSale(6), '结转成本', 0)
      if (co === 'finance' && s.co.loanIssue) applyBusiness(s, s.co.loanIssue(10), '发放贷款', 0)
      monthEnd(s)
      settleTax(s, ['smallBenefit'])
      assertBalanceSheet(s, `${co}/${diff} 第1月结账`)
      assertIncomeReconciles(s, `${co}/${diff} 第1月结账`)

      // 第 2 月：继续销售、计提工资、月末结账与报税
      const sale2 = vatOnSale(s, 9, s.co.revenueAccount)
      applyBusiness(s, sale2.entries, '销售2', 1)
      if (s.co.costOfSale) applyBusiness(s, s.co.costOfSale(4.5), '结转成本2', 1)
      applyBusiness(s, [
        { side: 'debit', account: '管理费用-工资', amount: 1 },
        { side: 'credit', account: '应付职工薪酬', amount: 1 },
      ], '工资', 1)
      monthEnd(s)
      settleTax(s, ['smallBenefit'])
      assertBalanceSheet(s, `${co}/${diff} 第2月结账`)
      assertIncomeReconciles(s, `${co}/${diff} 第2月结账`)
    }
  }
})

test('利润表包含营业外收支/信用减值损失/研发费用后仍与净利润勾稽', () => {
  const s = createCompany('tech', 'easy')
  applyFunding(s, 'full')
  applyBusiness(s, [
    { side: 'debit', account: '银行存款', amount: 20 },
    { side: 'credit', account: '主营业务收入', amount: 20 },
  ], '收入', 0)
  applyBusiness(s, [
    { side: 'debit', account: '银行存款', amount: 2 },
    { side: 'credit', account: '营业外收入-补贴', amount: 2 },
  ], '补贴', 0)
  applyBusiness(s, [
    { side: 'debit', account: '营业外支出-罚款', amount: 1 },
    { side: 'credit', account: '银行存款', amount: 1 },
  ], '罚款', 0)
  applyBusiness(s, [
    { side: 'debit', account: '信用减值损失', amount: 0.5 },
    { side: 'credit', account: '坏账准备', amount: 0.5 },
  ], '坏账', 0)
  applyBusiness(s, [
    { side: 'debit', account: '研发费用', amount: 2 },
    { side: 'credit', account: '银行存款', amount: 2 },
  ], '研发', 0)
  monthEnd(s)
  settleTax(s, ['smallBenefit'])
  const items = buildReports(s).income.rows.map((x) => x.item)
  for (const item of ['加：营业外收入', '减：营业外支出', '减：信用减值损失', '减：研发费用']) {
    assert.ok(items.includes(item), `利润表应包含 ${item}`)
  }
  assertBalanceSheet(s, '营业外/减值/研发月结')
  assertIncomeReconciles(s, '营业外/减值/研发月结')
})

test('合同负债：会员费与 SaaS 递延逐月确认，报表不重复计入且金额递减', () => {
  // 奶茶店：会员卡充值 2 万，按月等摊 0.5 万直到清零
  const shop = createCompany('shop', 'easy')
  applyFunding(shop, 'full')
  const mem = applyCompanySpecialEvent(shop, { action: { type: 'special_membership' } })
  assert.equal(mem.success, true)
  for (let m = 1; m <= 4; m++) {
    let row = buildReports(shop).balance.rows.find((x) => x.item === '合同负债')
    assert.ok(Math.abs(row.value - sumAccount(shop.balances, '合同负债')) < 0.01, `会员第${m}月前：报表合同负债不得重复计入`)
    monthEnd(shop)
    const expected = +(2 - 0.5 * m).toFixed(2)
    row = buildReports(shop).balance.rows.find((x) => x.item === '合同负债')
    assert.ok(Math.abs(row.value - Math.max(0, expected)) < 0.02, `会员第${m}月：合同负债应=${Math.max(0, expected)}，实际=${row.value}`)
    assert.ok(Math.abs(row.value - sumAccount(shop.balances, '合同负债')) < 0.01)
    assertBalanceSheet(shop, `会员第${m}月结账`)
    assertIncomeReconciles(shop, `会员第${m}月结账`)
  }

  // 科技公司：SaaS 年费 6 万，按 12 个月每月确认 0.5 万
  const tech = createCompany('tech', 'easy')
  applyFunding(tech, 'full')
  const saas = applyCompanySpecialEvent(tech, { action: { type: 'special_saas', total: 6, months: 12 } })
  assert.equal(saas.success, true)
  const row0 = buildReports(tech).balance.rows.find((x) => x.item === '合同负债')
  assert.strictEqual(row0.value, 6, 'SaaS 预收应全额计入合同负债一次')
  for (let m = 1; m <= 3; m++) {
    monthEnd(tech)
    const expected = +(6 - 0.5 * m).toFixed(2)
    const row = buildReports(tech).balance.rows.find((x) => x.item === '合同负债')
    assert.ok(Math.abs(row.value - expected) < 0.02, `SaaS 第${m}月：合同负债应=${expected}，实际=${row.value}`)
    assert.ok(Math.abs(row.value - sumAccount(tech.balances, '合同负债')) < 0.01)
    assertBalanceSheet(tech, `SaaS 第${m}月结账`)
    assertIncomeReconciles(tech, `SaaS 第${m}月结账`)
  }
})

test('预付房租：预付款只记一次，月末摊销只扣一次', () => {
  const s = createCompany('shop', 'easy', 'milktea')
  applyFunding(s, 'full')
  const costMult = s.diffEcon.costMult
  const grossMonthly = s.co.economics.rent * s.scale * costMult
  const discount = 0.05
  const monthly = +(grossMonthly * (1 - discount)).toFixed(2)
  const prepaid = +(monthly * 3).toFixed(2)
  s.choices.rentMonths = 3
  s.choices.rentDiscount = discount
  applyBusiness(s, [
    { side: 'debit', account: '预付账款-房租', amount: prepaid, desc: '预付房租' },
    { side: 'credit', account: '银行存款', amount: prepaid, desc: '预付房租' },
  ], '预付3个月房租', 0)
  assert.strictEqual(+(s.balances['预付账款-房租'] || 0).toFixed(2), prepaid)
  const beforeLedger = s.ledger.length
  monthEnd(s)
  const amortEntries = s.ledger.slice(beforeLedger).filter((l) => l.desc.includes('摊销预付房租') && l.debit === '管理费用-房租')
  assert.strictEqual(amortEntries.length, 1, '月末应且仅应生成 1 条预付房租摊销分录')
  const remain = +(s.balances['预付账款-房租'] || 0).toFixed(2)
  assert.ok(Math.abs(remain - +(prepaid - monthly).toFixed(2)) <= 0.02, `月末摊销只能扣一次：期望 ${(prepaid - monthly).toFixed(2)}，实际 ${remain}`)
  assertBalanceSheet(s, '预付房租月末')
  assertIncomeReconciles(s, '预付房租月末')
})

test('小规模纳税人：季度≤30万免税销项结平，>30万正常缴税', () => {
  // 免税
  const s = createCompany('shop', 'easy')
  applyFunding(s, 'full')
  applyTaxType(s, 'small')
  const sale = vatOnSale(s, 10, s.co.revenueAccount)
  applyBusiness(s, sale.entries, '卖货10', 0)
  s.quarterRevenue = 30
  const exempt = settleTax(s, ['vatSmall'])
  assert.strictEqual(exempt.vatPayable, 0)
  assert.strictEqual(sumAccount(s.balances, '应交税费-销项'), 0, '免税后销项应结平')
  assert.strictEqual(sumAccount(s.balances, '应交税费-未交增值税'), 0)
  assert.strictEqual(sumAccount(s.balances, '营业外收入-增值税减免'), 0.3)
  monthEnd(s)
  assertBalanceSheet(s, '小规模免税月末')
  assertIncomeReconciles(s, '小规模免税月末')

  // 超过 30 万：不得免税，应缴 0.3 万
  const t = createCompany('shop', 'easy')
  applyFunding(t, 'full')
  applyTaxType(t, 'small')
  const sale2 = vatOnSale(t, 10, t.co.revenueAccount)
  applyBusiness(t, sale2.entries, '卖货10', 0)
  t.quarterRevenue = 31
  const paid = settleTax(t, ['vatSmall'])
  assert.strictEqual(paid.vatPayable, 0.3, '>30 万应正常缴纳增值税')
  assert.strictEqual(sumAccount(t.balances, '营业外收入-增值税减免'), 0)
  assert.strictEqual(sumAccount(t.balances, '应交税费-销项'), 0)
  monthEnd(t)
  assertBalanceSheet(t, '小规模超限月末')
  assertIncomeReconciles(t, '小规模超限月末')
})

test('一般纳税人：进项>销项形成留抵并跨月结转，最终结平', () => {
  const s = createCompany('shop', 'easy')
  applyFunding(s, 'full')
  applyTaxType(s, 'general')
  // 第 1 月：进项 1.3 > 销项 0.65 → 留抵 0.65
  applyBusiness(s, vatOnPurchase(s, 10, false).entries, '采购1', 0)
  applyBusiness(s, vatOnSale(s, 5, s.co.revenueAccount).entries, '卖货1', 0)
  const r1 = settleTax(s, [])
  assert.strictEqual(r1.vatPayable, 0)
  assert.strictEqual(sumAccount(s.balances, '应交税费-销项'), 0, '留抵时应先结平销项')
  assert.strictEqual(sumAccount(s.balances, '应交税费-进项'), -0.65, '剩余进项 0.65 留抵下期')
  assertBalanceSheet(s, '留抵第1月')
  // 第 2 月：留抵 0.65 + 新增进项 0.65 = 1.3，抵销项 1.3 → 不缴税且留抵清零
  applyBusiness(s, vatOnPurchase(s, 5, false).entries, '采购2', 1)
  applyBusiness(s, vatOnSale(s, 10, s.co.revenueAccount).entries, '卖货2', 1)
  const r2 = settleTax(s, [])
  assert.strictEqual(r2.vatPayable, 0)
  assert.strictEqual(sumAccount(s.balances, '应交税费-销项'), 0)
  assert.strictEqual(sumAccount(s.balances, '应交税费-进项'), 0, '留抵应在本期用完')
  assertBalanceSheet(s, '留抵第2月')
  // 第 3 月：无进项，销项 1.3 全额缴税
  applyBusiness(s, vatOnSale(s, 10, s.co.revenueAccount).entries, '卖货3', 2)
  const r3 = settleTax(s, [])
  assert.strictEqual(r3.vatPayable, 1.3)
  assert.strictEqual(sumAccount(s.balances, '应交税费-销项'), 0)
  assert.strictEqual(sumAccount(s.balances, '应交税费-未交增值税'), 0)
  assert.strictEqual(sumAccount(s.balances, '应交税费-进项'), 0)
  monthEnd(s)
  assertBalanceSheet(s, '留抵第3月结账')
  assertIncomeReconciles(s, '留抵第3月结账')
})

test('累计分红上限：多次分红与专属事件分红均不超过可分配利润', () => {
  const s = createCompany('listed', 'easy')
  applyFunding(s, 'full')
  applyBusiness(s, [
    { side: 'debit', account: '银行存款', amount: 100 },
    { side: 'credit', account: '主营业务收入', amount: 100 },
  ], '收入', 0)
  monthEnd(s)
  const profit = +(s.balances['本年利润'] || 0).toFixed(2)
  assert.ok(profit > 90, `测试前提利润应>90，实际 ${profit}`)
  let totalGross = 0
  for (let i = 0; i < 30; i++) {
    const r = declareDividend(s, 0.3)
    if (!r.ok) break
    totalGross = +(totalGross + r.gross).toFixed(2)
  }
  assert.ok(totalGross <= profit + 0.02, `累计分红 ${totalGross} 不得超过可分配利润 ${profit}`)
  assert.ok(totalGross > profit * 0.9, '正常多次分红应覆盖大部分可分配利润')
  const declared = sumAccount(s.balances, '利润分配-应付股利')
  assert.ok(Math.abs(declared - totalGross) < 0.02, `利润分配-应付股利 ${declared} 应等于累计含税分红 ${totalGross}`)
  assert.strictEqual(declareDividend(s, 0.3).ok, false, '分配完后不得再分红')
  assertBalanceSheet(s, '多次分红后')
  assertIncomeReconciles(s, '多次分红后')

  // 公司专属事件 special_dividend 同样封顶
  const t = createCompany('listed', 'easy')
  applyFunding(t, 'full')
  applyBusiness(t, [
    { side: 'debit', account: '银行存款', amount: 100 },
    { side: 'credit', account: '主营业务收入', amount: 100 },
  ], '收入', 0)
  monthEnd(t)
  const p2 = +(t.balances['本年利润'] || 0).toFixed(2)
  const e1 = applyCompanySpecialEvent(t, { action: { type: 'special_dividend', ratio: 1 } })
  assert.strictEqual(e1.success, true)
  assert.ok(Math.abs(sumAccount(t.balances, '利润分配-应付股利') - p2) < 0.02)
  const e2 = applyCompanySpecialEvent(t, { action: { type: 'special_dividend', ratio: 0.3 } })
  assert.strictEqual(e2.success, false, 'special_dividend 不得超额分红')
  assertBalanceSheet(t, '专属事件分红后')
})

test('STORY 所有 demoEntries 借贷相等且科目/金额有效', () => {
  const states = COMPANIES.map((co) => createCompany(co, 'easy'))
  let checked = 0
  let chapters = new Set()
  for (const ch of STORY) {
    for (const step of ch.steps) {
      const optionSets = []
      if (Array.isArray(step.options)) optionSets.push(step.options)
      else if (typeof step.options === 'function') {
        for (const st of states) {
          try {
            const opts = step.options(st)
            if (Array.isArray(opts)) optionSets.push(opts)
          } catch {
            /* 某些剧情选项依赖特定存档字段，跳过该 fixture */
          }
        }
      }
      for (const options of optionSets) {
        for (const o of options) {
          if (!o.demoEntries) continue
          let debit = 0
          let credit = 0
          for (const e of o.demoEntries) {
            assert.ok(e.account && typeof e.account === 'string', `${ch.title} / ${o.label} 分录取科目为空`)
            assert.ok(typeof e.amount === 'number' && e.amount > 0, `${ch.title} / ${o.label} 分录取金额无效`)
            if (e.side === 'debit') debit += e.amount
            else if (e.side === 'credit') credit += e.amount
            else assert.fail(`${ch.title} / ${o.label} 非法借贷方向：${e.side}`)
          }
          assert.ok(
            Math.abs(debit - credit) < 1e-6,
            `${ch.title} / ${o.label} 示例分录借贷不平：借 ${debit} / 贷 ${credit}`,
          )
          checked++
          chapters.add(ch.chapter)
        }
      }
    }
  }
  assert.ok(checked >= 4, `应检查到至少 4 条示例分录，实际 ${checked}`)
  assert.ok(chapters.size >= 1, '应至少覆盖 1 个含示例分录的章节')
})

test('totalAssets 纳入无形资产-软件，且与资产负债表资产合计一致', () => {
  const s = createCompany('tech', 'easy')
  applyFunding(s, 'full')
  const before = totalAssets(s.balances)
  applyBusiness(s, [
    { side: 'debit', account: '无形资产-软件', amount: 10 },
    { side: 'credit', account: '银行存款', amount: 10 },
  ], '研发资本化-软件', 0)
  const after = totalAssets(s.balances)
  assert.ok(Math.abs(before - after) < 0.01, `资本化只是资产内部转换：before=${before}, after=${after}`)
  const r = buildReports(s)
  const row = r.balance.rows.find((x) => x.item.includes('无形资产'))
  assert.ok(row, '资产负债表应包含无形资产行')
  assert.strictEqual(row.value, 10, '无形资产-软件 10 万应计入报表无形资产净值')
  const assetRows = r.balance.rows.filter((x) => x.side === 'asset').reduce((t, x) => t + x.value, 0)
  assert.ok(Math.abs(assetRows - after) < 0.05, `totalAssets=${after} 应与资产合计=${assetRows.toFixed(2)} 一致`)
  assertBalanceSheet(s, '无形资产-软件入账后')
})
