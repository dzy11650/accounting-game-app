/** Build 乘区接入后的会计不变量与引擎集成回归测试 */
import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import {
  createCompany, applyFunding, applyTaxType, applyBusiness, monthEnd,
  settleTax, buildReports, genOrder, fulfillOrder, vatOnSale,
  getBuildMultipliers, rollStrategyDraft, pickStrategyDraft, skipStrategyDraft,
  getMonthlyOrderSlotCount, computeCompanyValuation, recentRevenueGrowth,
} from '../lib/engine.js'
import { migrate } from '../lib/save.js'

function seededRng(seed) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

beforeEach((t) => {
  t.mock.method(Math, 'random', seededRng(20261225))
})

function assertBalanceSheet(state, label) {
  const r = buildReports(state)
  const asset = r.balance.rows.filter((x) => x.side === 'asset').reduce((s, x) => s + x.value, 0)
  const right = r.balance.rows.filter((x) => x.side !== 'asset').reduce((s, x) => s + x.value, 0)
  assert.ok(Math.abs(asset - right) < 0.05, `${label}: 资产 ${asset} != 负债+权益 ${right}`)
}

test('旧存档迁移补齐 build 字段', () => {
  const snap = migrate({ version: 1, coId: 'shop', sim: { month: 1 } })
  assert.deepEqual(snap.sim.buildCards, [])
  assert.equal(snap.sim.strategyDraft, null)
  assert.deepEqual(snap.sim.strategyDraftHistory, [])
})

test('季度 Draft：生成、选择、拒绝非法卡、跳过与上限', () => {
  const s = createCompany('shop', 'easy')
  const draft = rollStrategyDraft(s, seededRng(123))
  assert.equal(draft.cards.length, 3)
  assert.equal(new Set(draft.cards).size, 3)
  assert.equal(pickStrategyDraft(s, 'not-in-draft').ok, false)
  const chosen = draft.cards[0]
  assert.equal(pickStrategyDraft(s, chosen).ok, true)
  assert.deepEqual(s.buildCards, [chosen])
  assert.equal(s.strategyDraft, null)
  assert.equal(s.strategyDraftHistory.length, 1)
  assert.equal(s.strategyDraftHistory[0].cardId, chosen)
  rollStrategyDraft(s, seededRng(456))
  skipStrategyDraft(s)
  assert.equal(s.strategyDraft, null)
})

test('乘区单调与订单张数/金额放大', () => {
  const base = createCompany('shop', 'easy')
  const rng = seededRng(99)
  const plain = genOrder(base, rng)
  const buffed = createCompany('shop', 'easy')
  buffed.buildCards = ['viralHit', 'pricingMoat', 'zeroInventory']
  const eff = getBuildMultipliers(buffed)
  assert.ok(eff.volumeMult > 1 && eff.priceMult > 1 && eff.turnoverMult > 1)
  assert.ok(getMonthlyOrderSlotCount(buffed) > getMonthlyOrderSlotCount(base))
  const amplified = genOrder(buffed, seededRng(99))
  assert.ok(amplified.amount > plain.amount, `${amplified.amount} <= ${plain.amount}`)
  assert.ok(amplified.credit <= plain.credit)
})

test('带 Build 的 6 公司多难度结账会计不变量全过', () => {
  const companies = ['shop', 'tech', 'factory', 'trade', 'finance', 'listed']
  const decks = [
    ['localAds'],
    ['viralHit', 'pricingMoat'],
    ['zeroInventory', 'flywheel'],
    ['chainChannel', 'premiumPack', 'creditControl'],
  ]
  for (const coId of companies) {
    for (const diff of ['easy', 'hard']) {
      const s = createCompany(coId, diff)
      s.buildCards = decks[(coId.length + diff.length) % decks.length].slice()
      applyFunding(s, 'full')
      applyTaxType(s, 'small')
      const vat = vatOnSale(s, 10, s.co.revenueAccount)
      applyBusiness(s, vat.entries, '测试销售')
      assertBalanceSheet(s, `${coId}/${diff}/sale`)
      const orders = []
      for (let i = 0; i < getMonthlyOrderSlotCount(s); i++) {
        orders.push(genOrder(s, Math.random, { hitProduct: i === 0 }))
      }
      for (const o of orders) fulfillOrder(s, o)
      assertBalanceSheet(s, `${coId}/${diff}/orders`)
      monthEnd(s)
      settleTax(s, [])
      assertBalanceSheet(s, `${coId}/${diff}/monthEnd`)
      const val = computeCompanyValuation(s)
      assert.ok(Number.isFinite(val.valuation) && val.valuation >= 0)
      assert.equal(typeof val.formatted, 'string')
      assert.ok(recentRevenueGrowth(s) >= -1)
    }
  }
})
