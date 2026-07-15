'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from './AuthProvider';

/**
 * Sidebar PC — navigation latérale fixe de 260px (w-64).
 * Style desktop software : sombre, icônes + labels, sectionnement.
 * Sur mobile (< 1024px), se transforme en menu hamburger.
 */
const NAV_SECTIONS = [
  {
    title: 'Pilotage',
    items: [
      { href: '/dashboard', label: 'Tableau de bord', icon: '📊' },
      { href: '/sales', label: 'Ventes', icon: '🛒' },
      { href: '/customers', label: 'Clients', icon: '👤' },
    ],
  },
  {
    title: 'Gestion',
    items: [
      { href: '/inventory', label: 'Inventaire', icon: '📦' },
      { href: '/expenses', label: 'Dépenses', icon: '💰' },
      { href: '/reports', label: 'Rapports', icon: '📈' },
      { href: '/logistics', label: 'Logistique', icon: '🚚' },
      { href: '/team', label: 'Équipe', icon: '👥' },
    ],
  },
  {
    title: 'Système',
    items: [
      { href: '/settings', label: 'Paramètres', icon: '⚙️' },
    ],
  },
];

const ALL_NAV_PATHS = NAV_SECTIONS.flatMap((s) => s.items.map((i) => i.href));

export default function Sidebar() {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isActive = (href: string) => pathname === href || pathname.startsWith(href + '/');

  return (
    <>
      {/* Mobile hamburger */}
      <button
        className="lg:hidden fixed top-4 left-4 z-50 p-2 rounded-lg bg-opb-primary text-white shadow-lg"
        onClick={() => setMobileOpen(!mobileOpen)}
        aria-label="Menu"
      >
        {mobileOpen ? '✕' : '☰'}
      </button>

      {/* Overlay mobile */}
      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 bg-black/50 z-30"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`
          fixed top-0 left-0 h-screen w-64 bg-opb-primary text-white z-40
          flex flex-col transition-transform duration-200
          ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
        `}
      >
        {/* Brand */}
        <div className="h-16 flex items-center gap-2 px-5 border-b border-white/10 shrink-0">
          <Link href="/dashboard" className="text-xl font-bold text-white">
            Opays<span className="text-opb-accent">Biz</span>
          </Link>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-6">
          {NAV_SECTIONS.map((section) => (
            <div key={section.title}>
              <p className="px-3 mb-2 text-xs font-semibold text-white/40 uppercase tracking-wider">
                {section.title}
              </p>
              <div className="space-y-1">
                {section.items.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`
                      flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors
                      ${isActive(item.href)
                        ? 'bg-opb-accent text-white font-semibold'
                        : 'text-white/70 hover:bg-white/10 hover:text-white'
                      }
                    `}
                  >
                    <span className="text-lg">{item.icon}</span>
                    {item.label}
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </nav>

        {/* Footer : user + logout */}
        <div className="shrink-0 border-t border-white/10 p-3 space-y-3">
          {user && (
            <div className="flex items-center gap-3 px-2">
              <div className="w-9 h-9 rounded-full bg-opb-accent flex items-center justify-center text-sm font-bold">
                {user.name?.charAt(0).toUpperCase() ?? '?'}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-white truncate">{user.name}</p>
                <p className="text-xs text-white/50 truncate">{user.role}</p>
              </div>
            </div>
          )}
          <button
            onClick={logout}
            className="w-full px-3 py-2 rounded-lg text-sm text-white/60 hover:bg-white/10 hover:text-white transition-colors"
          >
            Se déconnecter
          </button>
        </div>
      </aside>
    </>
  );
}

export { ALL_NAV_PATHS };