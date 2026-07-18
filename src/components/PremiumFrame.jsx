// Cadre premium PC : sidebar collapsible + grille aérée.
// En mobile (<1024px) il se contente de rendre `children` (mobile-first préservé).
// PC : sidebar + zone de contenu avec classes de grille (.fx-premium-grid).
import DashboardSidebar from './DashboardSidebar';

export default function PremiumFrame({ activeTab, onNavigate, children }) {
  return (
    <div className="fx-app-shell">
      <DashboardSidebar activeTab={activeTab} onNavigate={onNavigate} />
      <div className="fx-premium-grid">{children}</div>
    </div>
  );
}
