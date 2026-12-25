/**
 * 月度经营契约卡片（仅持续经营章节显示）
 * 展示：标题 / 条件 / 实时或结算进度 / 奖励 / 状态。
 * 语义化：role="region" + aria-live；进度条 role="progressbar" + aria-valuenow。
 */
import React from 'react'
import { evaluateContract } from '../../lib/contracts.js'

const STATUS_META = {
  active: { label: '进行中', icon: '⏳', color: '#8a6d1f', bg: '#FFF7E0', bar: '#D99A2B' },
  achieved: { label: '已达成', icon: '🏅', color: '#1a8f6a', bg: '#E3F6EF', bar: '#2E9E7E' },
  failed: { label: '未达成', icon: '📝', color: '#b45309', bg: '#FFF1E6', bar: '#D9822B' },
}

function fmtReward(reward) {
  if (!reward || typeof reward !== 'object') return '金币 +0 · 经验 +0 · 局外经验 +0'
  // 优先由数值字段拼接，保证与 Game.jsx dispatch 发放的奖励数值严格一致
  if (typeof reward.coins === 'number' || typeof reward.exp === 'number' || typeof reward.metaXp === 'number') {
    return `金币 +${reward.coins || 0} · 经验 +${reward.exp || 0} · 局外经验 +${reward.metaXp || 0}`
  }
  if (typeof reward.label === 'string' && reward.label) return reward.label
  return '金币 +0 · 经验 +0 · 局外经验 +0'
}

export default function ContractCard({ sim, contract } = {}) {
  const c = contract || (sim && sim.contract)
  if (!c || typeof c !== 'object') return null

  const evaluated = c.status === 'achieved' || c.status === 'failed'
  const live = evaluated
    ? {
        achieved: c.status === 'achieved',
        progress: typeof c.progress === 'number' && Number.isFinite(c.progress)
          ? c.progress
          : (c.status === 'achieved' ? 100 : 0),
        detail: c.detail || '',
      }
    : evaluateContract(c, sim)
  const status = evaluated ? c.status : 'active'
  const meta = STATUS_META[status] || STATUS_META.active
  const progress = Math.max(0, Math.min(100, Math.round(
    typeof live.progress === 'number' && Number.isFinite(live.progress) ? live.progress : 0
  )))
  const title = c.title || '月度经营契约'
  const desc = c.desc || ''
  const detail = live.detail || ''
  const rewardText = fmtReward(c.reward)
  const monthText = typeof c.month === 'number' && Number.isFinite(c.month) ? ` · 第${c.month}月` : ''

  return (
    <section
      className="card"
      role="region"
      aria-label="月度经营契约"
      aria-live="polite"
      style={{ borderLeft: '5px solid #E6A23C', background: '#FFFDF6' }}
    >
      <div className="flex between center" style={{ gap: 8, flexWrap: 'wrap' }}>
        <div style={{ fontWeight: 800, fontSize: 13, color: '#8a5a00' }}>
          📋 本月经营契约{monthText}
        </div>
        <span
          role="status"
          aria-label={`契约状态：${meta.label}`}
          style={{
            fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999,
            color: meta.color, background: meta.bg,
          }}
        >
          {meta.icon} {meta.label}
        </span>
      </div>

      <div style={{ fontWeight: 800, fontSize: 14, marginTop: 6 }}>{title}</div>
      {desc && (
        <div style={{ fontSize: 12, lineHeight: 1.6, color: 'var(--text-soft)', marginTop: 2 }}>
          {desc}
        </div>
      )}

      <div style={{ marginTop: 8 }}>
        <div
          role="progressbar"
          aria-label={`${title}进度`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          aria-valuetext={`${progress}% ${detail}`}
          style={{ height: 8, borderRadius: 999, background: '#F0E8D8', overflow: 'hidden' }}
        >
          <div style={{
            width: `${progress}%`, height: '100%', borderRadius: 999,
            background: meta.bar, transition: 'width .25s ease',
          }} />
        </div>
        <div style={{
          display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 11,
          marginTop: 4, color: 'var(--text-soft)', flexWrap: 'wrap',
        }}>
          <span>{detail}</span>
          <span aria-hidden="true">{progress}%</span>
        </div>
      </div>

      <div style={{ fontSize: 11, marginTop: 6, color: '#8a5a00' }}>
        🎁 达成奖励（计入个人成长，不计入公司账簿）：{rewardText}
      </div>
      <div style={{ fontSize: 11, marginTop: 2, color: 'var(--text-soft)' }}>
        {status === 'achieved'
          ? '✅ 契约已达成，奖励已发放至个人档案。'
          : status === 'failed'
            ? '📝 本月契约未达成：不扣容错、不罚款，下月月初发放新契约。'
            : 'ℹ️ 月末结账自动判定；未达成不扣容错、不罚款。'}
      </div>
    </section>
  )
}
