/**
 * t14 独立回归验证：月度经营契约 + 多结局称号 + 错题复盘
 * 跨功能 / 独立回归测试；固定 rng，不修改产品代码。
 * 运行: node --test src/__tests__/gameplay-v2-regression.test.js
 */
import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  rollContract, evaluateContract, summarizeContractHistory,
} from '../lib/contracts.js'
import { ENDINGS, evaluateEnding, getEnding } from '../lib/endings.js'
import {
  extractReviewItems, mergeReviewBook, normalizeReviewBook, REVIEW_BOOK_LIMIT,
} from '../lib/review.js'
import {
  USER_VERSION, USER_STORAGE_KEY, defaultUserState, createDefaultUserState, migrateUserState,
} from '../lib/userState.js'
import { migrate, SAVE_VERSION } from '../lib/save.js'
import {
  createCompany, applyFunding, applyTaxType, applyBusiness, monthEnd,
  vatOnSale, settleErrors, recordVoucher, buildReports,
} from '../lib/engine.js'
import { STORY } from '../data/story.js'

const SRC_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const readSrc = (rel) => readFileSync(resolve(SRC_DIR, rel), 'utf8')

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

function baseSim(overrides = {}) {
  return {
    month: 3,
    difficulty: 'easy',
    scale: 1,
    diffEcon: { costMult: 0.65, marginMult: 1, eventMult: 0.6 },
    co: {
      id: 'shop',
      economics: { rent: 0.3, salary: 0.5, dealSize: 2, margin: 0.45 },
    },
    balances: { 银行存款: 12, 本年利润: 3 },
    cumSales: 20,
    evilCount: 0,
    vouchers: [],
    errors: [],
    history: [{ month: 2, revenue: 10, cash: 12, profit: 3 }],
    ...overrides,
  }
}

const rollAt = (idx, sim) => rollContract(sim, { rng: () => (idx + 0.1) / 5 })
const rollKind = (idx, sim = baseSim()) => rollAt(idx, sim)

function newShop(diff = 'easy', funding = 'full') {
  const s = createCompany('shop', diff)
  applyFunding(s, funding)
  applyTaxType(s, 'small')
  return s
}

function sellAndBook(s, saleAmt, costAmt = 0) {
  const sale = vatOnSale(s, saleAmt, s.co.revenueAccount)
  applyBusiness(s, sale.entries, '销售', s.month)
  if (costAmt > 0) applyBusiness(s, s.co.costOfSale(costAmt), '结转成本', s.month)
}

function assertBalanceSheet(s, label) {
  const r = buildReports(s)
  const asset = r.balance.rows.filter((x) => x.side === 'asset').reduce((a, x) => a + x.value, 0)
  const right = r.balance.rows.filter((x) => x.side !== 'asset').reduce((a, x) => a + x.value, 0)
  assert.ok(
    Math.abs(asset - right) < 0.05,
    `${label}: 资产=${asset.toFixed(2)} 负债+权益=${right.toFixed(2)} gap=${(asset - right).toFixed(2)}`,
  )
}

// ===================== 1. 月度经营契约 =====================

test('契约边界：五种契约刚好达标 / 差一点 / 负利润 / 空 sim', () => {
  // 1) 销售收入：增量刚好达标 vs 差 0.1
  const s = baseSim()
  const sales = rollKind(0, s)
  assert.equal(sales.kind, 'sales')
  assert.equal(evaluateContract(sales, { ...s, cumSales: s.cumSales + sales.target }).achieved, true)
  assert.equal(evaluateContract(sales, { ...s, cumSales: s.cumSales + sales.target }).progress, 100)
  const salesUnder = evaluateContract(sales, { ...s, cumSales: s.cumSales + sales.target - 0.1 })
  assert.equal(salesUnder.achieved, false)
  assert.ok(salesUnder.progress < 100)
  const salesDown = evaluateContract(sales, { ...s, cumSales: s.cumSales - 5 })
  assert.equal(salesDown.achieved, false)
  assert.equal(salesDown.progress, 0)

  // 2) 净利润：增量刚好达标 / 差 0.1 / 转亏 / 负利润基数改善
  const p = baseSim({ balances: { 银行存款: 12, 本年利润: 5 } })
  const profit = rollKind(1, p)
  assert.equal(profit.kind, 'profit')
  assert.equal(evaluateContract(profit, { ...p, balances: { 银行存款: 12, 本年利润: 5 + profit.target } }).achieved, true)
  assert.equal(evaluateContract(profit, { ...p, balances: { 银行存款: 12, 本年利润: 5 + profit.target - 0.1 } }).achieved, false)
  const loss = evaluateContract(profit, { ...p, balances: { 银行存款: 12, 本年利润: 2 } })
  assert.equal(loss.achieved, false)
  assert.equal(loss.progress, 0)
  const negBase = { ...p, balances: { 银行存款: 12, 本年利润: -4 } }
  const profitNeg = rollKind(1, negBase)
  assert.equal(evaluateContract(profitNeg, { ...negBase, balances: { 银行存款: 12, 本年利润: -4 + profitNeg.target } }).achieved, true)
  assert.equal(evaluateContract(profitNeg, { ...negBase, balances: { 银行存款: 12, 本年利润: -8 } }).achieved, false)
  assert.equal(evaluateContract(profitNeg, { ...negBase, balances: { 银行存款: 12, 本年利润: -8 } }).progress, 0)

  // 3) 现金安全线：刚好达标 / 差 0.01 / 负现金
  const cashSim = baseSim({ balances: { 银行存款: 20, 本年利润: 3 } })
  const cash = rollKind(2, cashSim)
  assert.equal(cash.kind, 'cash')
  assert.equal(evaluateContract(cash, { ...cashSim, balances: { 银行存款: cash.target, 本年利润: 3 } }).achieved, true)
  assert.equal(evaluateContract(cash, { ...cashSim, balances: { 银行存款: cash.target - 0.01, 本年利润: 3 } }).achieved, false)
  assert.equal(evaluateContract(cash, { ...cashSim, balances: { 银行存款: -1, 本年利润: 3 } }).achieved, false)
  assert.equal(evaluateContract({ kind: 'cash', target: 0, baseline: {} }, { balances: { 银行存款: 0 } }).achieved, true)

  // 4) 零差错合规：历史遗留不牵连，新增 1 笔错账 / 1 次邪道即失败
  const compSim = baseSim({ vouchers: [{ id: 1, correct: false }], evilCount: 2 })
  const comp = rollKind(3, compSim)
  assert.equal(comp.kind, 'compliance')
  assert.equal(evaluateContract(comp, compSim).achieved, true)
  assert.equal(evaluateContract(comp, { ...compSim, vouchers: [...compSim.vouchers, { id: 2, correct: true }] }).achieved, true)
  const badWrong = evaluateContract(comp, { ...compSim, vouchers: [...compSim.vouchers, { id: 2, correct: false }] })
  assert.equal(badWrong.achieved, false)
  assert.match(badWrong.detail, /新增错账 1 笔/)
  const badEvil = evaluateContract(comp, { ...compSim, evilCount: 3 })
  assert.equal(badEvil.achieved, false)
  assert.match(badEvil.detail, /新增邪道 1 次/)
  // 旧错账被修正（数量下降）不产生负数新增
  assert.equal(evaluateContract(comp, { ...compSim, vouchers: [{ id: 99, correct: true }] }).achieved, true)

  // 5) 营收环比增长：刚好达标 / 差 0.1 / 无上月可比回退
  const gSim = baseSim({ history: [{ month: 2, revenue: 10 }, { month: 3, revenue: 12 }] })
  const growth = rollKind(4, gSim)
  assert.equal(growth.kind, 'growth')
  assert.equal(growth.baseline.prevRevenue, 12)
  assert.ok(growth.target > 12)
  assert.equal(evaluateContract(growth, { ...gSim, history: [...gSim.history, { month: 4, revenue: growth.target }] }).achieved, true)
  assert.equal(evaluateContract(growth, { ...gSim, history: [...gSim.history, { month: 4, revenue: growth.target - 0.1 }] }).achieved, false)
  const noPrev = baseSim({ history: [] })
  const growthNoPrev = rollKind(4, noPrev)
  assert.equal(growthNoPrev.baseline.prevRevenue, 0)
  assert.ok(growthNoPrev.target > 0)
  assert.equal(evaluateContract(growthNoPrev, { ...noPrev, history: [{ month: 1, revenue: growthNoPrev.target }] }).achieved, true)
  assert.equal(rollKind(4, baseSim({ history: [{ month: 2, revenue: 9 }, null, 'bad'] })).baseline.prevRevenue, 9)

  // 空 sim / 残缺 sim / 未知类型：不产生 NaN 或负数
  for (const sim of [{}, null, undefined, { co: null, balances: null, history: [null, 'x'], vouchers: null, diffEcon: null }]) {
    for (let i = 0; i < 5; i++) {
      const c = rollAt(i, sim)
      assert.ok(Number.isFinite(c.target) && c.target >= 0)
      const ev = evaluateContract(c, sim)
      assert.equal(typeof ev.achieved, 'boolean')
      assert.ok(Number.isFinite(ev.progress) && ev.progress >= 0 && ev.progress <= 100)
      assert.equal(typeof ev.detail, 'string')
    }
  }
  assert.equal(evaluateContract({ kind: 'unknown', target: 1 }, baseSim()).achieved, false)
  assert.equal(evaluateContract(null, baseSim()).achieved, false)
})

test('save.migrate 旧档/坏档：契约字段补默认值并保留有效契约数据', () => {
  assert.equal(SAVE_VERSION, 1)
  assert.equal(migrate(null), null)
  assert.doesNotThrow(() => migrate('bad'))

  const legacy = { coId: 'shop', sim: { month: 7, vouchers: [] } }
  const out = migrate(legacy)
  assert.equal(out, legacy)
  assert.equal(out.version, 1)
  assert.deepEqual(out.sim.talents, [])
  assert.deepEqual(out.sim.synergies, [])
  assert.equal(out.sim.rescueLimit, 1)
  assert.equal(out.sim.rescues, 0)
  assert.equal(out.sim.contract, null)
  assert.deepEqual(out.sim.contractHistory, [])
  assert.deepEqual(out.sim.contractStats, { done: 0, total: 0 })

  const bad = migrate({
    sim: {
      contract: [],
      contractHistory: { bad: true },
      contractStats: { done: Infinity, total: -Infinity },
    },
  })
  assert.equal(bad.sim.contract, null)
  assert.deepEqual(bad.sim.contractHistory, [])
  assert.deepEqual(bad.sim.contractStats, { done: 0, total: 0 })

  const active = { id: 'contract_sales_m2', kind: 'sales', status: 'active', target: 3, baseline: { cumSales: 1 }, reward: { coins: 30 } }
  const kept = migrate({
    sim: {
      contract: active,
      contractHistory: [{ status: 'achieved' }, { status: 'failed' }],
      contractStats: { done: 1, total: 2 },
    },
  })
  assert.deepEqual(kept.sim.contract, active)
  assert.equal(kept.sim.contractHistory.length, 2)
  assert.deepEqual(kept.sim.contractStats, { done: 1, total: 2 })

  const noSim = migrate({ coId: 'shop' })
  assert.equal(noSim.sim, undefined)
})

test('真实引擎流程：createCompany→applyFunding→applyTaxType→销售/费用→monthEnd→evaluateContract 增量口径正确', () => {
  // sales：差一点 / 刚好达标
  {
    const s = newShop()
    s.month = 6
    const c = rollAt(0, s)
    assert.equal(c.kind, 'sales')
    assert.equal(c.baseline.cumSales, 0)
    const before = s.cumSales
    sellAndBook(s, c.target - 0.1, 0)
    monthEnd(s)
    const delta = +(s.cumSales - before).toFixed(2)
    assert.equal(delta, +(c.target - 0.1).toFixed(2))
    assert.equal(evaluateContract(c, s).achieved, false)
  }
  {
    const s = newShop()
    s.month = 6
    const c = rollAt(0, s)
    sellAndBook(s, c.target, 0)
    monthEnd(s)
    const ev = evaluateContract(c, s)
    assert.equal(ev.achieved, true)
    assert.equal(ev.progress, 100)
    assert.match(ev.detail, /本月新增销售收入/)
    assertBalanceSheet(s, 'sales 契约达成')
  }

  // profit：真实销售收入 + 管理费用，按月初 baseline 增量；亏损月不达标
  {
    const s = newShop()
    s.month = 6
    const c = rollAt(1, s)
    assert.equal(c.kind, 'profit')
    const baseProfit = s.balances['本年利润']
    applyBusiness(s, [
      { side: 'debit', account: '管理费用-办公费', amount: 0.5 },
      { side: 'credit', account: '银行存款', amount: 0.5 },
    ], '办公费', s.month)
    sellAndBook(s, c.target + 5, 1)
    monthEnd(s)
    const delta = +(s.balances['本年利润'] - baseProfit).toFixed(2)
    assert.ok(delta >= c.target, `delta=${delta} target=${c.target}`)
    const ev = evaluateContract(c, s)
    assert.equal(ev.achieved, true)
    assert.match(ev.detail, /本月新增净利润/)
    assertBalanceSheet(s, 'profit 契约达成')
  }
  {
    const s = newShop()
    s.month = 6
    const c = rollAt(1, s)
    applyBusiness(s, [
      { side: 'debit', account: '管理费用-办公费', amount: 2 },
      { side: 'credit', account: '银行存款', amount: 2 },
    ], '费用导致亏损', s.month)
    monthEnd(s)
    assert.ok(s.balances['本年利润'] < 0)
    const ev = evaluateContract(c, s)
    assert.equal(ev.achieved, false)
    assert.equal(ev.progress, 0)
  }

  // cash：真实费用压低月末现金，刚好安全线 / 差 0.01
  {
    const s = newShop()
    s.month = 6
    const c = rollAt(2, s)
    assert.equal(c.kind, 'cash')
    const spend = +(s.balances['银行存款'] - c.target).toFixed(2)
    assert.ok(spend > 0)
    applyBusiness(s, [
      { side: 'debit', account: '管理费用-办公费', amount: spend },
      { side: 'credit', account: '银行存款', amount: spend },
    ], '费用', s.month)
    monthEnd(s)
    assert.equal(+s.balances['银行存款'].toFixed(2), c.target)
    assert.equal(evaluateContract(c, s).achieved, true)
  }
  {
    const s = newShop()
    s.month = 6
    const c = rollAt(2, s)
    const spend = +(s.balances['银行存款'] - c.target + 0.01).toFixed(2)
    applyBusiness(s, [
      { side: 'debit', account: '管理费用-办公费', amount: spend },
      { side: 'credit', account: '银行存款', amount: spend },
    ], '费用', s.month)
    monthEnd(s)
    assert.equal(evaluateContract(c, s).achieved, false)
  }

  // growth：上月真实 history.revenue 作为 baseline，次月真实营收达标 / 差 0.1
  {
    const s = newShop()
    sellAndBook(s, 8, 2.5)
    monthEnd(s)
    const c = rollAt(4, s)
    assert.equal(c.kind, 'growth')
    assert.equal(c.baseline.prevRevenue, 8)
    sellAndBook(s, c.target, 1)
    monthEnd(s)
    const ev = evaluateContract(c, s)
    assert.equal(ev.achieved, true)
    assert.equal(ev.progress, 100)
    assertBalanceSheet(s, 'growth 契约达成')
  }
  {
    const s = newShop()
    sellAndBook(s, 8, 2.5)
    monthEnd(s)
    const c = rollAt(4, s)
    sellAndBook(s, c.target - 0.1, 0)
    monthEnd(s)
    assert.equal(evaluateContract(c, s).achieved, false)
  }

  // compliance：正常经营达成；hard 模式新增 1 笔错账 / 新增邪道失败
  {
    const s = newShop()
    s.month = 6
    const c = rollAt(3, s)
    assert.equal(c.kind, 'compliance')
    sellAndBook(s, 5, 2)
    recordVoucher(s, {
      desc: '支付办公费',
      actual: [
        { side: 'debit', account: '管理费用-办公费', amount: 1 },
        { side: 'credit', account: '银行存款', amount: 1 },
      ],
      expected: [
        { side: 'debit', account: '管理费用-办公费', amount: 1 },
        { side: 'credit', account: '银行存款', amount: 1 },
      ],
      month: s.month,
    })
    monthEnd(s)
    assert.deepEqual(settleErrors(s).tasks, [])
    assert.equal(evaluateContract(c, s).achieved, true)
  }
  {
    const s = newShop('hard')
    s.month = 6
    const c = rollAt(3, s)
    recordVoucher(s, {
      desc: '支付房租',
      actual: [
        { side: 'debit', account: '管理费用-办公费', amount: 1 },
        { side: 'credit', account: '银行存款', amount: 1 },
      ],
      expected: [
        { side: 'debit', account: '管理费用-房租', amount: 1 },
        { side: 'credit', account: '银行存款', amount: 1 },
      ],
      month: s.month,
    })
    monthEnd(s)
    const settle = settleErrors(s)
    assert.ok(settle.tasks.length === 1)
    const ev = evaluateContract(c, s)
    assert.equal(ev.achieved, false)
    assert.match(ev.detail, /新增错账 1 笔/)
  }
  {
    const s = newShop()
    s.month = 6
    const c = rollAt(3, s)
    s.evilCount = 1
    monthEnd(s)
    const ev = evaluateContract(c, s)
    assert.equal(ev.achieved, false)
    assert.match(ev.detail, /新增邪道 1 次/)
  }
})

test('契约判定纯函数：不改公司账簿，奖励仅个人成长，资产=负债+权益不受影响', () => {
  const s = newShop()
  s.month = 6
  const c = rollAt(0, s)
  sellAndBook(s, c.target, 0)
  monthEnd(s)
  const before = {
    ledger: s.ledger.length,
    balances: { ...s.balances },
    cumSales: s.cumSales,
    history: s.history.length,
  }
  const contractBefore = { ...c }
  const ev = evaluateContract(c, s)
  assert.equal(ev.achieved, true)
  assert.equal(s.ledger.length, before.ledger)
  assert.deepEqual(s.balances, before.balances)
  assert.equal(s.cumSales, before.cumSales)
  assert.equal(s.history.length, before.history)
  assert.deepEqual(c, contractBefore)
  assertBalanceSheet(s, '契约判定前后')

  const doMonthEndBlock = readSrc('pages/Game.jsx')
  const rewardBlock = doMonthEndBlock.slice(
    doMonthEndBlock.indexOf('if (ev.achieved)'),
    doMonthEndBlock.indexOf('} else {', doMonthEndBlock.indexOf('if (ev.achieved)')),
  )
  assert.ok(rewardBlock.includes("dispatch({ type: 'ADD_COINS', amount: reward.coins })"))
  assert.ok(rewardBlock.includes("dispatch({ type: 'ADD_EXP', amount: reward.exp })"))
  assert.ok(rewardBlock.includes("dispatch({ type: 'ADD_META_XP', amount: reward.metaXp })"))
  assert.equal(/applyBusiness|\.balances\[/.test(rewardBlock), false, '契约奖励不应写公司账簿')
})

test('Game.jsx 前 1-6 章不 roll/不判定/不显示契约，resume 为旧档补发契约', () => {
  assert.equal(STORY.length, 7)
  for (let i = 0; i < 6; i++) assert.notEqual(STORY[i].id, 'continuing')
  assert.equal(STORY[6].id, 'continuing')

  const src = readSrc('pages/Game.jsx')
  assert.equal((src.match(/rollContract\(/g) || []).length, 2)
  assert.equal((src.match(/evaluateContract\(/g) || []).length, 1)
  assert.ok(/if \(chapter\.id === 'continuing'\) \{[\s\S]*?s\.contract = rollContract\(s\)/.test(src))
  assert.ok(/if \(chapter\.id === 'continuing' && s\.contract\) \{[\s\S]*?evaluateContract\(s\.contract, s\)/.test(src))
  assert.ok(/chapter\?\.id === 'continuing' && sim && <ContractCard sim=\{sim\}/.test(src))

  const monthEndBlock = src.slice(src.indexOf('const doMonthEnd'), src.indexOf('const submitAdjust'))
  const idxMonthEnd = monthEndBlock.indexOf('monthEnd(s)')
  const idxSettle = monthEndBlock.indexOf('settleErrors(s)')
  const idxEval = monthEndBlock.indexOf('evaluateContract(s.contract, s)')
  assert.ok(idxMonthEnd > -1 && idxSettle > idxMonthEnd && idxEval > idxSettle)
  assert.ok(monthEndBlock.includes("status: ev.achieved ? 'achieved' : 'failed'"))
  assert.ok(monthEndBlock.includes('summarizeContractHistory(s.contractHistory)'))
  assert.ok(monthEndBlock.includes('s.contractStats = { done: summary.done, total: summary.total }'))
  assert.ok(monthEndBlock.includes('s.contractHistory.push(record)'))
  assert.ok(monthEndBlock.includes('const ev = evaluateContract(s.contract, s)'))

  const resumeBlock = src.slice(src.indexOf('const resume ='), src.indexOf('setSim(s); setCoId(save.coId)'))
  assert.ok(resumeBlock.includes("STORY[cIdx]?.id === 'continuing'"))
  assert.ok(resumeBlock.includes('s.contractHistory'))
  assert.ok(resumeBlock.includes('s.contractStats'))
  assert.ok(/if \(!s\.contract && !save\.ended && \(save\.stepIdx \|\| 0\) > 0\) \{[\s\S]*?s\.contract = rollContract\(s\)[\s\S]*?persist\(/.test(resumeBlock))
})

test('契约奖励数值与 ContractCard 展示一致（5 类奖励逐项核对）', () => {
  const s = baseSim()
  const expected = [
    ['sales', 30, 20, 15],
    ['profit', 35, 25, 20],
    ['cash', 25, 20, 15],
    ['compliance', 40, 25, 20],
    ['growth', 35, 25, 20],
  ]
  expected.forEach(([kind, coins, exp, metaXp], idx) => {
    const c = rollKind(idx, s)
    assert.equal(c.kind, kind)
    assert.equal(c.reward.coins, coins)
    assert.equal(c.reward.exp, exp)
    assert.equal(c.reward.metaXp, metaXp)
    assert.equal(c.reward.label, `金币 +${coins} · 经验 +${exp} · 局外经验 +${metaXp}`)
  })
  const card = readSrc('components/GamePlay/ContractCard.jsx')
  assert.ok(card.includes('金币 +${reward.coins || 0} · 经验 +${reward.exp || 0} · 局外经验 +${reward.metaXp || 0}'))
  assert.ok(card.includes('fmtReward(c.reward)'))
  const game = readSrc('pages/Game.jsx')
  assert.ok(game.includes("dispatch({ type: 'ADD_COINS', amount: reward.coins })"))
  assert.ok(game.includes("dispatch({ type: 'ADD_EXP', amount: reward.exp })"))
  assert.ok(game.includes("dispatch({ type: 'ADD_META_XP', amount: reward.metaXp })"))
})

// ===================== 2. 多结局称号 + 错题复盘 =====================

const eBaseSim = { difficulty: 'normal', evilCount: 0, month: 3, vouchers: [], errors: [] }
const eBaseResult = {
  ok: true, stars: 1, profit: 10, cash: 10,
  scores: { profit: 50, cash: 50, risk: 80, compliance: 70 },
}
const simW = (over = {}) => ({ ...eBaseSim, ...over })
const resW = (over = {}) => ({
  ...eBaseResult,
  ...over,
  scores: { ...eBaseResult.scores, ...(over.scores || {}) },
})

test('ENDINGS 11 个结局逐一定义完整且逐个可触达', () => {
  assert.equal(ENDINGS.length, 11)
  const cases = [
    ['bankrupt', { ok: false, stars: 0, profit: -50, cash: -10 }, simW()],
    ['zeroErrorMaster', resW(), simW({ difficulty: 'hardcore', vouchers: [{ correct: true }] })],
    ['integrityModel', resW({ profit: 20, cash: 20, scores: { compliance: 100 } }), simW({ month: 12 })],
    ['contractMaster', resW({ scores: { compliance: 60 } }), simW({ evilCount: 1, contractStats: { done: 2, total: 2 } })],
    ['capitalTycoon', resW({ profit: 600, cash: 50 }), simW()],
    ['cashKing', resW({ profit: 50, cash: 200 }), simW()],
    ['complianceModel', resW({ scores: { compliance: 90 } }), simW()],
    ['steadyOwner', resW({ stars: 2, scores: { risk: 75 } }), simW()],
    ['adventurePioneer', resW({ scores: { profit: 90, risk: 50 } }), simW()],
    ['comebackKing', resW({ stars: 0, profit: -30, cash: 5, scores: { profit: 0 } }), simW()],
    ['juniorApprentice', resW(), simW()],
  ]
  const reached = new Set()
  for (const [id, result, sim] of cases) {
    const ending = evaluateEnding(result, sim)
    assert.equal(ending.id, id)
    const def = getEnding(id)
    assert.equal(ending, def)
    assert.ok(ending.name && ending.emoji && ending.desc && ending.rarity)
    reached.add(id)
  }
  for (const e of ENDINGS) assert.ok(reached.has(e.id), `结局 ${e.id} 未触达`)
})

test('结局边界：失败无 scores / cash<0 / hardcore 零差错 vs 有错账', () => {
  assert.equal(evaluateEnding({ ok: true, failed: true, cash: 100 }, simW()).id, 'bankrupt')
  assert.equal(evaluateEnding({ ok: false, stars: 0, profit: -1, cash: 1 }, simW()).id, 'bankrupt')
  assert.equal(evaluateEnding({ ok: true, cash: -0.01 }, simW()).id, 'bankrupt')
  assert.equal(evaluateEnding({ ok: false }, undefined).id, 'bankrupt')
  assert.equal(evaluateEnding(null, null).id, 'juniorApprentice')

  const clean = simW({ difficulty: 'hardcore', vouchers: [{ correct: true }], errors: [] })
  assert.equal(evaluateEnding(resW(), clean).id, 'zeroErrorMaster')
  // 没有凭证（例如全自动业务）不算零差错
  assert.notEqual(evaluateEnding(resW(), simW({ difficulty: 'hardcore', vouchers: [], errors: [] })).id, 'zeroErrorMaster')
  // 错账凭证或 errors 列表非空均破坏零差错
  assert.notEqual(evaluateEnding(resW(), simW({ difficulty: 'hardcore', vouchers: [{ correct: false }], errors: [] })).id, 'zeroErrorMaster')
  assert.notEqual(evaluateEnding(resW(), simW({ difficulty: 'hardcore', vouchers: [{ correct: true }], errors: [1] })).id, 'zeroErrorMaster')
  // 非硬核模式不触发
  assert.notEqual(evaluateEnding(resW(), simW({ difficulty: 'hard', vouchers: [{ correct: true }] })).id, 'zeroErrorMaster')
  // 破产优先于硬核零差错
  assert.equal(evaluateEnding({ ok: false, profit: 10, cash: 10 }, clean).id, 'bankrupt')
  assert.equal(evaluateEnding(resW({ cash: -1 }), clean).id, 'bankrupt')
})

test('结局边界：evilCount / 诚信楷模满一年 / 契约大师统计来源与优先级', () => {
  const good = resW({ profit: 30, cash: 30, scores: { compliance: 100 } })
  assert.equal(evaluateEnding(good, simW({ month: 12 })).id, 'integrityModel')
  assert.equal(evaluateEnding(good, simW({ month: 11 })).id, 'complianceModel')
  assert.notEqual(evaluateEnding(good, simW({ month: 12, evilCount: 1 })).id, 'integrityModel')
  assert.notEqual(evaluateEnding(good, simW({ month: 12, evilCount: 1 })).id, 'complianceModel')
  // 利润必须 > 0
  assert.equal(evaluateEnding(resW({ profit: 0, cash: 30, scores: { compliance: 100 } }), simW({ month: 12 })).id, 'complianceModel')
  // 合规得分边界 / 超过 100 截断
  assert.notEqual(evaluateEnding(resW({ scores: { compliance: 99.99 } }), simW({ month: 12 })).id, 'integrityModel')
  assert.equal(evaluateEnding(resW({ profit: 30, cash: 30, scores: { compliance: 150 } }), simW({ month: 12 })).id, 'integrityModel')
  // 契约未全部达成不触发诚信；无契约或全部达成可触发
  assert.equal(evaluateEnding(good, simW({ month: 12, contractStats: { done: 1, total: 2 } })).id, 'complianceModel')
  assert.equal(evaluateEnding(good, simW({ month: 12, contractStats: { done: 0, total: 0 } })).id, 'integrityModel')
  assert.equal(evaluateEnding(good, simW({ month: 12, contractHistory: [{ status: 'achieved' }, { achieved: true }] })).id, 'integrityModel')
  assert.equal(evaluateEnding(good, simW({ month: 12, contractHistory: [{ status: 'achieved' }, { status: 'failed' }] })).id, 'complianceModel')

  // 契约大师：依赖 result.contractStats 或 sim.contractHistory，至少 2 张全部达成
  const lowComp = resW({ scores: { compliance: 60 } })
  assert.equal(evaluateEnding(lowComp, simW({ evilCount: 1, contractStats: { done: 2, total: 2 } })).id, 'contractMaster')
  assert.notEqual(evaluateEnding(lowComp, simW({ evilCount: 1, contractStats: { done: 1, total: 2 } })).id, 'contractMaster')
  assert.notEqual(evaluateEnding(lowComp, simW({ evilCount: 1, contractStats: { done: 1, total: 1 } })).id, 'contractMaster')
  assert.equal(evaluateEnding(lowComp, simW({ evilCount: 1, contractHistory: [{ status: 'achieved' }, { status: 'done' }] })).id, 'contractMaster')
  assert.notEqual(evaluateEnding(lowComp, simW({ evilCount: 1, contractHistory: [{ status: 'achieved' }, { status: 'failed' }] })).id, 'contractMaster')
  // result.contractStats 优先于 sim.contractHistory
  assert.notEqual(evaluateEnding({ ...lowComp, contractStats: { done: 1, total: 2 } }, simW({ evilCount: 1, contractHistory: [{ status: 'achieved' }, { status: 'achieved' }] })).id, 'contractMaster')
  assert.equal(evaluateEnding({ ...lowComp, contractStats: { done: 3, total: 3 } }, simW({ evilCount: 1 })).id, 'contractMaster')
  // 优先级：零差错 > 诚信 > 契约大师
  assert.equal(evaluateEnding(good, simW({ month: 12, contractStats: { done: 2, total: 2 } })).id, 'integrityModel')
  assert.equal(
    evaluateEnding(good, simW({ month: 12, difficulty: 'hardcore', vouchers: [{ correct: true }], contractStats: { done: 2, total: 2 } })).id,
    'zeroErrorMaster',
  )
})

test('结局极端 profit / cash 与优先级边界', () => {
  assert.equal(evaluateEnding(resW({ profit: 500, cash: 50 }), simW()).id, 'capitalTycoon')
  assert.equal(evaluateEnding(resW({ profit: 499.99, cash: 1000 }), simW()).id, 'cashKing')
  assert.equal(evaluateEnding(resW({ profit: 1e9, cash: 1e9 }), simW()).id, 'capitalTycoon')
  assert.equal(evaluateEnding(resW({ profit: 100, cash: 100 }), simW()).id, 'cashKing')
  assert.notEqual(evaluateEnding(resW({ profit: 200, cash: 150 }), simW()).id, 'cashKing')
  assert.notEqual(evaluateEnding(resW({ profit: 10, cash: 99.99 }), simW()).id, 'cashKing')
  assert.equal(evaluateEnding(resW({ profit: 600, cash: 900 }), simW()).id, 'capitalTycoon')
  // 亏损但现金充裕：现金为王优先于逆风翻盘
  assert.equal(evaluateEnding(resW({ profit: -20, cash: 150 }), simW()).id, 'cashKing')
  // 高合规但现金达标：现金为王优先于合规标兵
  assert.equal(evaluateEnding(resW({ profit: 0, cash: 100, scores: { compliance: 95 } }), simW()).id, 'cashKing')
  // 非法 / 极端分数安全处理
  assert.doesNotThrow(() => evaluateEnding(resW({ scores: { compliance: NaN, profit: Infinity } }), simW({ evilCount: -1, month: NaN })))
  assert.equal(evaluateEnding(resW({ scores: { compliance: 90 } }), simW({ evilCount: -1 })).id, 'complianceModel')
})

const wrongVoucher = (over = {}) => ({
  id: 1,
  month: 2,
  desc: '支付办公费',
  actual: [
    { side: 'debit', account: '管理费用-办公费', amount: 5 },
    { side: 'credit', account: '银行存款', amount: 5 },
  ],
  expected: [
    { side: 'debit', account: '管理费用-办公费', amount: 5 },
    { side: 'credit', account: '银行存款', amount: 5 },
  ],
  correct: true,
  ...over,
})

test('extractReviewItems：无错账 / 多错账 / actual 与 expected 缺失 / adjustDone 与 pardoned', () => {
  assert.deepEqual(extractReviewItems({ vouchers: [] }), [])
  assert.deepEqual(extractReviewItems({ vouchers: [wrongVoucher()] }), [])
  assert.deepEqual(extractReviewItems(null), [])
  assert.deepEqual(extractReviewItems({}), [])

  const missing = extractReviewItems({ vouchers: [{ id: 2, month: 1, desc: '缺少分录', correct: false }] })
  assert.equal(missing.length, 1)
  assert.deepEqual(missing[0].wrong, [])
  assert.deepEqual(missing[0].correct, [])
  assert.equal(missing[0].adjusted, false)
  assert.equal(missing[0].pardoned, false)
  assert.ok(missing[0].tip.includes('分录笔数'))

  const expectedMissing = extractReviewItems({
    vouchers: [{ id: 3, month: 2, desc: '缺正确分录', correct: false, actual: [{ side: 'debit', account: '管理费用', amount: 1 }] }],
  })[0]
  assert.deepEqual(expectedMissing.correct, [])
  assert.ok(expectedMissing.tip.includes('分录笔数'))

  const bothFlags = extractReviewItems({
    vouchers: [{ id: 4, month: 2, desc: '双标记', correct: false, adjustDone: true, pardoned: true }],
  })[0]
  assert.equal(bothFlags.adjusted, true)
  assert.equal(bothFlags.pardoned, true)
  assert.ok(bothFlags.tip.includes('已补做调整分录'))
  assert.equal(bothFlags.tip.includes('核销'), false)

  const wrongA = wrongVoucher({ id: 10, desc: '业务A', correct: false })
  const wrongB = wrongVoucher({ id: 11, desc: '业务B', correct: false })
  const many = extractReviewItems({ vouchers: [wrongA, wrongVoucher({ id: 12, correct: true }), wrongB] })
  assert.equal(many.length, 2)
  assert.deepEqual(many.map((x) => x.desc), ['业务A', '业务B'])
  assert.deepEqual(many[0].wrong, wrongA.actual)
  assert.deepEqual(many[0].correct, wrongA.expected)
})

test('错题 key 稳定去重与 mergeReviewBook 上限 100 / incoming 在前覆盖 / 不改入参', () => {
  assert.equal(REVIEW_BOOK_LIMIT, 100)
  const v = wrongVoucher({
    id: 7, month: 3, desc: '支付房租', correct: false,
    actual: [{ side: 'debit', account: '管理费用-办公费', amount: 8 }],
    expected: [{ side: 'debit', account: '管理费用-房租', amount: 8 }],
  })
  const a = extractReviewItems({ vouchers: [v] })[0]
  const b = extractReviewItems({ vouchers: [{ ...v }] })[0]
  assert.equal(a.key, b.key)
  // 缺少 id 时 key 使用索引，不误合并两条不同凭证
  const noId = extractReviewItems({ vouchers: [{ ...v, id: undefined }, { ...v, id: undefined }] })
  assert.equal(noId.length, 2)
  assert.notEqual(noId[0].key, noId[1].key)

  const existing = [{ ...a, key: 'same', desc: '旧', adjusted: false }]
  const incoming = [{ ...a, key: 'same', desc: '新', adjusted: true }]
  const existingSnapshot = JSON.stringify(existing)
  const incomingSnapshot = JSON.stringify(incoming)
  const merged = mergeReviewBook(existing, incoming)
  assert.equal(merged.length, 1)
  assert.equal(merged[0].desc, '新')
  assert.equal(merged[0].adjusted, true)
  assert.equal(JSON.stringify(existing), existingSnapshot)
  assert.equal(JSON.stringify(incoming), incomingSnapshot)

  const incoming2 = [{ ...a, key: 'n1' }, { ...a, key: 'n2' }, { ...a, key: 'n1', desc: '覆盖' }]
  const existing2 = [{ ...a, key: 'n2', desc: '旧n2' }, { ...a, key: 'e1' }]
  const m2 = mergeReviewBook(existing2, incoming2)
  assert.deepEqual(m2.map((x) => x.key), ['n1', 'n2', 'e1'])
  assert.equal(m2[0].desc, '覆盖')

  const manyExisting = Array.from({ length: 80 }, (_, i) => ({ key: 'e' + i, month: 1, desc: 'e' + i, wrong: [], correct: [] }))
  const manyIncoming = Array.from({ length: 30 }, (_, i) => ({ key: 'n' + i, month: 1, desc: 'n' + i, wrong: [], correct: [] }))
  const capped = mergeReviewBook(manyExisting, manyIncoming)
  assert.equal(capped.length, 100)
  assert.equal(capped[0].key, 'n0')
  assert.equal(capped[29].key, 'n29')
  assert.equal(capped[99].key, 'e69')
  assert.equal(mergeReviewBook(manyExisting, manyIncoming, { limit: 0 }).length, 100)

  const normalized = normalizeReviewBook([...incoming2, ...existing2])
  assert.equal(normalized.length, 3)
  assert.equal(normalized[0].key, 'n1')
  assert.equal(normalized[0].desc, '覆盖')

  // 非法条目过滤与字段清洗
  const dirty = normalizeReviewBook([
    null, 7, 'x',
    { key: 'k1', month: 'bad', desc: 9, wrong: 'bad', correct: [null, { side: 'debit', account: '银行存款', amount: 1 }], adjusted: 'yes', pardoned: 1, tip: '' },
    { key: 'k2', desc: '另一条' },
  ])
  assert.equal(dirty.length, 2)
  assert.equal(dirty[1].key, 'k2')
  assert.equal(dirty[0].month, 0)
  assert.equal(dirty[0].desc, '')
  assert.deepEqual(dirty[0].wrong, [])
  assert.equal(dirty[0].correct.length, 1)
  assert.equal(dirty[0].adjusted, false)
  assert.equal(dirty[0].pardoned, false)
  assert.ok(dirty[0].tip.length > 0)
})

test('错题复盘与引擎凭证联动：recordVoucher 错账可提取，key 跨核销稳定', () => {
  const s = newShop()
  const actual = [
    { side: 'debit', account: '管理费用-办公费', amount: 1 },
    { side: 'credit', account: '银行存款', amount: 1 },
  ]
  const expected = [
    { side: 'debit', account: '管理费用-房租', amount: 1 },
    { side: 'credit', account: '银行存款', amount: 1 },
  ]
  recordVoucher(s, { desc: '支付房租', actual, expected, month: s.month })
  const items = extractReviewItems(s)
  assert.equal(items.length, 1)
  assert.deepEqual(items[0].wrong, actual)
  assert.deepEqual(items[0].correct, expected)
  assert.equal(items[0].adjusted, false)
  assert.equal(items[0].pardoned, false)
  monthEnd(s)
  settleErrors(s)
  const after = extractReviewItems(s)
  assert.equal(after.length, 1)
  assert.equal(after[0].pardoned, true)
  assert.equal(after[0].key, items[0].key)
})

// ===================== 3. 用户档案 v3 迁移 =====================

test('userState v1/v2→v3：保留旧字段、清洗非法值、补全称号与错题本', () => {
  assert.equal(USER_VERSION, 3)
  assert.equal(USER_STORAGE_KEY, 'accounting_game_user_v1')

  const v1 = {
    version: 1,
    name: '老档', avatar: '🐢', coins: 50, exp: 120, level: 2, tier: 'senior',
    completedLevels: ['ch1'], badges: ['boss'], gameBestProfit: 88, companiesRun: ['shop'],
    runHistory: [{ coId: 'shop', profit: 10 }],
    metaUnlockedTalents: ['t1'], metaXp: 600, metaLevel: 2,
    detective: { totalGames: 2, totalScores: 150, bestScore: 80, streak: 1, badges: ['detective_first'], lastPlayed: '2026-01-01' },
  }
  const m1 = migrateUserState(v1)
  assert.equal(m1.version, 3)
  assert.equal(m1.name, '老档')
  assert.equal(m1.avatar, '🐢')
  assert.equal(m1.coins, 50)
  assert.equal(m1.exp, 120)
  assert.equal(m1.level, 2)
  assert.equal(m1.tier, 'senior')
  assert.deepEqual(m1.completedLevels, ['ch1'])
  assert.deepEqual(m1.badges, ['boss'])
  assert.equal(m1.gameBestProfit, 88)
  assert.deepEqual(m1.companiesRun, ['shop'])
  assert.deepEqual(m1.runHistory, [{ coId: 'shop', profit: 10 }])
  assert.deepEqual(m1.metaUnlockedTalents, ['t1'])
  assert.equal(m1.metaXp, 600)
  assert.equal(m1.metaLevel, 2)
  assert.equal(m1.detective.totalGames, 2)
  assert.equal(m1.detective.bestScore, 80)
  assert.deepEqual(m1.endingTitles, [])
  assert.deepEqual(m1.reviewBook, [])

  const v2 = {
    version: 2,
    name: '', avatar: '', coins: 'bad', exp: 250, tier: 'unknown',
    badges: ['boss', 1, null],
    endingTitles: ['cashKing', 'cashKing', 3, 'bankrupt', null],
    reviewBook: [
      { key: 'k1', month: 2, desc: 'x', wrong: [{ side: 'debit', account: 'a', amount: 1 }], correct: [] },
      { key: 'k1', month: 2, desc: 'y' },
      { key: 'k2', month: NaN, desc: 7, wrong: 'bad' },
    ],
    detective: { totalGames: 'x', totalScores: NaN, bestScore: Infinity, streak: 'bad', badges: ['d', 4], lastPlayed: 123 },
    metaXp: 1200,
  }
  const m2 = migrateUserState(JSON.stringify(v2))
  assert.equal(m2.version, 3)
  assert.equal(m2.name, '小会计')
  assert.equal(m2.avatar, '🐱')
  assert.equal(m2.coins, 0)
  assert.equal(m2.exp, 250)
  assert.equal(m2.level, Math.floor(250 / 100) + 1)
  assert.equal(m2.tier, 'primary')
  assert.deepEqual(m2.badges, ['boss'])
  assert.deepEqual(m2.endingTitles, ['cashKing', 'bankrupt'])
  assert.equal(m2.reviewBook.length, 2)
  assert.deepEqual(m2.reviewBook.map((x) => x.key), ['k1', 'k2'])
  assert.equal(m2.reviewBook[1].month, 0)
  assert.equal(m2.reviewBook[1].desc, '')
  assert.deepEqual(m2.reviewBook[1].wrong, [])
  assert.deepEqual(m2.reviewBook[1].correct, [])
  assert.equal(m2.detective.totalGames, 0)
  assert.equal(m2.detective.totalScores, 0)
  assert.equal(m2.detective.bestScore, 0)
  assert.equal(m2.detective.streak, 0)
  assert.deepEqual(m2.detective.badges, ['d'])
  assert.equal(m2.detective.lastPlayed, null)
  assert.equal(m2.metaXp, 1200)
  assert.equal(m2.metaLevel, Math.floor(1200 / 500) + 1)

  assert.equal(migrateUserState('{bad json'), null)
  assert.equal(migrateUserState(null), null)
  assert.equal(migrateUserState([]), null)
  assert.equal(migrateUserState(42), null)
})

test('默认档案与迁移结果不共享引用（v3 新字段独立）', () => {
  assert.deepEqual(defaultUserState.endingTitles, [])
  assert.deepEqual(defaultUserState.reviewBook, [])
  const a = createDefaultUserState()
  const b = createDefaultUserState()
  assert.notEqual(a, b)
  assert.notEqual(a.endingTitles, b.endingTitles)
  assert.notEqual(a.reviewBook, b.reviewBook)
  assert.notEqual(a.detective, b.detective)
  a.endingTitles.push('bankrupt')
  a.reviewBook.push({ key: 'x' })
  a.detective.badges.push('y')
  a.badges.push('z')
  assert.deepEqual(b.endingTitles, [])
  assert.deepEqual(b.reviewBook, [])
  assert.deepEqual(b.detective.badges, [])
  assert.deepEqual(b.badges, [])
  assert.deepEqual(defaultUserState.endingTitles, [])
  assert.deepEqual(defaultUserState.reviewBook, [])
  assert.deepEqual(defaultUserState.detective.badges, [])

  const m1 = migrateUserState({})
  const m2 = migrateUserState({})
  assert.notEqual(m1.endingTitles, m2.endingTitles)
  assert.notEqual(m1.reviewBook, m2.reviewBook)
  assert.notEqual(m1.detective, m2.detective)
  m1.endingTitles.push('cashKing')
  m1.reviewBook.push({ key: 'k' })
  m1.detective.badges.push('d')
  m1.badges.push('b')
  assert.deepEqual(m2.endingTitles, [])
  assert.deepEqual(m2.reviewBook, [])
  assert.deepEqual(m2.detective.badges, [])
  assert.deepEqual(m2.badges, [])
  assert.deepEqual(defaultUserState.endingTitles, [])
  assert.deepEqual(defaultUserState.reviewBook, [])
})

// ===================== 4. 静态 UI / 状态语义断言 =====================

test('静态检查：ResultCard 结果签名防重只持久化一次，并展示结局/错题/契约', () => {
  const src = readSrc('components/GameResult/ResultCard.jsx')
  assert.ok(src.includes('const persistedSigRef = useRef(null)'))
  assert.ok(/const resultSig = result\s*\? \[[\s\S]*?ending\?\.id[\s\S]*?result\.ok \? 1 : 0[\s\S]*?result\.stars[\s\S]*?result\.profit[\s\S]*?result\.cash[\s\S]*?sim\?\.month[\s\S]*?reviewItems\.map\(\(it\) => it\.key\)/.test(src))
  assert.ok(src.includes('if (persistedSigRef.current === resultSig) return'))
  assert.ok(src.includes('persistedSigRef.current = resultSig'))
  assert.equal((src.match(/type: 'UNLOCK_ENDING'/g) || []).length, 1)
  assert.equal((src.match(/type: 'ADD_REVIEW_ITEMS'/g) || []).length, 1)
  assert.ok(/if \(!result \|\| !ending\) return[\s\S]*?if \(persistedSigRef\.current === resultSig\) return[\s\S]*?persistedSigRef\.current = resultSig[\s\S]*?type: 'UNLOCK_ENDING'[\s\S]*?if \(reviewItems\.length > 0\)[\s\S]*?type: 'ADD_REVIEW_ITEMS'/.test(src))
  assert.ok(/\}, \[result, ending, resultSig, reviewItems, dispatch\]\)/.test(src))
  assert.ok(src.includes('<EndingBanner ending={ending} />'))
  assert.ok(src.includes('<ReviewList items={reviewItems} />'))
  assert.ok(src.includes('契约达成 {contractStats.done}/{contractStats.total}'))
  for (const label of ['再开一家', '返回主界面', '查看报表', '分享本局成绩']) {
    assert.ok(src.includes(label), `ResultCard 缺少按钮文案：${label}`)
  }
  assert.ok(/<button[^>]*onClick=\{onRestart\}>[^<]*再开一家/.test(src))
  assert.ok(/<button[^>]*onClick=\{onHome\}>[^<]*返回主界面/.test(src))
})

test('静态检查：Me 清空错题本 confirm 确认、空状态去经营按钮与按钮语义', () => {
  const me = readSrc('pages/Me.jsx')
  const reviewList = readSrc('components/GameResult/ReviewList.jsx')
  const ctx = readSrc('store/UserContext.jsx')

  // 清空按钮仅在错题本非空时出现，且必须 confirm 后才 dispatch
  assert.ok(/reviewBook\.length > 0 &&\s*\(/.test(me))
  assert.ok(/<button[\s\S]*?confirm\('确定清空错题本？清空后无法恢复。'\)[\s\S]*?dispatch\(\{ type: 'CLEAR_REVIEW_BOOK' \}\)[\s\S]*?清空错题本/.test(me))
  const confirmIdx = me.indexOf("confirm('确定清空错题本？清空后无法恢复。')")
  const clearIdx = me.indexOf("dispatch({ type: 'CLEAR_REVIEW_BOOK' })")
  assert.ok(confirmIdx > -1 && clearIdx > confirmIdx)

  // 错题本空状态：真实 <button> 按钮，点击跳 /game
  assert.ok(/emptyAction=\{[\s\S]*?<button[\s\S]*?onClick=\{\(\) => navigate\('\/game'\)\}[\s\S]*?去经营公司[\s\S]*?<\/button>[\s\S]*?\}/.test(me))
  assert.ok(reviewList.includes('emptyAction'))
  assert.ok(/list\.length === 0 \?[\s\S]*?\{emptyAction\}[\s\S]*?: \(\s*<ul/.test(reviewList))
  assert.ok(reviewList.includes('<section'))
  assert.ok(reviewList.includes("aria-label=\"错题复盘\""))

  // 状态机语义
  assert.ok(/case 'CLEAR_REVIEW_BOOK':\s*return \{ \.\.\.state, reviewBook: \[\] \}/.test(ctx))
  assert.ok(/case 'UNLOCK_ENDING':[\s\S]*?if \(titles\.includes\(action\.id\)\) return state[\s\S]*?endingTitles: \[\.\.\.titles, action\.id\]/.test(ctx))
  assert.ok(/case 'ADD_REVIEW_ITEMS':[\s\S]*?mergeReviewBook\(book, items\)/.test(ctx))
  assert.ok(/case 'RESET':\s*return createDefaultUserState\(\)/.test(ctx))
})

test('跨功能：引擎契约汇总生成 contractStats，驱动契约大师结局；错题本可合并本局错题', () => {
  const s = newShop('hard')
  s.month = 6
  const c = rollAt(0, s)
  sellAndBook(s, c.target, 0)
  monthEnd(s)
  settleErrors(s)
  const ev = evaluateContract(c, s)
  const record = {
    ...c,
    status: ev.achieved ? 'achieved' : 'failed',
    achieved: ev.achieved,
    progress: ev.progress,
    detail: ev.detail,
  }
  const summary = summarizeContractHistory([record, { ...record, status: 'achieved', achieved: true }])
  assert.deepEqual(summary, { done: 2, total: 2, rate: 100 })
  const ending = evaluateEnding(
    {
      ok: true, stars: 1, profit: 10, cash: 10,
      scores: { profit: 50, cash: 50, risk: 80, compliance: 70 },
      contractStats: { done: summary.done, total: summary.total },
    },
    { ...s, evilCount: 1 },
  )
  assert.equal(ending.id, 'contractMaster')

  const wrong = wrongVoucher({ id: 20, month: 2, desc: '错账', correct: false })
  const items = extractReviewItems({ vouchers: [wrong] })
  const first = mergeReviewBook([], items)
  const second = mergeReviewBook(first, items)
  assert.equal(second.length, 1)
  assert.equal(second[0].key, first[0].key)
})
