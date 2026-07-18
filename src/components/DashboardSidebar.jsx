// Sidebar collapsible pour le Dashboard PC (cachée en mobile).
// Version additive : n'altère pas le mobile-first existant (AppShell garde sa
// barre de navigation inférieure). Reçoit activeTab/setActiveTab pour piloter
// la navigation comme le fait déjà CopilotWidget.
import { useState } from 'react';
import {
  LayoutDashboard, Wallet, ArrowLeftRight, Receipt, Users, FileText,
  BarChart3, Ticket, Settings, ChevronsLeft, ChevronsRight,
} from 'lucide-react';

const NAV = [
  { id: 'dashboard', label: 'Trésorerie', icon: LayoutDashboard },
  { id: 'transactions', label: 'Historique', icon: ArrowLeftRight },
  { id: 'wallets', label: 'Caisses', icon: Wallet },
  { id: 'clients', label: 'Clients', icon: Users },
  { id: 'factures', label: 'Factures', icon: FileText },
  { id: 'rapports', label: 'Rapports', icon: BarChart3 },
  { id: 'tickets', label: 'Tickets', icon: Ticket },
  { id: 'settings', label: 'Paramètres', icon: Settings },
];

export default function DashboardSidebar({ activeTab, onNavigate }) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <aside className={`fx-sidebar ${collapsed ? 'is-collapsed' : ''}`} aria-label="Navigation principale">
      <div className="fx-sidebar__brand">
        <span className="fx-sidebar__brand-dot">₣</span>
        <span>OpaysFox</span>
      </div>

      {NAV.map((item) => {
        const Icon = item.icon;
        const active = activeTab === item.id;
        return (
          <div
            key={item.id}
            className={`fx-sidebar__item ${active ? 'is-active' : ''}`}
            onClick={() => onNavigate?.(item.id)}
            role="button"
            tabIndex={0}
            aria-current={active ? 'page' : undefined}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onNavigate?.(item.id); }}
            title={item.label}
          >
            <Icon size={18} />
            <span>{item.label}</span>
          </div>
        );
      })}

      <div className="fx-sidebar__spacer" />

      <div
        className="fx-sidebar__toggle"
        onClick={() => setCollapsed((c) => !c)}
        role="button"
        tabIndex={0}
        aria-label={collapsed ? 'Déplier la barre latérale' : 'Replier la barre latérale'}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setCollapsed((c) => !c); }}
      >
        {collapsed ? <ChevronsRight size={18} /> : <ChevronsLeft size={18} />}
        {!collapsed && <span>Replier</span>}
      </div>
    </aside>
  );
}
