'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/**
 * BottomNav — barre de navigation basse fixe, visible UNIQUEMENT sur mobile
 * (masquée dès lg:). Expérience type app native installable (DigiKhata / Fintech).
 *
 * 4 raccourcis clés :
 *  - Accueil     → /dashboard
 *  - Ventes      → /sales
 *  - Stocks      → /inventory
 *  - Caisse      → /reports
 *
 * L'état actif est dérivé du pathname courant.
 */
const NAV_ITEMS = [
  { href: '/dashboard', label: 'Accueil', icon: '🏠' },
  { href: '/sales', label: 'Ventes', icon: '🛒' },
  { href: '/inventory', label: 'Stocks', icon: '📦' },
  { href: '/reports', label: 'Caisse', icon: '🧾' },
];

export default function BottomNav() {
  const pathname = usePathname();

  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(href + '/');

  return (
    <nav
      aria-label="Navigation principale"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-gray-100 shadow-[0_-1px_8px_rgba(0,0,0,0.04)]"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <ul className="grid grid-cols-4">
        {NAV_ITEMS.map((item) => {
          const active = isActive(item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                className={`flex flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] font-medium transition-colors ${
                  active ? 'text-emerald-600' : 'text-gray-400'
                }`}
                aria-current={active ? 'page' : undefined}
              >
                <span
                  className={`text-xl leading-none transition-transform ${
                    active ? 'scale-110' : ''
                  }`}
                >
                  {item.icon}
                </span>
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
