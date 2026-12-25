import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SRC_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const readSrc = (rel) => readFileSync(resolve(SRC_DIR, rel), 'utf8')
import {
  USER_VERSION,
  USER_STORAGE_KEY,
  defaultUserState,
  createDefaultUserState,
  migrateUserState,
} from '../lib/userState.js'

test('USER_STORAGE_KEY 保持向后兼容', () => {
  assert.equal(USER_STORAGE_KEY, 'accounting_game_user_v1')
})

test('坏 JSON 与非对象输入返回 null', () => {
  assert.equal(migrateUserState('{bad json'), null)
  assert.equal(migrateUserState(null), null)
  assert.equal(migrateUserState([]), null)
  assert.equal(migrateUserState(42), null)
})

test('空对象补全默认值并写入当前版本号', () => {
  const s = migrateUserState({})
  assert.equal(s.version, USER_VERSION)
  assert.equal(s.tier, 'primary')
  assert.deepEqual(s.badges, [])
  assert.equal(s.detective.streak, 0)
  assert.deepEqual(s.detective.badges, [])
})

test('残缺 detective（仅 totalGames）迁移后不产生 NaN', () => {
  const s = migrateUserState({ detective: { totalGames: 2 } })
  assert.equal(s.detective.totalGames, 2)
  assert.equal(s.detective.streak, 0)
  assert.equal(Number.isNaN(s.detective.streak + 1), false)
  assert.equal(s.detective.bestScore, 0)
  assert.deepEqual(s.detective.badges, [])
  assert.equal(s.detective.lastPlayed, null)
})

test('旧版非数组字段被纠正为数组，includes 不抛错', () => {
  const s = migrateUserState({ completedLevels: 'x', badges: { a: 1 }, runHistory: [{ coId: 'shop' }, 'bad'], companiesRun: 3 })
  assert.deepEqual(s.completedLevels, [])
  assert.deepEqual(s.badges, [])
  assert.deepEqual(s.companiesRun, [])
  assert.deepEqual(s.runHistory, [{ coId: 'shop' }])
  assert.equal(s.badges.includes('x'), false)
})

test('保留有效进度与数组内容，拒绝非法 tier', () => {
  const old = {
    name: '老玩家',
    avatar: '🦊',
    coins: 120,
    exp: 250,
    level: 3,
    tier: 'unknown',
    badges: ['boss500', 7],
    runHistory: [{ coId: 'shop', profit: 10 }],
    metaUnlockedTalents: ['t1'],
    metaXp: 600,
    metaLevel: 2,
    detective: { totalGames: 5, totalScores: 400, bestScore: 92, streak: 3, badges: ['detective_first'], lastPlayed: '2026-01-01T00:00:00.000Z' },
  }
  const s = migrateUserState(JSON.stringify(old))
  assert.equal(s.name, '老玩家')
  assert.equal(s.coins, 120)
  assert.equal(s.exp, 250)
  assert.equal(s.tier, 'primary')
  assert.deepEqual(s.badges, ['boss500'])
  assert.deepEqual(s.metaUnlockedTalents, ['t1'])
  assert.equal(s.detective.streak, 3)
  assert.deepEqual(s.detective.badges, ['detective_first'])
  assert.equal(s.detective.lastPlayed, '2026-01-01T00:00:00.000Z')
  assert.equal(s.version, USER_VERSION)
})

test('默认状态不被迁移结果共享引用污染', () => {
  const a = migrateUserState({})
  a.badges.push('x')
  a.detective.badges.push('y')
  a.endingTitles.push('capitalTycoon')
  a.reviewBook.push({ key: 'k' })
  assert.deepEqual(defaultUserState.badges, [])
  assert.deepEqual(defaultUserState.detective.badges, [])
  assert.deepEqual(defaultUserState.endingTitles, [])
  assert.deepEqual(defaultUserState.reviewBook, [])
})

test('档案版本升级到 v3，空对象补全称号与错题本字段', () => {
  assert.equal(USER_VERSION, 3)
  const s = migrateUserState({})
  assert.deepEqual(s.endingTitles, [])
  assert.deepEqual(s.reviewBook, [])
  assert.equal(defaultUserState.version, 3)
})

test('v2 旧档迁移到 v3：保留旧字段并补全 endingTitles / reviewBook', () => {
  const v2 = {
    version: 2,
    name: '老会计',
    coins: 88,
    exp: 120,
    level: 2,
    badges: ['boss'],
    metaUnlockedTalents: ['t1'],
    metaXp: 500,
    metaLevel: 2,
    detective: { totalGames: 3, totalScores: 240, bestScore: 85, streak: 1, badges: ['detective_first'], lastPlayed: null },
  }
  const s = migrateUserState(v2)
  assert.equal(s.version, 3)
  assert.equal(s.name, '老会计')
  assert.equal(s.coins, 88)
  assert.equal(s.exp, 120)
  assert.deepEqual(s.badges, ['boss'])
  assert.deepEqual(s.metaUnlockedTalents, ['t1'])
  assert.equal(s.detective.totalGames, 3)
  assert.deepEqual(s.endingTitles, [])
  assert.deepEqual(s.reviewBook, [])
})

test('endingTitles 去重并过滤非字符串，reviewBook 清洗去重并截断到 100', () => {
  const book = []
  for (let i = 0; i < 120; i++) {
    book.push({
      key: 'k' + i,
      month: (i % 12) + 1,
      desc: '业务' + i,
      wrong: [{ side: 'debit', account: '管理费用', amount: 1 }],
      correct: [{ side: 'debit', account: '管理费用-办公费', amount: 1 }],
      adjusted: false,
      pardoned: false,
      tip: '提示',
    })
  }
  book.push({ key: 'k0', desc: '重复项' })
  const s = migrateUserState({
    endingTitles: ['capitalTycoon', 'capitalTycoon', 7, 'cashKing', null],
    reviewBook: book,
  })
  assert.deepEqual(s.endingTitles, ['capitalTycoon', 'cashKing'])
  assert.equal(s.reviewBook.length, 100)
  assert.equal(s.reviewBook[0].key, 'k0')
  assert.equal(s.reviewBook.filter((x) => x.key === 'k0').length, 1)

  const bad = migrateUserState({ endingTitles: 'capitalTycoon', reviewBook: { a: 1 } })
  assert.deepEqual(bad.endingTitles, [])
  assert.deepEqual(bad.reviewBook, [])
})

test('UserContext 提供 CLEAR_REVIEW_BOOK action 清空 reviewBook', () => {
  const src = readSrc('store/UserContext.jsx')
  assert.ok(/case 'CLEAR_REVIEW_BOOK'/.test(src), '缺少 CLEAR_REVIEW_BOOK case')
  assert.ok(/reviewBook:\s*\[\]/.test(src), 'CLEAR_REVIEW_BOOK 应将 reviewBook 置为空数组')
})

test('Me 页错题本区提供 confirm 清空按钮与空状态去经营按钮', () => {
  const src = readSrc('pages/Me.jsx')
  assert.ok(src.includes('CLEAR_REVIEW_BOOK'), '清空按钮应 dispatch CLEAR_REVIEW_BOOK')
  assert.ok(src.includes('confirm('), '清空错题本前需要 confirm 确认')
  assert.ok(src.includes('清空错题本'), '缺少清空错题本按钮文案')
  assert.ok(src.includes('去经营公司'), '空状态缺少去经营公司的按钮')
  assert.ok(
    /navigate\('\/(game|learn)'\)/.test(src),
    '空状态按钮应跳转到 /game 或 /learn'
  )
  const reviewListSrc = readSrc('components/GameResult/ReviewList.jsx')
  assert.ok(reviewListSrc.includes('emptyAction'), 'ReviewList 应支持空状态操作按钮')
})

test('createDefaultUserState 返回独立副本，RESET 语义不污染默认档案', () => {
  const a = createDefaultUserState()
  const b = createDefaultUserState()
  assert.notEqual(a, b)
  assert.notEqual(a.endingTitles, b.endingTitles)
  assert.notEqual(a.reviewBook, b.reviewBook)
  assert.notEqual(a.detective, b.detective)
  a.endingTitles.push('bankrupt')
  a.reviewBook.push({ key: 'x' })
  a.detective.badges.push('y')
  assert.deepEqual(b.endingTitles, [])
  assert.deepEqual(b.reviewBook, [])
  assert.deepEqual(defaultUserState.endingTitles, [])
  assert.deepEqual(defaultUserState.detective.badges, [])
})
