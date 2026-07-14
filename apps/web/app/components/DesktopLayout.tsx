'use client';

import { usePathname } from 'next/navigation';
import Sidebar from './Sidebar';
import CopilotChat from './CopilotChat';

/**
 * DesktopLayout — layout PC avec sidebar fixe 260px + contenu principal (ml-64).
 * Le Chat Copilot est en offcanvas à droite.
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
    <>
      <Sidebar />
      {/* main avec marge gauche = 260px (w-64) pour ne pas être masqué par la sidebar */}
      <main className="lg:ml-64 min-h-screen bg-opb-bg">
        <div className="p-6 lg:p-8 max-w-7xl">
          {children}
        </div>
      </main>
      <CopilotChat />
    </>
  );
}