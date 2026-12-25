/**
 * 用户档案持久化：默认值 + 版本号 + 迁移/校验（纯函数，可单测）
 */
import { REVIEW_BOOK_LIMIT, normalizeReviewBook } from './review.js'

export const USER_STORAGE_KEY = 'accounting_game_user_v1'
export const USER_VERSION = 3

export const defaultDetective = {
  totalGames: 0,
  totalScores: 0,
  bestScore: 0,
  streak: 0,
  badges: [],
  lastPlayed: null,
}

export const defaultUserState = {
  version: USER_VERSION,
  name: '小会计',
  avatar: '🐱',
  coins: 0,
  exp: 0,
  level: 1,
  tier: 'primary', // primary | middle | senior
  completedLevels: [], // 历史保留字段（兼容）
  badges: [], // badge ids earned
  gameBestProfit: 0,
  companiesRun: [], // 已体验的公司类型 id
  runHistory: [], // 每局通关记录 { coId, coName, profit, stars, months, date }

  // —— 局外成长（meta-progression）——
  metaUnlockedTalents: [], // 用局外金币购买、永久解锁的天赋 id
  metaXp: 0, // 局外经验
  metaLevel: 1, // 局外等级 = floor(metaXp/500)+1

  // —— 财务侦探战绩 ——
  detective: { ...defaultDetective },

  // —— 多结局称号图鉴 & 错题本（v3）——
  endingTitles: [], // 已解锁结局称号 id
  reviewBook: [], // 错题复盘记录（上限 REVIEW_BOOK_LIMIT）
}

/** 返回一份全新的默认档案（避免共享数组引用被污染） */
export function createDefaultUserState() {
  return {
    ...defaultUserState,
    completedLevels: [],
    badges: [],
    companiesRun: [],
    runHistory: [],
    metaUnlockedTalents: [],
    endingTitles: [],
    reviewBook: [],
    detective: { ...defaultDetective, badges: [] },
  }
}

const TIERS = new Set(['primary', 'middle', 'senior'])

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const num = (v, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)
const str = (v, fallback = '') => (typeof v === 'string' && v ? v : fallback)
const strArray = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [])

/**
 * 把旧版/残缺/损坏的用户档案迁移为当前结构；无法恢复时返回 null。
 * 支持对象或 JSON 字符串。
 */
export function migrateUserState(input) {
  let raw = input
  if (typeof input === 'string') {
    try {
      raw = JSON.parse(input)
    } catch {
      return null
    }
  }
  if (!isObject(raw)) return null

  const exp = num(raw.exp, 0)
  const metaXp = num(raw.metaXp, 0)
  const det = isObject(raw.detective) ? raw.detective : {}

  return {
    ...defaultUserState,
    ...raw,
    version: USER_VERSION,
    name: str(raw.name, defaultUserState.name),
    avatar: str(raw.avatar, defaultUserState.avatar),
    coins: num(raw.coins, 0),
    exp,
    level: num(raw.level, Math.floor(exp / 100) + 1) || 1,
    tier: TIERS.has(raw.tier) ? raw.tier : defaultUserState.tier,
    completedLevels: strArray(raw.completedLevels),
    badges: strArray(raw.badges),
    gameBestProfit: num(raw.gameBestProfit, 0),
    companiesRun: strArray(raw.companiesRun),
    runHistory: Array.isArray(raw.runHistory) ? raw.runHistory.filter(isObject) : [],
    metaUnlockedTalents: strArray(raw.metaUnlockedTalents),
    metaXp,
    metaLevel: num(raw.metaLevel, Math.floor(metaXp / 500) + 1) || 1,
    detective: {
      totalGames: num(det.totalGames, 0),
      totalScores: num(det.totalScores, 0),
      bestScore: num(det.bestScore, 0),
      streak: num(det.streak, 0),
      badges: strArray(det.badges),
      lastPlayed: typeof det.lastPlayed === 'string' ? det.lastPlayed : null,
    },
    endingTitles: [...new Set(strArray(raw.endingTitles))],
    reviewBook: normalizeReviewBook(raw.reviewBook, REVIEW_BOOK_LIMIT),
  }
}
