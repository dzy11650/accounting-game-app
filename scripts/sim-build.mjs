#!/usr/bin/env node
/**
 * M1 经营 Build 灰盒模拟（1000 局随机季度 draft）
 *
 * 目的：用真实引擎 genOrder/fulfillOrder/monthEnd/settleTax + build/valuation 纯函数
 * 推演 12 个月，检查估值分布、dominant 组合与爆盘红线。
 * 用法：node scripts/sim-build.mjs
 */
import {
  createCompany, applyFunding, applyTaxType, genOrder, fulfillOrder,
  monthEnd, settleTax, rollStrategyDraft, pickStrategyDraft, skipStrategyDraft,
  getMonthlyOrderSlotCount, computeCompanyValuation,
} from '../src/lib/engine.js'
import { STRATEGY_CARD_POOL } from '../src/data/strategyCards.js'

const RUNS = 1000
const MONTHS = 12
const DRAFT_MONTHS = new Set([1, 4, 7, 10])
const COMPANIES = ['shop', 'tech', 'factory', 'trade', 'finance', 'listed']
const DIFFICULTIES = ['easy', 'hard', 'hardcore']
const WIN_THRESHOLD = 2000        // 万，3 星阈值（简单模式）
const MAX_VALUATION_REDLINE = 100000 // 万（10 亿），超过则视为数值失控

function seededRng(seed) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

function quantile(sorted, q) {
  if (!sorted.length) return 0
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * q)))
  return sorted[idx]
}

function runOne(seed) {
  const rng = seededRng(seed)
  const coId = COMPANIES[Math.floor(rng() * COMPANIES.length)]
  const diff = DIFFICULTIES[Math.floor(rng() * DIFFICULTIES.length)]
  const s = createCompany(coId, diff)
  applyFunding(s, ['full', 'part', 'low'][Math.floor(rng() * 3)])
  applyTaxType(s, 'small')
  const pickedCards = []

  for (let m = 1; m <= MONTHS; m++) {
    s.month = m - 1 // monthEnd 会 +1
    if (DRAFT_MONTHS.has(m)) {
      rollStrategyDraft(s, rng)
      const draft = s.strategyDraft
      if (draft && draft.cards.length > 0) {
        const choice = draft.cards[Math.floor(rng() * draft.cards.length)]
        pickStrategyDraft(s, choice)
        pickedCards.push(choice)
      } else {
        skipStrategyDraft(s)
      }
    }
    const slots = getMonthlyOrderSlotCount(s)
    let monthRevenue = 0
    for (let i = 0; i < slots; i++) {
      const order = genOrder(s, rng, { hitProduct: i === 0 })
      fulfillOrder(s, order)
      monthRevenue += order.amount
    }
    s.history = Array.isArray(s.history) ? s.history : []
    s.history.push({ month: m, revenue: +monthRevenue.toFixed(2) })
    monthEnd(s)
    settleTax(s, [])
  }
  const val = computeCompanyValuation(s)
  return {
    valuation: val.valuation,
    archetype: val.archetype,
    netProfit: val.netProfit,
    pickedCards,
    bankrupt: s.failed || s.balances['银行存款'] < 0,
  }
}

const results = []
for (let i = 0; i < RUNS; i++) results.push(runOne(20261225 + i * 7919))

const values = results.map((r) => r.valuation).sort((a, b) => a - b)
const wins = results.filter((r) => r.valuation >= WIN_THRESHOLD)
const cardName = (id) => (STRATEGY_CARD_POOL.find((c) => c.id === id) || { name: id }).name
const cardWinShare = {}
for (const c of wins) {
  for (const id of new Set(c.pickedCards)) cardWinShare[id] = (cardWinShare[id] || 0) + 1
}
const topCards = Object.entries(cardWinShare)
  .map(([id, n]) => ({ card: cardName(id), share: +(n / Math.max(1, wins.length)).toFixed(3), wins: n }))
  .sort((a, b) => b.share - a.share)
const archetypes = {}
for (const r of results) archetypes[r.archetype] = (archetypes[r.archetype] || 0) + 1

const summary = {
  runs: RUNS,
  months: MONTHS,
  winThreshold: WIN_THRESHOLD,
  valuation: {
    min: quantile(values, 0),
    median: quantile(values, 0.5),
    p90: quantile(values, 0.9),
    p95: quantile(values, 0.95),
    p99: quantile(values, 0.99),
    max: quantile(values, 1),
  },
  winRate: +(wins.length / RUNS).toFixed(3),
  bankruptRate: +(results.filter((r) => r.bankrupt).length / RUNS).toFixed(3),
  archetypes,
  topWinCards: topCards.slice(0, 8),
}

console.log(JSON.stringify(summary, null, 2))

const errors = []
if (!Number.isFinite(summary.valuation.median) || summary.valuation.median <= 0) errors.push('中位估值非正/NaN')
if (summary.valuation.max > MAX_VALUATION_REDLINE) errors.push(`估值超红线 ${MAX_VALUATION_REDLINE}`)
if (wins.length > 0 && topCards[0] && topCards[0].share > 0.6) errors.push(`dominant 单卡胜率 ${topCards[0].share}`)
if (results.some((r) => !Number.isFinite(r.valuation) || r.valuation < 0)) errors.push('存在非法估值')
if (errors.length) {
  console.error('SIM FAILED:', errors.join('; '))
  process.exit(1)
}
console.log('SIM OK')
