/** 公司估值与形态判定单元测试（含边界连续性） */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  VALUATION_TEMPLATES, classifyBuild, computeValuation, formatValuation,
  starsFromValuation, buildArchetypeScores,
} from '../lib/valuation.js'

test('三形态模板稳定且倍数合理', () => {
  assert.deepEqual(Object.keys(VALUATION_TEMPLATES), ['growth', 'profit', 'assetHeavy'])
  for (const t of Object.values(VALUATION_TEMPLATES)) {
    assert.ok(t.multiple > 0 && t.multiple <= 20)
  }
})

test('20+ 构造样本覆盖三类形态与边界混合态', () => {
  const samples = [
    // growth
    { revenueGrowth: 0.6, grossMargin: 0.2, assetTurnover: 1.2, netProfit: 100, expect: 'growth' },
    { revenueGrowth: 0.35, grossMargin: 0.25, assetTurnover: 1.0, netProfit: 50, expect: 'growth' },
    { revenueGrowth: 0.25, grossMargin: 0.18, assetTurnover: 0.9, netProfit: 30, expect: 'growth' },
    { revenueGrowth: 0.9, grossMargin: 0.15, assetTurnover: 1.5, netProfit: 200, expect: 'growth' },
    { revenueGrowth: 0.5, grossMargin: 0.3, assetTurnover: 1.1, netProfit: 80, expect: 'growth' },
    { revenueGrowth: 0.4, grossMargin: 0.28, assetTurnover: 1.4, netProfit: 120, expect: 'growth' },
    { revenueGrowth: 0.3, grossMargin: 0.22, assetTurnover: 0.8, netProfit: 40, expect: 'growth' },
    { revenueGrowth: 0.8, grossMargin: 0.32, assetTurnover: 1.3, netProfit: 300, expect: 'growth' },
    // profit
    { revenueGrowth: 0.02, grossMargin: 0.6, assetTurnover: 1.0, netProfit: 100, expect: 'profit' },
    { revenueGrowth: 0.0, grossMargin: 0.5, assetTurnover: 1.2, netProfit: 60, expect: 'profit' },
    { revenueGrowth: 0.05, grossMargin: 0.45, assetTurnover: 0.9, netProfit: 90, expect: 'profit' },
    { revenueGrowth: -0.05, grossMargin: 0.65, assetTurnover: 1.1, netProfit: 150, expect: 'profit' },
    { revenueGrowth: 0.1, grossMargin: 0.55, assetTurnover: 1.5, netProfit: 120, expect: 'profit' },
    { revenueGrowth: -0.1, grossMargin: 0.4, assetTurnover: 1.3, netProfit: 20, expect: 'profit' },
    { revenueGrowth: 0.0, grossMargin: 0.35, assetTurnover: 1.4, netProfit: 70, expect: 'profit' },
    { revenueGrowth: 0.08, grossMargin: 0.48, assetTurnover: 1.8, netProfit: 180, expect: 'profit' },
    // assetHeavy
    { revenueGrowth: 0.0, grossMargin: 0.2, assetTurnover: 0.2, netProfit: 30, expect: 'assetHeavy' },
    { revenueGrowth: 0.05, grossMargin: 0.25, assetTurnover: 0.15, netProfit: 40, expect: 'assetHeavy' },
    { revenueGrowth: -0.1, grossMargin: 0.15, assetTurnover: 0.1, netProfit: 10, expect: 'assetHeavy' },
    { revenueGrowth: 0.02, grossMargin: 0.3, assetTurnover: 0.3, netProfit: 55, expect: 'assetHeavy' },
    { revenueGrowth: 0.1, grossMargin: 0.22, assetTurnover: 0.25, netProfit: 35, expect: 'assetHeavy' },
    { revenueGrowth: -0.05, grossMargin: 0.18, assetTurnover: 0.05, netProfit: 5, expect: 'assetHeavy' },
    // 边界混合态（仅断言合法分类与估值连续）
    { revenueGrowth: 0.2, grossMargin: 0.325, assetTurnover: 1.0, netProfit: 100 },
    { revenueGrowth: 0.05, grossMargin: 0.225, assetTurnover: 0.4, netProfit: 100 },
    { revenueGrowth: 0.2, grossMargin: 0.2, assetTurnover: 0.4, netProfit: 100 },
  ]
  for (const s of samples) {
    const cls = classifyBuild(s)
    assert.ok(VALUATION_TEMPLATES[cls], `invalid archetype for ${JSON.stringify(s)}`)
    if (s.expect) assert.equal(cls, s.expect, `classify mismatch: ${JSON.stringify(s)}`)
    const v = computeValuation(s)
    assert.ok(Number.isFinite(v.valuation) && v.valuation >= 0)
  }
})

test('边界附近估值连续不跳变（softmax 平滑倍数）', () => {
  // 在 growth/profit 分数相等的边界附近做极小扰动
  const base = { revenueGrowth: 0.2, grossMargin: 0.325, assetTurnover: 1.0, netProfit: 100 }
  const a = computeValuation({ ...base, revenueGrowth: 0.2001 })
  const b = computeValuation({ ...base, revenueGrowth: 0.1999 })
  assert.ok(Math.abs(a.multiple - b.multiple) < 0.05, `jump ${a.multiple} vs ${b.multiple}`)
  assert.ok(Math.abs(a.valuation - b.valuation) < 5)
  // 另一处边界
  const c = computeValuation({ ...base, revenueGrowth: 0.05, grossMargin: 0.225, assetTurnover: 0.4, netProfit: 100 })
  const d = computeValuation({ ...base, revenueGrowth: 0.0501, grossMargin: 0.225, assetTurnover: 0.4, netProfit: 100 })
  assert.ok(Math.abs(c.multiple - d.multiple) < 0.05)
})

test('净利≤0 估值归零，格式化与星级单调', () => {
  assert.equal(computeValuation({ netProfit: 0 }).valuation, 0)
  assert.equal(computeValuation({ netProfit: -50 }).valuation, 0)
  assert.equal(formatValuation(0), '¥0')
  assert.equal(formatValuation(-10), '¥0')
  assert.equal(formatValuation(1250), '¥1,250万')
  assert.equal(formatValuation(20000), '¥2.00亿')
  assert.equal(starsFromValuation(0), 0)
  assert.ok(starsFromValuation(200) <= starsFromValuation(700))
  assert.ok(starsFromValuation(700) <= starsFromValuation(2000))
  assert.ok(starsFromValuation(2000, 'easy') >= starsFromValuation(2000, 'hardcore'))
  // 形态临界样本：三形态评分接近（差距 <5%）时估值不得跳变
  const near = { revenueGrowth: 0.2, grossMargin: 0.375, assetTurnover: 1.0, netProfit: 100 }
  const ns = buildArchetypeScores(near)
  assert.ok(Math.abs(ns.growth - ns.profit) < 0.05)
  const nb = computeValuation(near)
  const nb2 = computeValuation({ ...near, grossMargin: 0.39 })
  assert.ok(Math.abs(nb.valuation - nb2.valuation) < 20)
  const scores = buildArchetypeScores({})
  assert.ok(scores.growth >= 0 && scores.growth <= 1)
})
