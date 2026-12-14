import { Icon } from '../ui/Icons.jsx'
import TerritoryPanel from './panels/TerritoryPanel.jsx'
import IntelPanel from './panels/IntelPanel.jsx'
import ArsenalPanel from './panels/ArsenalPanel.jsx'
import OrdersPanel from './panels/OrdersPanel.jsx'
import WorldPanel from './panels/WorldPanel.jsx'
import LogPanel from './panels/LogPanel.jsx'
import RulesPanel from './panels/RulesPanel.jsx'

const TABS = [
  { key: 'territory', label: 'Country', icon: 'flag' },
  { key: 'intel', label: 'Intel', icon: 'eye' },
  { key: 'arsenal', label: 'Resources', icon: 'tank' },
  { key: 'orders', label: 'War Room', icon: 'target' },
  { key: 'world', label: 'World', icon: 'globe' },
  { key: 'log', label: 'Activity', icon: 'list' },
  { key: 'rules', label: 'Rules', icon: 'book' },
]

export default function Sidebar({ game, human, ui, setUi, dispatch }) {
  const activeOrders = game.orders.length
  const activeBattles = Object.values(game.battles).filter((b) => b.state === 'active').length

  const badge = ui.tab === 'orders' ? activeOrders + activeBattles : 0

  const panelProps = { game, human, ui, setUi, dispatch }

  return (
    <aside className="sidebar" data-tour="sidebar">
      <nav className="tabs" role="tablist">
        {TABS.map((tb) => (
          <button
            key={tb.key}
            role="tab"
            aria-selected={ui.tab === tb.key}
            data-tour={`tab-${tb.key}`}
            className={`tab ${ui.tab === tb.key ? 'tab--active' : ''}`}
            onClick={() => setUi((u) => ({ ...u, tab: tb.key }))}
          >
            <span style={{ position: 'relative' }}>
              <Icon name={tb.icon} size={17} />
              {tb.key === 'orders' && badge > 0 && <span className="tab__badge">{badge}</span>}
            </span>
            {tb.label}
          </button>
        ))}
      </nav>

      <div className="panel-scroll" role="tabpanel">
        {ui.tab === 'territory' && <TerritoryPanel {...panelProps} />}
        {ui.tab === 'intel' && <IntelPanel {...panelProps} />}
        {ui.tab === 'arsenal' && <ArsenalPanel {...panelProps} />}
        {ui.tab === 'orders' && <OrdersPanel {...panelProps} />}
        {ui.tab === 'world' && <WorldPanel {...panelProps} />}
        {ui.tab === 'log' && <LogPanel {...panelProps} />}
        {ui.tab === 'rules' && <RulesPanel {...panelProps} />}
      </div>
    </aside>
  )
}
