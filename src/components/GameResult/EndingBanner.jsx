import React from 'react'

const RARITY_LABEL = {
  common: '普通',
  rare: '稀有',
  epic: '史诗',
  legendary: '传说',
}

export default function EndingBanner({ ending }) {
  if (!ending) return null
  const rarity = RARITY_LABEL[ending.rarity] || ''
  return (
    <section
      className="card"
      role="status"
      aria-label={`结局称号：${ending.name}`}
      style={{
        background: 'linear-gradient(135deg, #FFF8E7, #F4FBF9)',
        marginTop: 12,
        padding: 14,
        textAlign: 'center',
      }}
    >
      <div style={{ fontSize: 12, color: 'var(--text-soft)', letterSpacing: 1 }}>本局结局称号</div>
      <div style={{ fontSize: 32, margin: '4px 0' }} aria-hidden="true">{ending.emoji}</div>
      <div style={{ fontWeight: 800, fontSize: 20 }}>{ending.name}</div>
      {rarity && <span className="chip" style={{ fontSize: 11, marginTop: 4 }}>{rarity}</span>}
      <div style={{ color: 'var(--text-soft)', fontSize: 13, marginTop: 6, lineHeight: 1.6 }}>
        {ending.desc}
      </div>
    </section>
  )
}
