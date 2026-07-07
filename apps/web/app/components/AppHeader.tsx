'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from './AuthProvider';

interface LandingLink {
  href: string;
  label: string;
  anchor: boolean;
}

const PUBLIC_LANDING_LINKS: LandingLink[] = [
  { href: '#features', label: 'Fonctionnalités', anchor: true },
  { href: '#how', label: 'Comment ça marche', anchor: true },
  { href: '#pricing', label: 'Tarifs', anchor: true },
  { href: '/developers', label: 'Développeurs', anchor: false },
];

interface NavItem {
  href: string;
  label: string;
  roles?: string[];
}

const APP_NAV: NavItem[] = [
  { href: '/dashboard', label: 'Tableau de bord' },
  { href: '/products', label: 'Produits' },
  { href: '/assistant', label: 'Assistant' },
  { href: '/financing', label: 'Financement' },
  { href: '/admin', label: 'Admin' },
  { href: '/developers', label: 'Développeurs' },
  { href: '/settings', label: 'Paramètres' },
  { href: '/platform', label: 'Plateforme', roles: ['SUPER_ADMIN'] },
];

export default function AppHeader() {
  const pathname = usePathname();
  const { user, logout, loading } = useAuth();

  const isLanding = pathname === '/';
  const isAuthPage = pathname === '/login' || pathname === '/register' || pathname.startsWith('/order');

  if (isAuthPage) return null;

  const landingNav = isLanding ? PUBLIC_LANDING_LINKS : [];
  const appNav = !isLanding
    ? APP_NAV.filter((item) => !item.roles || item.roles.includes(user?.role ?? ''))
    : [];

  return (
    <header className="opb-header">
      <Link href="/" className="opb-brand">
        Opays<span>Biz</span>
      </Link>
      <nav className="opb-nav">
        {landingNav.map((item) =>
          item.anchor ? (
            <a key={item.href} href={item.href}>
              {item.label}
            </a>
          ) : (
            <Link key={item.href} href={item.href} className={pathname === item.href ? 'active' : ''}>
              {item.label}
            </Link>
          ),
        )}
        {appNav.map((item) => (
          <Link key={item.href} href={item.href} className={pathname === item.href ? 'active' : ''}>
            {item.label}
          </Link>
        ))}
      </nav>
      <div className="opb-header-actions">
        {!isLanding && user && (
          <div className="opb-profile">
            <span className="opb-profile-name">{user.name}</span>
            <span className="opb-profile-role">{user.role}</span>
          </div>
        )}
        {isLanding ? (
          <div style={{ display: 'flex', gap: 12 }}>
            <Link href="/login" className="opb-btn opb-btn-sm opb-btn-ghost">Se connecter</Link>
            <Link href="/register" className="opb-btn opb-btn-sm">S&apos;inscrire</Link>
          </div>
        ) : (
          !loading && (
            <button className="opb-btn opb-btn-sm opb-btn-ghost" type="button" onClick={logout}>
              Déconnexion
            </button>
          )
        )}
      </div>
    </header>
  );
}
