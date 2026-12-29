/** 经营 Build 乘区引擎单元测试 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { ZONES, STRATEGY_CARD_POOL, getStrategyCard } from '../data/strategyCards.js'
import {
  computeBuildEffects, drawStrategyDraft, validateBuildDeck, addBuildCard, BUILD_CONSTANTS,
} from '../lib/build.js'

function seededRng(seed) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

test('牌池完整：13 张，3 区各 4 张 + 1 keystone', () => {
  assert.equal(STRATEGY_CARD_POOL.length, 13)
  assert.deepEqual(Object.keys(ZONES), ['volume', 'price', 'turnover'])
  const ids = new Set(STRATEGY_CARD_POOL.map((c) => c.id))
  assert.equal(ids.size, 13)
  for (const z of Object.keys(ZONES)) {
    const list = STRATEGY_CARD_POOL.filter((c) => c.zone === z && c.rarity !== 'keystone')
    assert.equal(list.length, 4)
    assert.ok(list.some((c) => c.rarity === 'rare' && c.effect.kind === 'mult' && c.effect.value >= 1.2 && c.effect.value <= 1.5))
  }
  const keystones = STRATEGY_CARD_POOL.filter((c) => c.rarity === 'keystone')
  assert.equal(keystones.length, 1)
  assert.equal(keystones[0].id, 'flywheel')
  assert.ok(keystones[0].simplificationNote && keystones[0].simplificationNote.includes('模型简化'))
  for (const c of STRATEGY_CARD_POOL) {
    assert.ok(c.name && c.desc && c.learn && c.emoji, `missing field on ${c.id}`)
    assert.equal(getStrategyCard(c.id), c)
  }
})

test('空牌组乘区为 1，单张 add/mult 计算正确', () => {
  const empty = computeBuildEffects([])
  assert.equal(empty.volumeMult, 1)
  assert.equal(empty.priceMult, 1)
  assert.equal(empty.turnoverMult, 1)
  assert.equal(empty.keystone, null)
  const single = computeBuildEffects(['localAds'])
  assert.equal(single.volumeMult, 1.15)
  assert.equal(single.priceMult, 1)
  const mult = computeBuildEffects(['viralHit'])
  assert.equal(mult.volumeMult, 1.40)
})

test('同区 add 软递减：第 3/4 张权重 0.6 / 0.35', () => {
  const cards = ['franchise', 'chainChannel', 'localAds'] // 0.20, 0.18, 0.15
  const eff = computeBuildEffects(cards)
  assert.equal(eff.zones.volume.add, +((0.20 + 0.18 + 0.15 * 0.6).toFixed(4)))
  const four = computeBuildEffects([...cards, 'brandBuild']) // brandBuild 是 price，不影响 volume
  assert.equal(four.volumeMult, eff.volumeMult)
  // 用 volume 同区 4 张（3 add + 1 mult）
  const withMult = computeBuildEffects([...cards, 'viralHit'])
  assert.equal(withMult.volumeMult, +(eff.zones.volume.effective * 1.40).toFixed(4))
})

test('跨区乘算：三区相乘形成放大效果', () => {
  const eff = computeBuildEffects(['viralHit', 'pricingMoat', 'zeroInventory'])
  assert.equal(eff.volumeMult, 1.40)
  assert.equal(eff.priceMult, 1.35)
  assert.equal(eff.turnoverMult, 1.35)
  assert.ok(eff.volumeMult * eff.priceMult * eff.turnoverMult > 2.5)
})

test('keystone 仅在营收环比 ≥10% 激活，且全局限 1 张', () => {
  const idle = computeBuildEffects(['flywheel'], { revenueGrowth: 0.09 })
  assert.equal(idle.keystone.active, false)
  assert.equal(idle.volumeMult, 1)
  const active = computeBuildEffects(['flywheel', 'viralHit'], { revenueGrowth: 0.10 })
  assert.equal(active.keystone.active, true)
  assert.equal(active.volumeMult, +((1 * 1.40) * 1.35).toFixed(4))
  assert.equal(active.priceMult, 1.35)
  // 飞轮层数复利：2 层时 ×1.35^3
  const stacked = computeBuildEffects(['flywheel'], { revenueGrowth: 0.12, flywheelStacks: 2 })
  assert.equal(stacked.volumeMult, +(Math.pow(1.35, 3)).toFixed(4))
  assert.equal(validateBuildDeck(['flywheel', 'flywheel']).ok, false)
  assert.equal(computeBuildEffects(['flywheel', 'flywheel'], { revenueGrowth: 0.5 }).keystone.active, false)
})

test('drawStrategyDraft 确定性、不重复、排除已拥有 keystone', () => {
  const a = drawStrategyDraft({ rng: seededRng(42), ownedCards: [] })
  const b = drawStrategyDraft({ rng: seededRng(42), ownedCards: [] })
  assert.deepEqual(a.map((c) => c.id), b.map((c) => c.id))
  assert.equal(a.length, 3)
  assert.equal(new Set(a.map((c) => c.id)).size, 3)
  const owned = STRATEGY_CARD_POOL.map((c) => c.id)
  assert.deepEqual(drawStrategyDraft({ rng: seededRng(7), ownedCards: owned }), [])
  const withRare = drawStrategyDraft({ rng: seededRng(1), ownedCards: ['flywheel'], count: 20 })
  assert.ok(!withRare.some((c) => c.id === 'flywheel'))
  assert.equal(new Set(withRare.map((c) => c.id)).size, withRare.length)
})

test('牌组校验与 addBuildCard 边界', () => {
  assert.equal(BUILD_CONSTANTS.MAX_DECK_SIZE, 8)
  assert.equal(validateBuildDeck([]).ok, true)
  assert.equal(validateBuildDeck(['unknown-card']).ok, false)
  assert.equal(validateBuildDeck(['localAds', 'localAds']).ok, false)
  const nine = STRATEGY_CARD_POOL.filter((c) => c.rarity !== 'keystone').slice(0, 9).map((c) => c.id)
  assert.equal(validateBuildDeck(nine).ok, false)
  const added = addBuildCard(['localAds'], 'viralHit')
  assert.equal(added.ok, true)
  assert.deepEqual(added.cards, ['localAds', 'viralHit'])
  assert.equal(addBuildCard(['localAds'], 'localAds').ok, false)
})
