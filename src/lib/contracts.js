/**
 * 月度经营契约（仅第七章「持续经营」loop 月循环生效）
 *
 * 纯函数模块：不读写 React / localStorage，也不修改传入的 sim 或 contract。
 * 月初由 rollContract 发 1 张契约，月末结账后由 evaluateContract 自动判定：
 *   - 达成：发局外奖励（金币 / 经验 / 局外经验，由 Game.jsx 通过 useUser dispatch 发放）
 *   - 未达成：只记录，不扣容错、不罚款
 *
 * 目标值统一按公司 economics（dealSize / margin / rent / salary）、
 * 当前规模 scale 与难度经济系数（diffEcon + 难度档）缩放，保证：
 *   - 简单模式可达（目标更低，固定成本折扣更友好）
 *   - 困难 / 硬核有挑战（目标更高、毛利与固定成本系数更严）
 *   - 任意残缺 sim 下 target 均为有限非负数（不出现负数 / NaN）
 */

const DIFF_FACTOR = { easy: 0.85, hard: 1.05, hardcore: 1.15 }
const GROWTH_RATE = { easy: 0.05, hard: 0.08, hardcore: 0.12 }
const CASH_RATIO = { easy: 0.65, hard: 0.85, hardcore: 0.95 }

const num = (v, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)
const round1 = (v) => Math.round((num(v) + Number.EPSILON) * 10) / 10
const round2 = (v) => Math.round((num(v) + Number.EPSILON) * 100) / 100
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

function lastHistory(sim) {
  const h = sim && Array.isArray(sim.history) ? sim.history : []
  for (let i = h.length - 1; i >= 0; i--) {
    if (h[i] && typeof h[i] === 'object') return h[i]
  }
  return null
}

function countWrongVouchers(sim) {
  if (sim && Array.isArray(sim.vouchers)) {
    return sim.vouchers.filter((v) => v && v.correct === false).length
  }
  if (sim && Array.isArray(sim.errors)) return sim.errors.length
  return 0
}

/** 从 sim 读取计算契约目标值所需的经营指标（全部防御式兜底） */
function readMetrics(sim) {
  const s = sim && typeof sim === 'object' ? sim : {}
  const co = s.co && typeof s.co === 'object' ? s.co : {}
  const eco = co.economics && typeof co.economics === 'object' ? co.economics : {}
  const diffEcon = s.diffEcon && typeof s.diffEcon === 'object' ? s.diffEcon : {}
  const difficulty = typeof s.difficulty === 'string' ? s.difficulty : ''
  const factor = DIFF_FACTOR[difficulty] ?? 1

  const scale = Math.max(0.1, num(s.scale, 1))
  const dealSize = Math.max(0.1, num(eco.dealSize, 2))
  const marginBase = Math.max(0.02, num(eco.margin, 0.3))
  const marginMult = Math.max(0.05, num(diffEcon.marginMult, 1))
  const costMult = Math.max(0.05, num(diffEcon.costMult, 1))
  const margin = clamp(marginBase * marginMult, 0.02, 0.95)

  const rent = Math.max(0, num(eco.rent, 0))
  const salary = Math.max(0, num(eco.salary, 0))
  const fixedMonthly = round1((rent + salary) * scale * costMult)
  const baseSale = dealSize * scale // 单笔标准销售规模（万）

  const balances = s.balances && typeof s.balances === 'object' ? s.balances : {}
  const cash = num(balances['银行存款'], 0)
  const profit = num(balances['本年利润'], 0)
  const cumSales = num(s.cumSales, 0)
  const evilCount = num(s.evilCount, 0)
  const prev = lastHistory(s)
  const prevRevenue = prev ? Math.max(0, num(prev.revenue, 0)) : 0

  return {
    difficulty, factor, scale, dealSize, margin, fixedMonthly, baseSale,
    cash, profit, cumSales, evilCount, prevRevenue,
  }
}

function makeReward(coins, exp, metaXp) {
  return {
    coins,
    exp,
    metaXp,
    label: `金币 +${coins} · 经验 +${exp} · 局外经验 +${metaXp}`,
  }
}

function buildTemplates(sim, m) {
  const growthRate = GROWTH_RATE[m.difficulty] ?? 0.08
  const cashRatio = CASH_RATIO[m.difficulty] ?? 0.85

  // 1) 本月新增销售收入：约 2 笔标准销售 × 难度系数（简单 1.7 笔、困难 2.1 笔、硬核 2.3 笔）
  const salesTarget = round1(Math.max(0.5, m.baseSale * 2 * m.factor))

  // 2) 本月新增净利润：约 2 笔标准销售毛利的一半 × 难度系数；下限 0.4 万避免目标为负
  const profitTarget = round1(Math.max(0.4, m.baseSale * m.margin * 0.5 * m.factor))

  // 3) 月末现金安全线：保留月初现金的 65% / 85% / 95%，并覆盖半个月固定费用
  const cashTarget = round1(Math.max(2, Math.max(0, m.cash) * cashRatio + m.fixedMonthly * 0.5))

  // 4) 营收环比增长：对比 sim.history 上月 revenue；无上月可比时回退到单笔标准销售目标
  const prevRevenue = m.prevRevenue > 0 ? round2(m.prevRevenue) : 0
  const growthTarget = prevRevenue > 0
    ? round1(Math.max(0.1, prevRevenue * (1 + growthRate)))
    : round1(Math.max(0.5, m.baseSale * m.factor))

  return [
    {
      kind: 'sales',
      title: '营收冲刺',
      desc: `本月新增销售收入达到 ¥${salesTarget}万（按累计营收增量核算，含现销与订单收入）`,
      target: salesTarget,
      unit: '万',
      baseline: { cumSales: round2(m.cumSales) },
      reward: makeReward(30, 20, 15),
    },
    {
      kind: 'profit',
      title: '盈利达标',
      desc: `本月新增净利润达到 ¥${profitTarget}万（以月初「本年利润」为起点计增量，收入费用按权责发生制确认）`,
      target: profitTarget,
      unit: '万',
      baseline: { profit: round2(m.profit) },
      reward: makeReward(35, 25, 20),
    },
    {
      kind: 'cash',
      title: '现金安全线',
      desc: `月末「银行存款」不低于 ¥${cashTarget}万，留足支付房租、工资与税款的现金安全垫`,
      target: cashTarget,
      unit: '万',
      baseline: { cash: round2(m.cash) },
      reward: makeReward(25, 20, 15),
    },
    {
      kind: 'compliance',
      title: '零差错合规',
      desc: '本月零差错合规经营：新增错账凭证 0 笔，且不触碰任何邪道操作（拖欠工资、税务违规等）',
      target: 0,
      unit: '次',
      baseline: { failedVouchers: countWrongVouchers(sim), evilCount: m.evilCount },
      reward: makeReward(40, 25, 20),
    },
    {
      kind: 'growth',
      title: '营收环比增长',
      desc: prevRevenue > 0
        ? `本月营业收入较上月（¥${prevRevenue}万）环比增长，达到 ¥${growthTarget}万以上`
        : `本月营业收入达到 ¥${growthTarget}万以上（暂无上月可比营收，按本月目标考核）`,
      target: growthTarget,
      unit: '万',
      baseline: { prevRevenue },
      reward: makeReward(35, 25, 20),
    },
  ]
}

/**
 * 月初发放 1 张月度经营契约（可注入 rng 复现）
 * @param {object} sim 当前游戏状态
 * @param {{ rng?: () => number }} [options] rng 返回 [0,1) 的随机数
 * @returns {{ id:string, kind:string, title:string, desc:string, target:number, unit:string,
 *   reward:{coins:number,exp:number,metaXp:number,label:string}, baseline:object, month:number, status:string }}
 */
export function rollContract(sim, { rng = Math.random } = {}) {
  const s = sim && typeof sim === 'object' ? sim : {}
  const month = Math.max(0, Math.round(num(s.month, 0)))
  const m = readMetrics(s)
  const pool = buildTemplates(s, m)
  const r = typeof rng === 'function' ? rng() : Math.random()
  const idx = clamp(Math.floor(num(r, 0) * pool.length), 0, pool.length - 1)
  const tpl = pool[idx]
  const target = Math.max(0, round2(num(tpl.target, 0)))
  return {
    id: `contract_${tpl.kind}_m${month}`,
    kind: tpl.kind,
    title: tpl.title,
    desc: tpl.desc,
    target,
    unit: tpl.unit || '万',
    reward: { ...tpl.reward },
    baseline: { ...tpl.baseline },
    month,
    status: 'active',
  }
}

/**
 * 月末结账后判定契约（纯函数，不修改入参）
 * @returns {{ achieved: boolean, progress: number, detail: string }}
 *   progress 为 0~100 的整数百分比（达成即 100），便于进度条与统计使用。
 */
export function evaluateContract(contract, sim) {
  if (!contract || typeof contract !== 'object') {
    return { achieved: false, progress: 0, detail: '暂无有效契约' }
  }
  const s = sim && typeof sim === 'object' ? sim : {}
  const balances = s.balances && typeof s.balances === 'object' ? s.balances : {}
  const target = Math.max(0, num(contract.target, 0))
  const baseline = contract.baseline && typeof contract.baseline === 'object' ? contract.baseline : {}
  const kind = contract.kind

  // 未达成时进度最高 99，避免「差 0.01 却显示 100% 未达成」的显示矛盾
  const progressOf = (value, achieved) => {
    if (achieved) return 100
    if (!(target > 0)) return 0
    return clamp(Math.round((value / target) * 100), 0, 99)
  }

  if (kind === 'sales') {
    const start = num(baseline.cumSales, 0)
    const delta = round2(Math.max(0, num(s.cumSales, 0) - start))
    const achieved = delta >= target
    const progress = progressOf(delta, achieved)
    return { achieved, progress, detail: `本月新增销售收入 ¥${delta}万 / 目标 ¥${target}万` }
  }

  if (kind === 'profit') {
    const start = num(baseline.profit, 0)
    const delta = round2(num(balances['本年利润'], 0) - start)
    const achieved = delta >= target
    const progress = progressOf(delta, achieved)
    return { achieved, progress, detail: `本月新增净利润 ¥${delta}万 / 目标 ¥${target}万` }
  }

  if (kind === 'cash') {
    const cash = round2(num(balances['银行存款'], 0))
    const achieved = cash >= target
    const progress = progressOf(cash, achieved)
    return { achieved, progress, detail: `月末银行存款 ¥${cash}万 / 安全线 ¥${target}万` }
  }

  if (kind === 'compliance') {
    const baseWrong = Math.max(0, Math.round(num(baseline.failedVouchers, 0)))
    const newWrong = Math.max(0, countWrongVouchers(s) - baseWrong)
    const baseEvil = Math.max(0, Math.round(num(baseline.evilCount, 0)))
    const newEvil = Math.max(0, Math.round(num(s.evilCount, 0) - baseEvil))
    const achieved = newWrong === 0 && newEvil === 0
    return {
      achieved,
      progress: achieved ? 100 : 0,
      detail: `新增错账 ${newWrong} 笔 · 新增邪道 ${newEvil} 次（目标均为 0）`,
    }
  }

  if (kind === 'growth') {
    const prev = num(baseline.prevRevenue, 0)
    const last = lastHistory(s)
    const current = Math.max(0, round2(last ? num(last.revenue, 0) : 0))
    const achieved = current >= target
    const progress = progressOf(current, achieved)
    const baseText = prev > 0 ? `（上月 ¥${prev}万）` : ''
    return { achieved, progress, detail: `本月营业收入 ¥${current}万${baseText} / 目标 ¥${target}万` }
  }

  return { achieved: false, progress: 0, detail: '未知契约类型' }
}

/**
 * 汇总契约历史：用于 sim.contractStats 与结算数据结果
 * 兼容 { achieved } 或 { status: 'achieved' } 两种记录形态。
 * @returns {{ done:number, total:number, rate:number }} rate 为 0~100 整数百分比
 */
export function summarizeContractHistory(history) {
  const list = Array.isArray(history) ? history.filter((h) => h && typeof h === 'object') : []
  const total = list.length
  let done = 0
  for (const h of list) {
    const nested = h.contract && typeof h.contract === 'object' ? h.contract : null
    if (
      h.achieved === true ||
      h.status === 'achieved' ||
      (nested && (nested.achieved === true || nested.status === 'achieved'))
    ) {
      done += 1
    }
  }
  return { done, total, rate: total > 0 ? Math.round((done / total) * 100) : 0 }
}
