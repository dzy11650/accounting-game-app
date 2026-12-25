/**
 * t12 月度经营契约单元测试（纯逻辑 + 存档迁移 + 引擎联动）
 * 运行: node --test src/__tests__/contracts.test.js
 */
import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import {
  rollContract, evaluateContract, summarizeContractHistory,
} from '../lib/contracts.js'
import { migrate, SAVE_VERSION } from '../lib/save.js'
import {
  createCompany, applyFunding, applyTaxType, applyBusiness, vatOnSale, monthEnd,
} from '../lib/engine.js'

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
    history: [{ month: 2, revenue: 10, cash: 12, profit: 3 }],
    ...overrides,
  }
}

function rollKind(kindIndex, sim = baseSim()) {
  return rollContract(sim, { rng: () => (kindIndex + 0.1) / 5 })
}

test('rollContract 注入 rng 可复现，且契约字段完整', () => {
  const sim = baseSim()
  const a = rollContract(sim, { rng: () => 0.2 })
  const b = rollContract(sim, { rng: () => 0.2 })
  assert.deepEqual(a, b)
  for (const key of ['id', 'kind', 'title', 'desc', 'target', 'reward', 'baseline', 'month', 'status']) {
    assert.ok(key in a, `契约应包含字段 ${key}`)
  }
  assert.equal(a.status, 'active')
  assert.equal(a.month, 3)
  assert.equal(typeof a.target, 'number')
  assert.ok(Number.isFinite(a.target) && a.target >= 0)
  assert.ok(a.reward.coins > 0 && a.reward.exp > 0 && a.reward.metaXp > 0)
})

test('契约池至少覆盖 5 种会计相关目标', () => {
  const kinds = new Set()
  for (let i = 0; i < 5; i++) {
    const c = rollKind(i)
    kinds.add(c.kind)
    assert.ok(c.title && c.desc && c.baseline && c.reward)
  }
  assert.deepEqual(
    [...kinds].sort(),
    ['cash', 'compliance', 'growth', 'profit', 'sales'],
  )
})

test('全公司 × 全难度 × 全部契约：target 均为有限非负数且简单≤困难≤硬核', () => {
  const companies = ['shop', 'tech', 'factory', 'trade', 'finance', 'listed']
  const diffs = ['easy', 'hard', 'hardcore']
  for (const coId of companies) {
    for (const diff of diffs) {
      const s = createCompany(coId, diff)
      applyFunding(s, 'part')
      s.month = 5
      s.history.push({ month: 4, revenue: 8, cash: s.balances['银行存款'], profit: 0 })
      for (let i = 0; i < 5; i++) {
        const c = rollKind(i, s)
        assert.ok(Number.isFinite(c.target), `${coId}/${diff}/${c.kind} target 非有限数`)
        assert.ok(c.target >= 0, `${coId}/${diff}/${c.kind} target 为负`)
      }
    }
  }
  // 同一公司，简单目标不高于困难，困难不高于硬核（sales / profit / cash）
  const easy = baseSim({ difficulty: 'easy' })
  const hard = baseSim({ difficulty: 'hard', diffEcon: { costMult: 1, marginMult: 0.9 } })
  const hardcore = baseSim({ difficulty: 'hardcore', diffEcon: { costMult: 1.25, marginMult: 0.82 } })
  for (const idx of [0, 1, 2]) {
    const te = rollKind(idx, easy).target
    const th = rollKind(idx, hard).target
    const tc = rollKind(idx, hardcore).target
    assert.ok(te <= th && th <= tc, `kindIdx=${idx}: easy=${te}, hard=${th}, hardcore=${tc}`)
  }
})

test('残缺 sim（缺字段/空对象）下 rollContract 与 evaluateContract 不产生 NaN 或负数', () => {
  for (const sim of [{}, null, undefined, { co: {}, balances: null, history: 'bad', vouchers: null }]) {
    const c = rollContract(sim, { rng: () => 0.1 })
    assert.ok(Number.isFinite(c.target) && c.target >= 0)
    const ev = evaluateContract(c, sim)
    assert.ok(typeof ev.achieved === 'boolean')
    assert.ok(Number.isFinite(ev.progress) && ev.progress >= 0 && ev.progress <= 100)
    assert.equal(typeof ev.detail, 'string')
  }
  assert.deepEqual(evaluateContract(null, baseSim()), { achieved: false, progress: 0, detail: '暂无有效契约' })
})

test('销售收入契约：按 baseline.cumSales 增量判定，不依赖会被重置的月度字段', () => {
  const sim = baseSim({ cumSales: 20 })
  const c = rollKind(0, sim)
  assert.equal(c.kind, 'sales')
  assert.equal(c.baseline.cumSales, 20)
  // 未达标：仅增加 1 万
  const ev1 = evaluateContract(c, { ...sim, cumSales: 21, salesThisMonth: 0 })
  assert.equal(ev1.achieved, false)
  assert.ok(ev1.progress < 100)
  assert.match(ev1.detail, /本月新增销售收入/)
  // 达标：达到 target
  const ev2 = evaluateContract(c, { ...sim, cumSales: 20 + c.target, salesThisMonth: 0 })
  assert.equal(ev2.achieved, true)
  assert.equal(ev2.progress, 100)
})

test('净利润契约：按「本年利润」月初 baseline 增量判定（可为负、不达标不惩罚）', () => {
  const sim = baseSim({ balances: { 银行存款: 12, 本年利润: 5 } })
  const c = rollKind(1, sim)
  assert.equal(c.kind, 'profit')
  assert.equal(c.baseline.profit, 5)
  const fail = evaluateContract(c, { ...sim, balances: { 银行存款: 12, 本年利润: 4.5 } })
  assert.equal(fail.achieved, false)
  assert.equal(fail.progress, 0)
  const pass = evaluateContract(c, { ...sim, balances: { 银行存款: 12, 本年利润: 5 + c.target } })
  assert.equal(pass.achieved, true)
  assert.equal(pass.progress, 100)
  assert.match(pass.detail, /本月新增净利润/)
})

test('现金安全线契约：月末银行存款 ≥ 目标即达成', () => {
  const sim = baseSim({ balances: { 银行存款: 20, 本年利润: 3 } })
  const c = rollKind(2, sim)
  assert.equal(c.kind, 'cash')
  assert.ok(c.target > 0)
  assert.equal(evaluateContract(c, { ...sim, balances: { 银行存款: c.target, 本年利润: 3 } }).achieved, true)
  assert.equal(evaluateContract(c, { ...sim, balances: { 银行存款: c.target - 0.1, 本年利润: 3 } }).achieved, false)
})

test('零差错合规契约：只计本月新增错账与邪道增量，历史遗留不牵连', () => {
  const sim = baseSim({
    vouchers: [{ id: 1, correct: false }],
    evilCount: 2,
  })
  const c = rollKind(3, sim)
  assert.equal(c.kind, 'compliance')
  assert.equal(c.baseline.failedVouchers, 1)
  assert.equal(c.baseline.evilCount, 2)
  // 无新增错误、无新增邪道 → 达成
  const ok = evaluateContract(c, { ...sim, vouchers: [{ id: 1, correct: false }, { id: 2, correct: true }], evilCount: 2 })
  assert.equal(ok.achieved, true)
  assert.equal(ok.progress, 100)
  // 新增 1 笔错账 → 未达成
  const badVoucher = evaluateContract(c, { ...sim, vouchers: [{ id: 1, correct: false }, { id: 2, correct: false }], evilCount: 2 })
  assert.equal(badVoucher.achieved, false)
  assert.equal(badVoucher.progress, 0)
  assert.match(badVoucher.detail, /新增错账 1 笔/)
  // 新增 1 次邪道 → 未达成
  const badEvil = evaluateContract(c, { ...sim, vouchers: [{ id: 1, correct: false }], evilCount: 3 })
  assert.equal(badEvil.achieved, false)
  assert.match(badEvil.detail, /新增邪道 1 次/)
})

test('营收环比增长契约：baseline 记录上月 history.revenue，月末对比新 history.revenue', () => {
  const sim = baseSim({ history: [{ month: 2, revenue: 10 }, { month: 3, revenue: 12 }] })
  const c = rollKind(4, sim)
  assert.equal(c.kind, 'growth')
  assert.equal(c.baseline.prevRevenue, 12)
  assert.ok(c.target > 12)
  // 同月未结束：最后一条仍是上月营收 → 未达成
  assert.equal(evaluateContract(c, sim).achieved, false)
  // 新月份营收未达标
  const low = evaluateContract(c, { ...sim, history: [...sim.history, { month: 4, revenue: 12.5 }] })
  assert.equal(low.achieved, false)
  // 新月份营收达标
  const high = evaluateContract(c, { ...sim, history: [...sim.history, { month: 4, revenue: c.target }] })
  assert.equal(high.achieved, true)
  assert.equal(high.progress, 100)
})

test('summarizeContractHistory 汇总达成数/总数/达成率并防御异常输入', () => {
  assert.deepEqual(summarizeContractHistory([]), { done: 0, total: 0, rate: 0 })
  assert.deepEqual(summarizeContractHistory(null), { done: 0, total: 0, rate: 0 })
  const summary = summarizeContractHistory([
    { status: 'achieved', achieved: true },
    { status: 'failed', achieved: false },
    { status: 'achieved' },
    { contract: { status: 'achieved' } },
    null,
  ])
  assert.deepEqual(summary, { done: 3, total: 4, rate: 75 })
})

test('引擎联动：真实销售 + monthEnd 后契约按 baseline 增量正确判定', () => {
  const s = createCompany('shop', 'easy')
  applyFunding(s, 'part')
  applyTaxType(s, 'small')
  s.month = 6
  s.history.push({ month: 6, revenue: 5, cash: s.balances['银行存款'], profit: s.balances['本年利润'] })
  const contract = rollKind(0, s)
  assert.equal(contract.kind, 'sales')
  const before = s.cumSales
  const sale = vatOnSale(s, 6, s.co.revenueAccount)
  applyBusiness(s, sale.entries, '卖货', s.month)
  applyBusiness(s, s.co.costOfSale(3.3), '结转成本', s.month)
  monthEnd(s)
  const ev = evaluateContract(contract, s)
  assert.ok(s.cumSales - before >= 6 - 1e-9)
  assert.equal(ev.achieved, s.cumSales - before >= contract.target)
  assert.match(ev.detail, /本月新增销售收入/)
})

test('save.migrate 为旧档补契约默认值并保留已有契约数据', () => {
  assert.equal(SAVE_VERSION, 1)
  const old = migrate({ sim: {}, coId: 'shop' })
  assert.equal(old.sim.contract, null)
  assert.deepEqual(old.sim.contractHistory, [])
  assert.deepEqual(old.sim.contractStats, { done: 0, total: 0 })
  assert.equal(old.version, 1)

  const broken = migrate({
    sim: {
      contract: 'bad',
      contractHistory: 'bad',
      contractStats: { done: 'x', total: NaN },
    },
    coId: 'shop',
  })
  assert.equal(broken.sim.contract, null)
  assert.deepEqual(broken.sim.contractHistory, [])
  assert.deepEqual(broken.sim.contractStats, { done: 0, total: 0 })

  const active = { id: 'contract_sales_m2', kind: 'sales', status: 'active', target: 3 }
  const kept = migrate({
    sim: {
      contract: active,
      contractHistory: [{ status: 'achieved' }, { status: 'failed' }],
      contractStats: { done: 1, total: 2 },
    },
    coId: 'shop',
  })
  assert.deepEqual(kept.sim.contract, active)
  assert.equal(kept.sim.contractHistory.length, 2)
  assert.deepEqual(kept.sim.contractStats, { done: 1, total: 2 })
})

test('未达成时 progress 四舍五入也不会显示 100（上限 99），达成才为 100', () => {
  const sim = baseSim({ balances: { 银行存款: 12, 本年利润: 3 }, cumSales: 20 })
  const salesC = rollKind(0, sim)
  const salesNear = evaluateContract(salesC, { ...sim, cumSales: 20 + salesC.target - 0.01 })
  assert.equal(salesNear.achieved, false)
  assert.equal(salesNear.progress, 99)
  assert.equal(evaluateContract(salesC, { ...sim, cumSales: 20 + salesC.target }).progress, 100)

  const profitC = rollKind(1, sim)
  const profitNear = evaluateContract(profitC, { ...sim, balances: { ...sim.balances, 本年利润: 3 + profitC.target - 0.01 } })
  assert.equal(profitNear.achieved, false)
  assert.ok(profitNear.progress <= 99)

  const cashC = rollKind(2, sim)
  const cashNear = evaluateContract(cashC, { ...sim, balances: { ...sim.balances, 银行存款: cashC.target - 0.01 } })
  assert.equal(cashNear.achieved, false)
  assert.ok(cashNear.progress <= 99)

  const growthSim = baseSim({ history: [{ month: 2, revenue: 10 }] })
  const growthC = rollKind(4, growthSim)
  const growthNear = evaluateContract(growthC, { ...growthSim, history: [...growthSim.history, { month: 3, revenue: growthC.target - 0.01 }] })
  assert.equal(growthNear.achieved, false)
  assert.ok(growthNear.progress <= 99)
})
