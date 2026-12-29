/**
 * 经营 Build 乘区引擎（纯函数）
 *
 * 模型：营收 = 基准单量 × 客单价 × 量/价/周转三乘区
 * - 同区加算牌（add）按 value 降序软递减：第 1、2 张权重 1，第 3 张 0.6，第 4 张 0.35，第 5 张起 0.2
 * - 同区乘算牌（mult）相乘；zone.effective = (1 + softAdd) * mult
 * - keystone（全牌组最多 1 张）在营收环比增长 ≥10% 时激活，三区再 ×value^(1+stacks)，形成季度复利
 * - 不设硬顶，靠 draft 次数与 keystone 稀缺性约束量级
 */
import { STRATEGY_CARD_POOL, getStrategyCard } from '../data/strategyCards.js'

const ADD_WEIGHTS = [1, 1, 0.6, 0.35]
const ADD_TAIL_WEIGHT = 0.2
const MAX_DECK_SIZE = 8
const MAX_KEYSTONE = 1
const KEYSTONE_GROWTH_THRESHOLD = 0.10

const num = (v, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)
const round4 = (v) => Math.round((num(v) + Number.EPSILON) * 10000) / 10000

function resolveCard(raw) {
  if (!raw) return null
  const card = typeof raw === 'string' ? getStrategyCard(raw) : (getStrategyCard(raw.id) || null)
  return card
}

function addWeight(index) {
  return index < ADD_WEIGHTS.length ? ADD_WEIGHTS[index] : ADD_TAIL_WEIGHT
}

export function validateBuildDeck(cards) {
  if (!Array.isArray(cards)) return { ok: false, reason: '牌组必须为数组' }
  const ids = new Set()
  let keystones = 0
  for (const raw of cards) {
    const card = resolveCard(raw)
    if (!card) return { ok: false, reason: `未知策略卡: ${String(raw && raw.id ? raw.id : raw)}` }
    const id = typeof raw === 'string' ? raw : card.id
    if (ids.has(id)) return { ok: false, reason: `重复策略卡: ${id}` }
    ids.add(id)
    if (card.rarity === 'keystone') keystones++
  }
  if (cards.length > MAX_DECK_SIZE) return { ok: false, reason: `牌组上限 ${MAX_DECK_SIZE} 张` }
  if (keystones > MAX_KEYSTONE) return { ok: false, reason: `核心牌上限 ${MAX_KEYSTONE} 张` }
  return { ok: true }
}

export function addBuildCard(cards, cardId) {
  const next = Array.isArray(cards) ? cards.map((c) => (typeof c === 'string' ? c : c.id)) : []
  const check = validateBuildDeck([...next, cardId])
  if (!check.ok) return { ok: false, cards: next, reason: check.reason }
  return { ok: true, cards: [...next, typeof cardId === 'string' ? cardId : cardId.id] }
}

export function computeBuildEffects(cards, ctx = {}) {
  const zones = {
    volume: { add: 0, mult: 1, effective: 1 },
    price: { add: 0, mult: 1, effective: 1 },
    turnover: { add: 0, mult: 1, effective: 1 },
  }
  const adds = { volume: [], price: [], turnover: [] }
  const activeCardIds = []
  let keystoneCard = null
  let keystoneCount = 0

  for (const raw of Array.isArray(cards) ? cards : []) {
    const card = resolveCard(raw)
    if (!card || !zones[card.zone]) continue
    activeCardIds.push(card.id)
    const kind = card.effect && card.effect.kind
    const value = num(card.effect && card.effect.value, 0)
    if (kind === 'add') {
      adds[card.zone].push(value)
    } else if (kind === 'mult') {
      zones[card.zone].mult = round4(zones[card.zone].mult * Math.max(0, value))
    } else if (kind === 'keystone') {
      keystoneCount++
      if (keystoneCount === 1) keystoneCard = card
    }
  }

  for (const z of Object.keys(zones)) {
    adds[z].sort((a, b) => b - a)
    const softAdd = adds[z].reduce((sum, v, i) => sum + v * addWeight(i), 0)
    zones[z].add = round4(softAdd)
    zones[z].effective = round4((1 + zones[z].add) * zones[z].mult)
  }

  const growth = num(ctx.revenueGrowth, 0)
  const stacks = Math.max(0, Math.min(5, Math.floor(num(ctx.flywheelStacks, 0))))
  const keystoneActive = !!keystoneCard && keystoneCount === 1 && (growth >= KEYSTONE_GROWTH_THRESHOLD || stacks > 0)
  if (keystoneActive) {
    const k = Math.max(0, num(keystoneCard.effect && keystoneCard.effect.value, 1))
    const kTotal = round4(Math.pow(k, 1 + stacks))
    for (const z of Object.keys(zones)) {
      zones[z].effective = round4(zones[z].effective * kTotal)
    }
  }

  return {
    zones,
    volumeMult: zones.volume.effective,
    priceMult: zones.price.effective,
    turnoverMult: zones.turnover.effective,
    keystone: keystoneCard ? { id: keystoneCard.id, active: keystoneActive } : null,
    activeCardIds,
  }
}

export function drawStrategyDraft({ ownedCards = [], rng = Math.random, count = 3, keystoneAvailable = true } = {}) {
  const owned = new Set(
    (Array.isArray(ownedCards) ? ownedCards : []).map((c) => (typeof c === 'string' ? c : c && c.id))
  )
  const hasKeystone = STRATEGY_CARD_POOL.some((c) => c.rarity === 'keystone' && owned.has(c.id))
  const pool = STRATEGY_CARD_POOL.filter((c) =>
    !owned.has(c.id) && (keystoneAvailable && !hasKeystone || c.rarity !== 'keystone')
  )
  const shuffled = pool.slice()
  const random = typeof rng === 'function' ? rng : Math.random
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(random() * (i + 1)))
    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }
  return shuffled.slice(0, Math.max(0, Math.min(count, shuffled.length)))
}

export const BUILD_CONSTANTS = {
  MAX_DECK_SIZE,
  MAX_KEYSTONE,
  KEYSTONE_GROWTH_THRESHOLD,
  ADD_WEIGHTS,
  ADD_TAIL_WEIGHT,
}
