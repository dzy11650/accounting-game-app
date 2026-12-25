import { useNavigate } from 'react-router-dom'
import { useUser } from '../store/UserContext.jsx'
import { COMPANIES } from '../data/companies.js'
import { TIERS } from '../data/tiers.js'
import { BADGES } from '../data/badges.js'

export default function Home() {
  const navigate = useNavigate()
  const { state } = useUser()
  const badgePct = Math.round((state.badges.length / BADGES.length) * 100)

  return (
    <div className="page fade-in">
      <div className="hero">
        <h1>嗨，{state.name}！👋</h1>
        <p>开一家公司，在经营中自然学会会计～</p>
        <div style={{ marginTop: 14 }}>
          <div
            className="progress-track"
            role="progressbar"
            aria-label="徽章收集进度"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={badgePct}
            style={{ background: 'rgba(255,255,255,.35)' }}
          >
            <div className="progress-fill" style={{ width: badgePct + '%', background: '#fff' }} />
          </div>
          <div style={{ fontSize: 12, marginTop: 6, opacity: .95 }}>
            已获徽章 {state.badges.length}/{BADGES.length} · Lv.{state.level} · 🪙{state.coins}
          </div>
        </div>
      </div>

      <div className="section-title">🎮 开始经营</div>
      <button type="button" className="card card-action" onClick={() => navigate('/game')} style={{ background: 'linear-gradient(135deg,#FFF1E8,#E9F8F6)' }}>
        <span className="flex between center">
          <span>
            <span className="card-title">🏢 经营我的公司</span>
            <span className="card-desc">
              选公司类型与难度，从创立到报表全过程实战
            </span>
          </span>
          <span style={{ fontSize: 22 }} aria-hidden="true">›</span>
        </span>
      </button>

      <button type="button" className="card card-action" onClick={() => navigate('/detective')} style={{ background: 'linear-gradient(135deg,#FFF8E8,#F0F9FF)' }}>
        <span className="flex between center">
          <span>
            <span className="card-title">🔍 财务侦探</span>
            <span className="card-desc">
              找出被篡改的会计分录，强化借贷平衡意识
            </span>
          </span>
          <span style={{ fontSize: 22 }} aria-hidden="true">›</span>
        </span>
      </button>

      <button type="button" className="card card-action" onClick={() => navigate('/metashop')} style={{ background: 'linear-gradient(135deg,#FFF3D6,#E9F8F6)' }}>
        <span className="flex between center">
          <span>
            <span className="card-title">🛒 天赋商店（局外）</span>
            <span className="card-desc">用金币永久解锁天赋 · 局外成长</span>
          </span>
          <span style={{ fontSize: 22 }} aria-hidden="true">›</span>
        </span>
      </button>

      <button type="button" className="card card-action" onClick={() => navigate('/reports')}>
        <span className="flex between center">
          <span>
            <span className="card-title">📊 财务报表中心</span>
            <span className="card-desc">
              查看资产负债表 / 利润表 / 现金流量表
            </span>
          </span>
          <span style={{ fontSize: 22 }} aria-hidden="true">›</span>
        </span>
      </button>

      <div className="section-title mt20">🏢 选哪种公司练手？</div>
      {COMPANIES.map((c) => (
        <button key={c.id} type="button" className="card card-action" onClick={() => navigate('/game')}>
          <span className="flex between center">
            <span>
              <span className="card-title">{c.emoji} {c.name}</span>
              <span className="card-desc" style={{ fontSize: 12 }}>{c.blurb}</span>
            </span>
            <span className="chip" aria-label={`难度 ${c.difficulty} 星`}>{'★'.repeat(c.difficulty)}</span>
          </span>
        </button>
      ))}

      <div className="section-title mt20">🎯 会计职称路径</div>
      {TIERS.map((t) => (
        <button key={t.id} type="button" className="card card-action" onClick={() => navigate('/game')}>
          <span className="flex between center">
            <span>
              <span className="card-title">{t.name}</span>
              <span className="card-desc" style={{ fontSize: 12 }}>{t.desc}</span>
            </span>
            <span style={{ fontWeight: 800, color: t.color }} aria-hidden="true">›</span>
          </span>
        </button>
      ))}
    </div>
  )
}
