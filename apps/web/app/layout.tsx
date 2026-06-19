import type { Metadata } from 'next';
import Link from 'next/link';
import './globals.css';

export const metadata: Metadata = {
  title: 'OpaysBiz',
  description: 'Gestion commerciale intelligente — OpaysBiz',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>
        <header className="opb-header">
          <strong>OpaysBiz</strong>
          <nav className="opb-nav">
            <Link href="/">Tableau de bord</Link>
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
        <main className="opb-container">{children}</main>
      </body>
    </html>
  );
}
