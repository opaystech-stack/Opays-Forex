'use client';

import { usePathname } from 'next/navigation';
import Sidebar from './Sidebar';
import CopilotProvider from './CopilotProvider';
import BottomNav from './BottomNav';

/**
 * DesktopLayout — layout PC avec sidebar fixe 260px + contenu principal (ml-64).
 * Les pages applicatives sont enveloppées par `CopilotProvider` :
 *  - `<CopilotKit runtimeUrl="/api/copilot/runtime">` connecte le frontend au
 *    runtime CopilotKit du backend NestJS ;
 *  - `<CopilotSidebar>` offre l'interface conversationnelle au marchand.
 * Sur mobile, `BottomNav` (nav basse fixe) complète la navigation.
 * Les pages publiques (/, /login, /register) n'utilisent pas ce layout.
 */
export default function DesktopLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  // Pages publiques : pas de sidebar
  const isPublicPage =
    pathname === '/' ||
    pathname === '/login' ||
    pathname === '/register' ||
    pathname.startsWith('/order') ||
    pathname === '/google-callback';

  if (isPublicPage) {
    return <>{children}</>;
  }

  return (
    <CopilotProvider>
      <Sidebar />
      {/* main avec marge gauche = 260px (w-64) pour ne pas être masqué par la sidebar.
          pb-20 (mobile) pour laisser la place à la nav basse ; lg:pb-8 au-delà de lg. */}
      <main className="lg:ml-64 min-h-screen bg-opb-bg">
        <div className="p-6 lg:p-8 max-w-7xl pb-20 lg:pb-8">
          {children}
        </div>
      </main>
      <BottomNav />
    </CopilotProvider>
  );
}
