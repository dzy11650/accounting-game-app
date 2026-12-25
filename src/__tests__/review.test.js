import test from 'node:test'
import assert from 'node:assert/strict'
import { extractReviewItems, mergeReviewBook, normalizeReviewBook, REVIEW_BOOK_LIMIT } from '../lib/review.js'

const mk = (over = {}) => ({
  id: 1,
  month: 2,
  desc: '支付办公费',
  actual: [
    { side: 'debit', account: '管理费用-办公费', amount: 5 },
    { side: 'credit', account: '银行存款', amount: 5 },
  ],
  expected: [
    { side: 'debit', account: '管理费用-办公费', amount: 5 },
    { side: 'credit', account: '银行存款', amount: 5 },
  ],
  correct: true,
  ...over,
})

test('无错账返回空数组', () => {
  assert.deepEqual(extractReviewItems({ vouchers: [] }), [])
  assert.deepEqual(extractReviewItems({ vouchers: [mk()] }), [])
  assert.deepEqual(extractReviewItems(null), [])
  assert.deepEqual(extractReviewItems({}), [])
  assert.deepEqual(extractReviewItems([]), [])
})

test('提取 correct===false 的错账并映射为复盘条目', () => {
  const v2 = mk({
    id: 2,
    month: 3,
    desc: '支付房租',
    actual: [
      { side: 'debit', account: '管理费用-办公费', amount: 8 },
      { side: 'credit', account: '银行存款', amount: 8 },
    ],
    expected: [
      { side: 'debit', account: '管理费用-房租', amount: 8 },
      { side: 'credit', account: '银行存款', amount: 8 },
    ],
    correct: false,
    adjustDone: true,
  })
  const v3 = mk({
    id: 3,
    month: 4,
    desc: '销售收款',
    actual: [
      { side: 'debit', account: '银行存款', amount: 10 },
      { side: 'credit', account: '主营业务收入', amount: 10 },
    ],
    expected: [
      { side: 'debit', account: '银行存款', amount: 12 },
      { side: 'credit', account: '主营业务收入', amount: 12 },
    ],
    correct: false,
    pardoned: true,
  })
  const items = extractReviewItems({ vouchers: [mk(), v2, v3] })
  assert.equal(items.length, 2)
  const [a, b] = items
  assert.equal(a.month, 3)
  assert.equal(a.desc, '支付房租')
  assert.deepEqual(a.wrong, v2.actual)
  assert.deepEqual(a.correct, v2.expected)
  assert.equal(a.adjusted, true)
  assert.equal(a.pardoned, false)
  assert.equal(typeof a.key, 'string')
  assert.ok(a.key.length > 0)
  assert.equal(typeof a.tip, 'string')
  assert.ok(a.tip.length > 0)
  assert.ok(a.tip.includes('科目'))
  assert.ok(a.tip.includes('调整分录'))

  assert.equal(b.adjusted, false)
  assert.equal(b.pardoned, true)
  assert.ok(b.tip.includes('金额'))
  assert.ok(b.tip.includes('核销'))

  // 也支持直接传凭证数组，且 key 稳定
  const fromArray = extractReviewItems([mk(), v2, v3])
  assert.deepEqual(fromArray.map((x) => x.key), items.map((x) => x.key))
})

test('tip 只给稳妥复盘提示：借贷方向 / 科目 / 金额 / 笔数', () => {
  const reversed = mk({
    correct: false,
    actual: [
      { side: 'debit', account: '银行存款', amount: 5 },
      { side: 'credit', account: '管理费用-办公费', amount: 5 },
    ],
  })
  const t1 = extractReviewItems({ vouchers: [reversed] })[0]
  assert.ok(t1.tip.includes('借贷方向'))

  const missingLine = mk({
    correct: false,
    actual: [{ side: 'debit', account: '管理费用-办公费', amount: 5 }],
  })
  const t2 = extractReviewItems({ vouchers: [missingLine] })[0]
  assert.ok(t2.tip.includes('分录笔数'))

  const amountOff = mk({
    correct: false,
    actual: [
      { side: 'debit', account: '管理费用-办公费', amount: 6 },
      { side: 'credit', account: '银行存款', amount: 6 },
    ],
  })
  const t3 = extractReviewItems({ vouchers: [amountOff] })[0]
  assert.ok(t3.tip.includes('金额'))
  assert.ok(t3.tip.includes('尚未做调整分录'))
  // 不编造科目：提示中不出现业务科目名
  assert.equal(t3.tip.includes('管理费用'), false)
})

test('mergeReviewBook 按 key 去重、新错题在前、可设上限', () => {
  const wrongA = mk({ id: 1, desc: '业务A', correct: false })
  const wrongB = mk({ id: 2, desc: '业务B', correct: false })
  const wrongC = mk({ id: 3, desc: '业务C', correct: false })
  const a = extractReviewItems({ vouchers: [wrongA] })[0]
  const b = extractReviewItems({ vouchers: [wrongB] })[0]
  const c = extractReviewItems({ vouchers: [wrongC] })[0]

  const merged = mergeReviewBook([a], [a, b])
  assert.equal(merged.length, 2)
  assert.deepEqual(merged.map((x) => x.desc), ['业务A', '业务B'])

  // incoming 中的新状态覆盖旧记录
  const updatedA = { ...a, adjusted: true, tip: '已补做调整分录' }
  const merged2 = mergeReviewBook([a, b], [updatedA])
  assert.equal(merged2.length, 2)
  assert.equal(merged2.find((x) => x.key === a.key).adjusted, true)
  assert.equal(merged2.find((x) => x.key === a.key).tip, '已补做调整分录')

  // 长度上限
  const limited = mergeReviewBook([a, b], [c], { limit: 2 })
  assert.equal(limited.length, 2)
  assert.deepEqual(limited.map((x) => x.desc), ['业务C', '业务A'])

  // 非法输入与残缺条目安全处理
  assert.deepEqual(mergeReviewBook(null, undefined), [])
  const sanitized = normalizeReviewBook([
    { key: 'k1', desc: '缺字段', wrong: 'bad' },
    null,
    7,
    { key: 'k1', desc: '重复' },
  ])
  assert.equal(sanitized.length, 1)
  assert.equal(sanitized[0].key, 'k1')
  assert.deepEqual(sanitized[0].wrong, [])
  assert.deepEqual(sanitized[0].correct, [])
  assert.equal(typeof sanitized[0].tip, 'string')
})

test('mergeReviewBook 默认上限为 100 条', () => {
  assert.equal(REVIEW_BOOK_LIMIT, 100)
  const incoming = []
  for (let i = 0; i < 130; i++) {
    incoming.push({
      key: 'k' + i,
      month: i % 12 + 1,
      desc: '业务' + i,
      wrong: [],
      correct: [],
      adjusted: false,
      pardoned: false,
      tip: '复盘提示',
    })
  }
  const merged = mergeReviewBook([], incoming)
  assert.equal(merged.length, 100)
  assert.equal(merged[0].key, 'k0')
  assert.equal(merged[99].key, 'k99')
})
