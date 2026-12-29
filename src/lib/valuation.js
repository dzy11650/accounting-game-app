/**
 * 公司估值结算（纯函数）
 *
 * 估值 = max(0, 净利润) × 倍数；倍数按 build 形态模板平滑加权得到：
 * - growth：高营收增速的成长型公司（模板 12×）
 * - profit：高毛利的盈利型公司（模板 9×）
 * - assetHeavy：重资产、低周转型公司（模板 6×）
 * 标签用 argmax + 固定 tie-break；倍数用分数 softmax 加权，保证标签边界附近估值连续不跳变。
 */
const num = (v, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const round2 = (v) => Math.round((num(v) + Number.EPSILON) * 100) / 100

export const VALUATION_TEMPLATES = {
  growth: { id: 'growth', name: '高成长', multiple: 12, desc: '营收持续扩张，市场给予成长溢价' },
  profit: { id: 'profit', name: '高盈利', multiple: 9, desc: '毛利扎实、盈利质量高' },
  assetHeavy: { id: 'assetHeavy', name: '重资产', multiple: 6, desc: '资产沉淀多、周转变慢，估值更保守' },
}

// 星级阈值（单位：万，按难度系数缩放）：
// 普通经营净利约 30~100 万 → 估值约 300~1000 万（1~2 星）；
// Build 乘区叠满后估值可达数千万至上亿（3 星）。
const STAR_THRESHOLDS = [100, 600, 2000]
const DIFFICULTY_VALUATION_FACTOR = { easy: 1, hard: 1.5, hardcore: 2 }

export function buildArchetypeScores(metrics = {}) {
  const m = metrics && typeof metrics === 'object' ? metrics : {}
  const revenueGrowth = num(m.revenueGrowth, 0)
  const grossMargin = num(m.grossMargin, 0)
  const assetTurnover = num(m.assetTurnover, 0)
  // 归一化到 0~1，区间边缘饱和，避免极端值造成抖动
  return {
    growth: clamp((revenueGrowth + 0.2) / 0.8, 0, 1),
    profit: clamp((grossMargin - 0.1) / 0.55, 0, 1),
    assetHeavy: clamp((1 - assetTurnover) / 1.2, 0, 1),
  }
}

export function classifyBuild(metrics = {}) {
  const s = buildArchetypeScores(metrics)
  // 固定 tie-break 顺序：profit > growth > assetHeavy
  if (s.profit >= s.growth && s.profit >= s.assetHeavy) return 'profit'
  if (s.growth >= s.assetHeavy) return 'growth'
  return 'assetHeavy'
}

function smoothMultiple(scores) {
  const T = 0.15
  const keys = Object.keys(VALUATION_TEMPLATES)
  const max = Math.max(...keys.map((k) => scores[k]))
  const exps = keys.map((k) => Math.exp((scores[k] - max) / T))
  const sum = exps.reduce((a, b) => a + b, 0) || 1
  return round2(keys.reduce((acc, k, i) => acc + (exps[i] / sum) * VALUATION_TEMPLATES[k].multiple, 0))
}

export function formatValuation(v) {
  const value = Math.max(0, num(v, 0))
  if (value < 0.01) return '¥0'
  if (value >= 10000) return `¥${(value / 10000).toFixed(2)}亿`
  if (value >= 100) return `¥${Math.round(value).toLocaleString('zh-CN')}万`
  return `¥${value.toFixed(1)}万`
}

export function formatCompactNumber(n) {
  const v = Math.max(0, num(n, 0))
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`
  if (v >= 1e6) return `$${(v / 1e6).toFixed(2)}M`
  if (v >= 1e3) return `$${(v / 1e3).toFixed(1)}K`
  return `$${Math.round(v)}`
}

export function computeValuation(metrics = {}) {
  const m = metrics && typeof metrics === 'object' ? metrics : {}
  const netProfit = round2(Math.max(0, num(m.netProfit, 0)))
  const scores = buildArchetypeScores(m)
  const archetype = classifyBuild(m)
  const template = VALUATION_TEMPLATES[archetype]
  const multiple = smoothMultiple(scores)
  const valuation = round2(netProfit * multiple)
  return {
    archetype,
    archetypeName: template.name,
    templateId: template.id,
    multiple,
    netProfit,
    valuation,
    formatted: formatValuation(valuation),
    breakdown: {
      growthScore: round2(scores.growth * 100),
      profitScore: round2(scores.profit * 100),
      assetScore: round2(scores.assetHeavy * 100),
      templateMultiple: template.multiple,
      formula: `净利润 ${netProfit}万 × 平滑倍数 ${multiple}×`,
    },
  }
}

export function starsFromValuation(valuation, difficulty = 'easy') {
  const v = Math.max(0, num(valuation, 0))
  const factor = DIFFICULTY_VALUATION_FACTOR[difficulty] ?? 1
  let stars = 0
  for (const t of STAR_THRESHOLDS) {
    if (v >= t * factor) stars++
  }
  return stars
}
