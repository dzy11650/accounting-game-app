/**
 * 多结局称号：根据一局结算结果与终局状态计算唯一结局称号。
 * 纯函数，可单测；result / sim 字段缺失时安全兜底。
 */

export const ENDINGS = [
  {
    id: 'bankrupt',
    name: '破产清算',
    emoji: '💸',
    desc: '现金链断裂，经营未能持续。整理错题、复盘现金流，下次再战！',
    rarity: 'common',
  },
  {
    id: 'zeroErrorMaster',
    name: '零差错大师',
    emoji: '✨',
    desc: '硬核模式下一笔分录都没记错，账簿干净得像教科书。',
    rarity: 'legendary',
  },
  {
    id: 'integrityModel',
    name: '诚信楷模',
    emoji: '🤝',
    desc: '坚持合规经营、按时纳税，连续经营满一年且账本与口碑双清白。',
    rarity: 'legendary',
  },
  {
    id: 'contractMaster',
    name: '契约大师',
    emoji: '📜',
    desc: '月度经营契约全部达成，说到做到，是供应商和银行最信任的掌柜。',
    rarity: 'epic',
  },
  {
    id: 'capitalTycoon',
    name: '资本大鳄',
    emoji: '🐋',
    desc: '净利润突破 ¥500 万，资本运作与盈利能力令人侧目。',
    rarity: 'legendary',
  },
  {
    id: 'cashKing',
    name: '现金为王',
    emoji: '💰',
    desc: '账上现金充裕，现金流安全垫厚实，从容应对每一次波动。',
    rarity: 'epic',
  },
  {
    id: 'complianceModel',
    name: '合规标兵',
    emoji: '🛡️',
    desc: '全程不碰邪道、合规度优秀，税务与内控都经得起检查。',
    rarity: 'rare',
  },
  {
    id: 'steadyOwner',
    name: '稳健掌柜',
    emoji: '🏪',
    desc: '低杠杆、稳经营，星级与风险控制都在线，生意细水长流。',
    rarity: 'rare',
  },
  {
    id: 'adventurePioneer',
    name: '冒险先锋',
    emoji: '🚀',
    desc: '敢借力、敢扩张，用高收益覆盖高风险，闯出自己的一片天。',
    rarity: 'rare',
  },
  {
    id: 'comebackKing',
    name: '逆风翻盘',
    emoji: '🌈',
    desc: '一度承压甚至亏损，却靠调整与坚持把公司带回安全线。',
    rarity: 'epic',
  },
  {
    id: 'juniorApprentice',
    name: '初级会计学徒',
    emoji: '🌱',
    desc: '完成了一局完整经营，基础扎实，继续积累经验向更高称号进发。',
    rarity: 'common',
  },
]

const ENDING_MAP = new Map(ENDINGS.map((e) => [e.id, e]))

const num = (v, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)
const clampScore = (v) => Math.max(0, Math.min(100, num(v, 0)))

export function getEnding(id) {
  return ENDING_MAP.get(id) || ENDING_MAP.get('juniorApprentice')
}

/** 防御式读取契约统计（可能来自并行契约任务，字段可缺省） */
function readContractStats(result, sim) {
  const cs = (result && result.contractStats) || (sim && sim.contractStats) || null
  if (cs && typeof cs === 'object') {
    const total = Math.max(0, Math.floor(num(cs.total, 0)))
    const done = Math.max(0, Math.floor(num(cs.done, 0)))
    if (total > 0) return { done: Math.min(done, total), total }
  }
  const hist = Array.isArray(sim && sim.contractHistory) ? sim.contractHistory : []
  if (hist.length > 0) {
    const done = hist.filter(
      (h) => h && (h.achieved === true || h.status === 'achieved' || h.status === 'done')
    ).length
    return { done, total: hist.length }
  }
  return { done: 0, total: 0 }
}

/** 统计记错的分录数：优先凭证明细，其次 errors 列表 */
function countWrongVouchers(sim) {
  const vouchers = Array.isArray(sim && sim.vouchers) ? sim.vouchers : []
  const wrongFromVouchers = vouchers.filter((v) => v && v.correct === false).length
  const errors = Array.isArray(sim && sim.errors) ? sim.errors.length : 0
  return Math.max(wrongFromVouchers, errors)
}

/**
 * 计算本局唯一结局称号。优先级从上到下，先命中先返回：
 * 1. 失败/破产 → 2. 硬核零差错 → 3. 诚信楷模 → 4. 契约大师 →
 * 5. 资本大鳄 → 6. 现金为王 → 7. 合规标兵 → 8. 稳健掌柜 →
 * 9. 冒险先锋 → 10. 逆风翻盘 → 11. 初级会计学徒（兜底）
 */
export function evaluateEnding(result, sim) {
  const r = result && typeof result === 'object' ? result : null
  const s = sim && typeof sim === 'object' ? sim : {}
  if (!r) return getEnding('juniorApprentice')

  const ok = r.ok === true && r.failed !== true
  const profit = num(r.profit, 0)
  const cash = num(r.cash, 0)
  const stars = Math.max(0, Math.min(3, Math.floor(num(r.stars, 0))))
  const scores = r.scores && typeof r.scores === 'object' ? r.scores : {}
  const compliance = clampScore(scores.compliance)
  const profitScore = clampScore(scores.profit)
  const riskScore = clampScore(scores.risk)

  const evilCount = Math.max(0, num(s.evilCount, 0))
  const month = Math.max(0, num(s.month, 0))
  const difficulty = typeof s.difficulty === 'string' ? s.difficulty : 'easy'
  const vouchers = Array.isArray(s.vouchers) ? s.vouchers : []
  const wrongVouchers = countWrongVouchers(s)
  const contract = readContractStats(r, s)

  if (!ok || cash < 0) return getEnding('bankrupt')

  if (difficulty === 'hardcore' && vouchers.length > 0 && wrongVouchers === 0) {
    return getEnding('zeroErrorMaster')
  }

  if (
    evilCount === 0 &&
    compliance >= 100 &&
    month >= 12 &&
    profit > 0 &&
    (contract.total === 0 || contract.done >= contract.total)
  ) {
    return getEnding('integrityModel')
  }

  if (contract.total >= 2 && contract.done >= contract.total) {
    return getEnding('contractMaster')
  }

  if (profit >= 500) return getEnding('capitalTycoon')

  if (cash >= 100 && cash >= Math.max(0, profit)) return getEnding('cashKing')

  if (evilCount === 0 && compliance >= 85) return getEnding('complianceModel')

  if (stars >= 2 && riskScore >= 70 && profit >= 0) return getEnding('steadyOwner')

  if (profitScore >= 85 && riskScore <= 65) return getEnding('adventurePioneer')

  if (profit < 0 || num(s.rescues, 0) > 0) return getEnding('comebackKing')

  return getEnding('juniorApprentice')
}
