/**
 * 季度经营决策面板：同屏展示本月经营契约 + 三选一经营策略卡
 * 键盘可达、语义化，移动端友好；keystone 明示「模型简化」。
 */
import React from 'react'
import ContractCard from './ContractCard.jsx'
import { ZONES } from '../../data/strategyCards.js'
import { BUILD_CONSTANTS } from '../../lib/build.js'

const RARITY_META = {
  common: { label: '普通', bg: '#F1F3F5', color: '#4A4855' },
  rare: { label: '稀有', bg: '#FFF3D6', color: '#8A5A00' },
  keystone: { label: '核心·模型简化', bg: '#F3E8FF', color: '#6B2D91' },
}

function effectText(card) {
  const e = card.effect || {}
  if (e.kind === 'add') return `+${Math.round((e.value || 0) * 100)}%`
  if (e.kind === 'mult') return `×${Number(e.value || 1).toFixed(2)}`
  if (e.kind === 'keystone') return `×${Number(e.value || 1).toFixed(2)}（条件触发）`
  return ''
}

export default function StrategyDraftPanel({ sim, onSelect, onSkip }) {
  const draft = sim?.strategyDraft
  if (!draft || !Array.isArray(draft.cards) || draft.cards.length === 0) return null
  const owned = Array.isArray(sim.buildCards) ? sim.buildCards.length : 0
  const full = owned >= BUILD_CONSTANTS.MAX_DECK_SIZE

  return (
    <div className="page fade-in">
      <div className="hero" style={{ padding: '18px 16px' }}>
        <h1 style={{ fontSize: 20 }}>🌀 第 {draft.month || sim.month || 1} 月 · 季度经营决策</h1>
        <p style={{ fontSize: 13, marginTop: 4 }}>
          同屏确认本月契约，并三选一张经营策略卡，叠出你的专属 Build（已选 {owned}/{BUILD_CONSTANTS.MAX_DECK_SIZE}）
        </p>
      </div>

      <ContractCard sim={sim} />

      <div className="section-title" style={{ marginTop: 14 }}>🎴 选择一张策略卡</div>
      {full && (
        <div className="card" style={{ background: '#FFF7E0', fontSize: 12, color: '#8A5A00' }}>
          牌组已满（{BUILD_CONSTANTS.MAX_DECK_SIZE} 张），可选择「跳过本季」或替换旧卡前先跳过。
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {draft.cards.map((card) => {
          const zone = ZONES[card.zone] || { name: card.zone, emoji: '•' }
          const rarity = RARITY_META[card.rarity] || RARITY_META.common
          return (
            <button
              key={card.id}
              type="button"
              className="card card-action"
              disabled={full}
              onClick={() => onSelect(card.id)}
              aria-label={`选择策略卡 ${card.name}：${card.desc}`}
              style={{
                textAlign: 'left',
                border: card.rarity === 'keystone' ? '2px solid #9B59B6' : undefined,
                background: card.rarity === 'keystone'
                  ? 'linear-gradient(135deg,#F7EEFF,#FFF8E8)'
                  : '#fff',
              }}
            >
              <div className="flex between center" style={{ gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 800, fontSize: 15 }}>
                  <span aria-hidden="true" style={{ marginRight: 6 }}>{card.emoji}</span>{card.name}
                </span>
                <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <span className="chip" style={{ fontSize: 11 }}>{zone.name}</span>
                  <span style={{
                    fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999,
                    background: rarity.bg, color: rarity.color,
                  }}>{rarity.label}</span>
                </span>
              </div>
              <div style={{ fontSize: 13, fontWeight: 700, marginTop: 6, color: 'var(--primary-deep)' }}>
                乘区效果：{effectText(card)} · {card.desc}
              </div>
              <div style={{ fontSize: 12, lineHeight: 1.6, color: 'var(--text-soft)', marginTop: 6 }}>
                📚 {card.learn}
              </div>
              {card.simplificationNote && (
                <div style={{
                  fontSize: 11, lineHeight: 1.6, marginTop: 6, padding: '6px 8px',
                  borderRadius: 8, background: '#F3E8FF', color: '#6B2D91',
                }}>
                  ⚠️ {card.simplificationNote}
                </div>
              )}
            </button>
          )
        })}
      </div>

      <button type="button" className="btn ghost mt12" onClick={onSkip}>
        跳过本季选牌
      </button>
    </div>
  )
}
