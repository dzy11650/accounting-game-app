/**
 * 错题复盘：从凭证记录中提取记错的分录，生成可复盘的错题条目。
 * 纯函数，可单测；只映射已有凭证内容，不编造不存在的科目或分录。
 */
export const REVIEW_BOOK_LIMIT = 100

const num = (v, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)

function entrySig(entries) {
  return (Array.isArray(entries) ? entries : [])
    .filter((e) => e && typeof e === 'object')
    .map((e) => `${e.side || ''}:${e.account || ''}:${num(e.amount, 0)}`)
    .sort()
    .join('|')
}

function makeReviewKey(v, index) {
  const month = num(v.month, 0)
  const id = v.id ?? index
  const desc = typeof v.desc === 'string' ? v.desc : ''
  return `m${month}-v${id}-${desc}-${entrySig(v.actual)}=>${entrySig(v.expected)}`
}

function buildTip(v) {
  const actual = Array.isArray(v.actual) ? v.actual : []
  const expected = Array.isArray(v.expected) ? v.expected : []
  const parts = []

  if (actual.length === 0 || actual.length !== expected.length) {
    parts.push('先核对分录笔数与借贷方向：对照正确分录检查是否漏记、重记或借贷写反。')
  } else {
    const sideOf = (list) => list.map((e) => (e && e.side) || '').sort().join(',')
    const accountOf = (list) => list.map((e) => (e && e.account) || '').sort().join(',')
    const pairOf = (list) => list.map((e) => `${(e && e.side) || ''}:${(e && e.account) || ''}`).sort().join(',')
    const amountOf = (list) => list.map((e) => num(e && e.amount, 0).toFixed(2)).sort().join(',')

    const sameAccounts = accountOf(actual) === accountOf(expected)
    if (!sameAccounts) {
      parts.push('科目选择需要复核：对照正确分录，确认每项业务应使用的会计科目。')
    }
    if (pairOf(actual) !== pairOf(expected) && sameAccounts) {
      parts.push('借贷方向可能记反了：先判断业务引起哪项资产、负债或损益增减，再确定借贷方向。')
    }
    if (sideOf(actual) !== sideOf(expected) && !sameAccounts) {
      parts.push('同时检查借贷方向是否与业务增减一致。')
    }
    if (amountOf(actual) !== amountOf(expected)) {
      parts.push('金额需要复核：把业务原始凭证金额与正确分录逐项比对，注意含税与不含税口径。')
    }
    if (parts.length === 0) {
      parts.push('先核对业务原始凭证的金额、科目和借贷方向，再对照正确分录逐项检查。')
    }
  }

  if (v.adjustDone === true) {
    parts.push('已补做调整分录，月末结账前记得复核调整是否入账。')
  } else if (v.pardoned === true) {
    parts.push('本笔已核销/自动修正，仍建议记住正确分录。')
  } else {
    parts.push('本笔尚未做调整分录，复盘时重点掌握正确分录。')
  }

  return parts.join(' ')
}

/**
 * 从 sim（或凭证数组）提取 correct === false 的错账，映射为复盘条目。
 * 无错账返回 []。
 */
export function extractReviewItems(input) {
  const vouchers = Array.isArray(input)
    ? input
    : input && Array.isArray(input.vouchers)
      ? input.vouchers
      : []

  const items = []
  vouchers.forEach((v, index) => {
    if (!v || typeof v !== 'object' || v.correct !== false) return
    items.push({
      key: makeReviewKey(v, index),
      month: num(v.month, 0),
      desc: typeof v.desc === 'string' ? v.desc : '',
      wrong: Array.isArray(v.actual) ? [...v.actual] : [],
      correct: Array.isArray(v.expected) ? [...v.expected] : [],
      adjusted: v.adjustDone === true,
      pardoned: v.pardoned === true,
      tip: buildTip(v),
    })
  })
  return items
}

function sanitizeReviewItem(item) {
  if (!item || typeof item !== 'object') return null
  const month = num(item.month, 0)
  const desc = typeof item.desc === 'string' ? item.desc : ''
  const wrong = Array.isArray(item.wrong) ? item.wrong.filter((e) => e && typeof e === 'object').map((e) => ({ ...e })) : []
  const correct = Array.isArray(item.correct) ? item.correct.filter((e) => e && typeof e === 'object').map((e) => ({ ...e })) : []
  const key = typeof item.key === 'string' && item.key
    ? item.key
    : `m${month}-${desc}-${entrySig(wrong)}=>${entrySig(correct)}`
  const tip = typeof item.tip === 'string' && item.tip
    ? item.tip
    : '对照正确分录，复核借贷方向、科目选择与金额。'
  return {
    key,
    month,
    desc,
    wrong,
    correct,
    adjusted: item.adjusted === true,
    pardoned: item.pardoned === true,
    tip,
  }
}

/**
 * 合并错题本：按 key 去重，incoming（本局新错题）优先并排在最前，长度上限默认 100。
 */
export function mergeReviewBook(existing, incoming, { limit = REVIEW_BOOK_LIMIT } = {}) {
  const cap = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : REVIEW_BOOK_LIMIT
  const merged = []
  const indexByKey = new Map()

  const push = (list, overwrite = false) => {
    if (!Array.isArray(list)) return
    list.forEach((raw) => {
      const item = sanitizeReviewItem(raw)
      if (!item) return
      if (indexByKey.has(item.key)) {
        if (overwrite) merged[indexByKey.get(item.key)] = item
        return
      }
      indexByKey.set(item.key, merged.length)
      merged.push(item)
    })
  }

  push(incoming, true)
  push(existing, false)
  return merged.slice(0, cap)
}

/** 清洗旧存档里的错题本字段：去非法项、去重、截断上限 */
export function normalizeReviewBook(input, limit = REVIEW_BOOK_LIMIT) {
  return mergeReviewBook([], input, { limit })
}
