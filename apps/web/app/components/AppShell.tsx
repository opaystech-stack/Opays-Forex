'use client';

import { usePathname } from 'next/navigation';
import AppHeader from './AppHeader';

/**
 * Coquille applicative : en-tête conditionnel + conteneur.
 * La page d'accueil vitrine (`/`) est affichée en pleine largeur (full-bleed) ;
 * les autres pages restent dans le conteneur centré standard.
 */
export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const fullBleed = pathname === '/';

  return (
    <>
      <AppHeader />
      {fullBleed ? children : <main className="opb-container">{children}</main>}
    </>
  );
}
