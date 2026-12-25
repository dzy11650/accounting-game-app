import test from 'node:test'
import assert from 'node:assert/strict'
import { ENDINGS, evaluateEnding, getEnding } from '../lib/endings.js'

const baseSim = {
  difficulty: 'normal',
  evilCount: 0,
  month: 3,
  vouchers: [],
  errors: [],
}

const baseResult = {
  ok: true,
  stars: 1,
  profit: 10,
  cash: 10,
  scores: { profit: 50, cash: 50, risk: 80, compliance: 70 },
}

const simWith = (over = {}) => ({ ...baseSim, ...over })
const resultWith = (over = {}) => ({
  ...baseResult,
  ...over,
  scores: { ...baseResult.scores, ...(over.scores || {}) },
})

test('ENDINGS 至少 8 个结局，字段完整且 id 唯一', () => {
  assert.ok(ENDINGS.length >= 8, `结局数量应不少于 8，实际 ${ENDINGS.length}`)
  const ids = new Set()
  for (const e of ENDINGS) {
    assert.equal(typeof e.id, 'string')
    assert.ok(e.id.length > 0)
    assert.equal(typeof e.name, 'string')
    assert.ok(e.name.length > 0)
    assert.equal(typeof e.emoji, 'string')
    assert.ok(e.emoji.length > 0)
    assert.equal(typeof e.desc, 'string')
    assert.ok(e.desc.length > 0)
    assert.equal(ids.has(e.id), false, `重复 id: ${e.id}`)
    ids.add(e.id)
  }
  // 必须包含的典型称号
  const names = ENDINGS.map((e) => e.name)
  for (const required of ['诚信楷模', '零差错大师', '资本大鳄', '现金为王', '合规标兵', '稳健掌柜', '冒险先锋', '逆风翻盘', '初级会计学徒']) {
    assert.ok(names.includes(required), `缺少称号：${required}`)
  }
  assert.ok(ENDINGS.some((e) => e.id === 'bankrupt'), '应包含失败/破产结局')
  assert.equal(getEnding('not-exist').id, 'juniorApprentice')
})

test('失败局无 scores 时安全返回破产结局', () => {
  const ending = evaluateEnding({ ok: false, stars: 0, profit: -30, cash: -5 }, baseSim)
  assert.equal(ending.id, 'bankrupt')
  // 缺失字段 / 非法输入不抛错
  assert.equal(evaluateEnding({ ok: false }, undefined).id, 'bankrupt')
  assert.doesNotThrow(() => evaluateEnding(null, null))
  assert.equal(evaluateEnding(null, null).id, 'juniorApprentice')
  assert.doesNotThrow(() => evaluateEnding({ ok: true }, { evilCount: 'x', month: NaN }))
  // ok 为真但现金为负也按破产处理
  assert.equal(evaluateEnding({ ok: true, cash: -1 }, baseSim).id, 'bankrupt')
})

test('每个结局都能被构造触达（条件互斥、优先级清晰）', () => {
  const cases = [
    ['bankrupt', { ok: false, stars: 0, profit: -50, cash: -10 }, baseSim],
    ['zeroErrorMaster', baseResult, simWith({ difficulty: 'hardcore', vouchers: [{ correct: true }] })],
    ['integrityModel', resultWith({ stars: 2, profit: 20, cash: 20, scores: { compliance: 100 } }), simWith({ month: 12 })],
    ['contractMaster', resultWith({ scores: { compliance: 60 } }), simWith({ evilCount: 1, contractStats: { done: 2, total: 2 } })],
    ['capitalTycoon', resultWith({ profit: 600, cash: 50 }), baseSim],
    ['cashKing', resultWith({ profit: 50, cash: 200 }), baseSim],
    ['complianceModel', resultWith({ scores: { compliance: 90 } }), baseSim],
    ['steadyOwner', resultWith({ stars: 2, scores: { risk: 75 } }), baseSim],
    ['adventurePioneer', resultWith({ scores: { profit: 90, risk: 50 } }), baseSim],
    ['comebackKing', resultWith({ stars: 0, profit: -30, cash: 5, scores: { profit: 0 } }), baseSim],
    ['juniorApprentice', baseResult, baseSim],
  ]
  const reached = new Set()
  for (const [expectedId, result, sim] of cases) {
    const ending = evaluateEnding(result, sim)
    assert.equal(ending.id, expectedId, `期望 ${expectedId}，实际 ${ending.id}`)
    reached.add(ending.id)
  }
  for (const e of ENDINGS) {
    assert.ok(reached.has(e.id), `结局 ${e.id} 未被测试构造触达`)
  }
})

test('优先级：硬核零差错 > 资本大鳄 > 现金为王', () => {
  const rich = resultWith({ profit: 800, cash: 900 })
  const hardcoreClean = evaluateEnding(rich, simWith({ difficulty: 'hardcore', vouchers: [{ correct: true }] }))
  assert.equal(hardcoreClean.id, 'zeroErrorMaster')
  // 硬核但记错一笔 → 不再零差错，按资本大鳄
  const hardcoreWrong = evaluateEnding(rich, simWith({
    difficulty: 'hardcore',
    vouchers: [{ correct: false }],
    errors: [1],
  }))
  assert.equal(hardcoreWrong.id, 'capitalTycoon')
})

test('优先级：诚信楷模要求零邪道、合规满分、满一年且无未达成契约', () => {
  const good = resultWith({ profit: 30, cash: 30, scores: { compliance: 100 } })
  assert.equal(evaluateEnding(good, simWith({ month: 12 })).id, 'integrityModel')
  // 不满一年 → 落到合规标兵
  assert.equal(evaluateEnding(good, simWith({ month: 11 })).id, 'complianceModel')
  // 有邪道 → 不再诚信/合规
  assert.equal(evaluateEnding(good, simWith({ month: 12, evilCount: 1 })).id, 'juniorApprentice')
  // 有未达成契约 → 不触发诚信楷模
  assert.equal(
    evaluateEnding(good, simWith({ month: 12, contractStats: { done: 1, total: 2 } })).id,
    'complianceModel'
  )
})

test('契约统计防御式读取：支持 contractStats 与 contractHistory，缺失/非法不崩溃', () => {
  const r = resultWith({ scores: { compliance: 60 } })
  assert.equal(
    evaluateEnding(r, simWith({ evilCount: 1, contractHistory: [{ status: 'achieved' }, { achieved: true }] })).id,
    'contractMaster'
  )
  // 只达成 1/2 不触发
  assert.notEqual(
    evaluateEnding(r, simWith({ evilCount: 1, contractStats: { done: 1, total: 2 } })).id,
    'contractMaster'
  )
  // 非法字段安全忽略
  assert.equal(
    evaluateEnding(r, simWith({ evilCount: 1, contractStats: { done: 'x', total: NaN } })).id,
    'juniorApprentice'
  )
  // result.contractStats 优先于 sim 缺省
  assert.equal(
    evaluateEnding({ ...r, contractStats: { done: 3, total: 3 } }, simWith({ evilCount: 1 })).id,
    'contractMaster'
  )
})

test('逆风翻盘：亏损仍存活或使用过破产兜底', () => {
  const rescueResult = resultWith({ stars: 0, profit: 5, cash: 5, scores: { profit: 0 } })
  assert.equal(evaluateEnding(rescueResult, simWith({ rescues: 1 })).id, 'comebackKing')
  assert.equal(evaluateEnding(rescueResult, baseSim).id, 'juniorApprentice')
})
