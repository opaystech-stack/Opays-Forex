'use client';

import { usePathname } from 'next/navigation';
import AppHeader from './AppHeader';
import { AuthProvider, useAuth } from './AuthProvider';

/**
 * Coquille applicative : en-tête conditionnel + conteneur.
 * La page d'accueil vitrine (`/`) est affichée en pleine largeur (full-bleed) ;
 * les autres pages restent dans le conteneur centré standard.
 */
function ShellInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const fullBleed = pathname === '/';
  const { loading } = useAuth();

  return (
    <>
      <AppHeader />
      {loading && !fullBleed ? (
        <div className="opb-loading-full">Vérification de votre session…</div>
      ) : fullBleed ? (
        children
      ) : (
        <main className="opb-container">{children}</main>
      )}
    </>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <ShellInner>{children}</ShellInner>
    </AuthProvider>
  );
}
