import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
globalThis.localStorage = { _d:{}, getItem(k){return this._d[k]??null}, setItem(k,v){this._d[k]=v}, removeItem(k){delete this._d[k]} }
const E = await import('../lib/engine.js')
const T = await import('../data/talents.js')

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

test('insiderInfo: 事件触发后 foreshadow 写入下月倾向', () => {
  const s = E.createCompany('shop', 'hard', 'milktea')
  T.applyTalent(s, T.TALENTS.find(t => t.id === 'insiderInfo'))
  s.month = 3
  s.eventBuff = {}
  const ev = E.rollRandomEvent(s, () => 0.01)
  assert.ok(ev, '固定 rng 在 month=3 应触发事件')
  assert.equal(ev.hedged, undefined, '未配置对冲天赋时事件不应被对冲')
  assert.ok(s.foreshadow, 'foreshadow should exist')
  assert.equal(s.foreshadow.forMonth, 4)
  assert.equal(s.foreshadow.tone, ev.tone)
  assert.ok(['good','bad','neutral'].includes(s.foreshadow.tone))
})

test('insiderInfo: 无天赋时不写 foreshadow', () => {
  const s = E.createCompany('shop', 'hard', 'milktea')
  s.month = 3
  s.eventBuff = {}
  const ev = E.rollRandomEvent(s, () => 0.01)
  assert.ok(ev, '固定 rng 在 month=3 应触发事件')
  assert.equal(s.foreshadow, undefined)
})
