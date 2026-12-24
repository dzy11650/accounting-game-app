import { useUser } from '../store/UserContext.jsx'
import { TIERS } from '../data/tiers.js'

export default function TopBar({ title }) {
  const { state } = useUser()
  const tier = TIERS.find((t) => t.id === state.tier)
  return (
    <header className="topbar">
      <h1 className="title">{title}</h1>
      <div className="spacer" />
      <div className="pill level" title="当前职称">🎯 {tier?.name}</div>
      <div className="pill coins">🪙 {state.coins}</div>
    </header>
  )
}
