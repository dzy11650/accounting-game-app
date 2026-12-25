import React from 'react'

const fmtAmount = (v) => {
  const n = Number(v)
  if (!Number.isFinite(n)) return '—'
  return Number(n.toFixed(2)).toString()
}

export function EntryLines({ entries }) {
  const list = Array.isArray(entries) ? entries : []
  if (list.length === 0) {
    return <div style={{ color: 'var(--text-soft)', fontSize: 12 }}>（未填写分录）</div>
  }
  return (
    <div style={{ fontSize: 12, lineHeight: 1.7 }}>
      {list.map((e, i) => (
        <div key={i}>
          <span style={{ fontWeight: 700 }}>
            {e?.side === 'credit' ? '贷' : e?.side === 'debit' ? '借' : (e?.side || '—')}
          </span>{' '}
          <span>{e?.account || '—'}</span>{' '}
          <span>¥{fmtAmount(e?.amount)}万</span>
        </div>
      ))}
    </div>
  )
}

export default function ReviewList({
  items,
  title = '📝 本局错题复盘',
  emptyText = '零失误！本局没有记错的分录，继续保持这份严谨 ✨',
  emptyAction = null,
}) {
  const list = Array.isArray(items) ? items : []
  return (
    <section
      className="card"
      aria-label="错题复盘"
      style={{ background: '#FFFDF8', textAlign: 'left', marginTop: 10 }}
    >
      <div style={{ fontWeight: 700, marginBottom: 6 }}>{title}</div>
      {list.length === 0 ? (
        <div>
          <div style={{ fontSize: 13, color: 'var(--primary-deep)', lineHeight: 1.6 }}>{emptyText}</div>
          {emptyAction}
        </div>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {list.map((it) => {
            const status = it.adjusted
              ? '已补调整分录'
              : it.pardoned
                ? '已核销/自动修正'
                : '待复盘'
            return (
              <li key={it.key} style={{ borderTop: '1px solid var(--line)', padding: '8px 0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
                  <span style={{ fontWeight: 700, fontSize: 13 }}>
                    {it.month ? `第${it.month}月 · ` : ''}{it.desc || '未命名业务'}
                  </span>
                  <span className="chip" style={{ fontSize: 11 }}>{status}</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 6 }}>
                  <div style={{ background: '#FFF3F0', borderRadius: 8, padding: 8 }}>
                    <div style={{ fontSize: 11, color: 'var(--danger)', fontWeight: 700, marginBottom: 2 }}>我的分录</div>
                    <EntryLines entries={it.wrong} />
                  </div>
                  <div style={{ background: '#F0FAF5', borderRadius: 8, padding: 8 }}>
                    <div style={{ fontSize: 11, color: 'var(--primary-deep)', fontWeight: 700, marginBottom: 2 }}>正确分录</div>
                    <EntryLines entries={it.correct} />
                  </div>
                </div>
                {it.tip && (
                  <div style={{ fontSize: 12, color: 'var(--text-soft)', marginTop: 6, lineHeight: 1.6 }}>
                    💡 {it.tip}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
