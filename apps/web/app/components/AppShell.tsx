'use client';

import { usePathname } from 'next/navigation';
import AppHeader from './AppHeader';
import DesktopLayout from './DesktopLayout';
import { AuthProvider, useAuth } from './AuthProvider';

/**
 * Coquille applicative :
 * - Pages publiques (/, /login, /register) : AppHeader classique + conteneur.
 * - Pages applicatives : DesktopLayout (sidebar 260px + ml-64 + Copilot offcanvas).
 */
function ShellInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isPublicPage =
    pathname === '/' ||
    pathname === '/login' ||
    pathname === '/register' ||
    pathname.startsWith('/order') ||
    pathname === '/google-callback';
  const { loading } = useAuth();

  if (isPublicPage) {
    return (
      <>
        <AppHeader />
        {loading ? (
          <div className="opb-loading-full">Vérification de votre session…</div>
        ) : (
          children
        )}
      </>
    );
  }

  if (loading) {
    return <div className="opb-loading-full">Vérification de votre session…</div>;
  }

  return <DesktopLayout>{children}</DesktopLayout>;
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <ShellInner>{children}</ShellInner>
    </AuthProvider>
  );
}