import type { Metadata } from 'next';
import './globals.css';
import AppShell from './components/AppShell';

export const metadata: Metadata = {
  title: 'OpaysBiz — Gestion commerciale intelligente',
  description:
    'OpaysBiz : le SaaS de gestion commerciale offline-first et connecté à l\'IA pour les commerçants d\'Afrique. Parlez. Vendez. Gérez.',
};

// Toutes les pages utilisent 'use client' + localStorage → force le rendu dynamique.
export const dynamic = 'force-dynamic';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}