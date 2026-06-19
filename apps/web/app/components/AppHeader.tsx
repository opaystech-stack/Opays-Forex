'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

// Routes « publiques » (vitrine, auth, formulaire public) : pas d'en-tête applicatif.
const HIDDEN_PREFIXES = ['/login', '/register', '/order'];

export default function AppHeader() {
  const pathname = usePathname();

  if (pathname === '/' || HIDDEN_PREFIXES.some((p) => pathname.startsWith(p))) {
    return null;
  }

  return (
    <header className="opb-header">
      <strong>OpaysBiz</strong>
      <nav className="opb-nav">
        <Link href="/dashboard">Tableau de bord</Link>
        <Link href="/products">Produits</Link>
        <Link href="/assistant">Assistant</Link>
        <Link href="/financing">Financement</Link>
        <Link href="/admin">Admin</Link>
        <Link href="/platform">Plateforme</Link>
        <Link href="/developers">Développeurs</Link>
        <Link href="/settings">Paramètres</Link>
        <Link href="/login">Connexion</Link>
      </nav>
    </header>
  );
}
