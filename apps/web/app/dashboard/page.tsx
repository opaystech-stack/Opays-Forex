'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, formatMoney, getToken } from '../../lib/api';
import { bluetoothPrinter } from '../../lib/bluetooth-print';
import { usePermissions } from '../components/usePermissions';

interface Dashboard {
  todaySalesMinor: number;
  todaySalesCount: number;
  lowStockCount: number;
  topProducts: Array<{ productId: string; name: string; quantity: number }>;
}

type HomeRole = 'CAISSIER' | 'LOGISTICIEN' | 'COMPTABLE' | 'GESTIONNAIRE';
type HomeSector = 'BOUTIQUE' | 'RESTAURANT' | 'PHARMACIE' | 'EPICERIE' | 'QUINCAILLERIE' | 'BAR' | 'GROSSISTE' | 'GENERIC';

interface QuickAction {
  label: string;
  icon: string;
  href: string;
  color: string;
}

/**
 * Mappe les couleurs unies du dictionnaire d'actions sur des dégradés fintech
 * élégants (style DigiKhata / Fintech Behance). Permet de ne pas toucher au
 * dictionnaire existant tout en appliquant le rendu "premium".
 */
const GRADIENT_MAP: Record<string, string> = {
  'bg-emerald-500': 'bg-gradient-to-br from-emerald-400 to-teal-600',
  'bg-amber-500': 'bg-gradient-to-br from-amber-400 to-orange-500',
  'bg-blue-500': 'bg-gradient-to-br from-sky-400 to-blue-600',
  'bg-purple-500': 'bg-gradient-to-br from-violet-400 to-fuchsia-600',
  'bg-red-500': 'bg-gradient-to-br from-rose-400 to-red-600',
};

/**
 * Dictionnaire d'actions rapides adapté au couple (Rôle × Secteur).
 * 7 secteurs physiques : Boutique, Restaurant, Pharmacie, Épicerie, Quincaillerie, Bar, Dépôt/Grossiste.
 */
const QUICK_ACTIONS: Record<HomeRole, Record<HomeSector, QuickAction[]>> = {
  CAISSIER: {
    BOUTIQUE: [
      { label: 'Nouvelle Vente', icon: '🛒', href: '/sales', color: 'bg-emerald-500' },
      { label: 'Enregistrer Dette', icon: '📝', href: '/customers', color: 'bg-amber-500' },
      { label: 'Scan Article', icon: '🔍', href: '/inventory', color: 'bg-blue-500' },
      { label: 'Liste Clients', icon: '👥', href: '/customers', color: 'bg-purple-500' },
    ],
    RESTAURANT: [
      { label: 'Nouvelle Commande', icon: '🛒', href: '/sales', color: 'bg-emerald-500' },
      { label: 'Gestion Table', icon: '🪑', href: '/sales', color: 'bg-amber-500' },
      { label: 'Imprimer Ticket Cuisine', icon: '🍽️', href: '/sales', color: 'bg-blue-500' },
      { label: 'Liste Clients', icon: '👥', href: '/customers', color: 'bg-purple-500' },
    ],
    PHARMACIE: [
      { label: 'Nouvelle Vente', icon: '🛒', href: '/sales', color: 'bg-emerald-500' },
      { label: 'Scan Ordonnance', icon: '📋', href: '/sales', color: 'bg-amber-500' },
      { label: 'Scan Médicament', icon: '🔍', href: '/inventory', color: 'bg-blue-500' },
      { label: 'Liste Patients', icon: '👥', href: '/customers', color: 'bg-purple-500' },
    ],
    EPICERIE: [
      { label: 'Nouvelle Vente', icon: '🛒', href: '/sales', color: 'bg-emerald-500' },
      { label: 'Scan Article', icon: '🔍', href: '/inventory', color: 'bg-amber-500' },
      { label: 'Péremption Proche', icon: '⏳', href: '/inventory', color: 'bg-blue-500' },
      { label: 'Liste Clients', icon: '👥', href: '/customers', color: 'bg-purple-500' },
    ],
    QUINCAILLERIE: [
      { label: 'Nouvelle Vente', icon: '🛒', href: '/sales', color: 'bg-emerald-500' },
      { label: 'Scan Article', icon: '🔍', href: '/inventory', color: 'bg-amber-500' },
      { label: 'Mesure & Découpe', icon: '📐', href: '/sales', color: 'bg-blue-500' },
      { label: 'Liste Clients', icon: '👥', href: '/customers', color: 'bg-purple-500' },
    ],
    BAR: [
      { label: '🍻 Nouvelle Vente / Table', icon: '🍻', href: '/sales', color: 'bg-emerald-500' },
      { label: '🍾 Consignes & Vides', icon: '🍾', href: '/inventory', color: 'bg-amber-500' },
      { label: '📦 Entrée Boissons', icon: '📦', href: '/logistics', color: 'bg-blue-500' },
      { label: '📊 Clôture de Caisse', icon: '📊', href: '/reports', color: 'bg-purple-500' },
    ],
    GROSSISTE: [
      { label: '📦 Vente en Gros', icon: '📦', href: '/sales', color: 'bg-emerald-500' },
      { label: '🚛 Gérer Chargement', icon: '🚛', href: '/logistics', color: 'bg-blue-500' },
      { label: '👥 Comptes Détaillants', icon: '👥', href: '/customers', color: 'bg-amber-500' },
      { label: '⚠️ Alerte Ravitaillement', icon: '⚠️', href: '/reports', color: 'bg-red-500' },
    ],
    GENERIC: [
      { label: 'Nouvelle Vente', icon: '🛒', href: '/sales', color: 'bg-emerald-500' },
      { label: 'Enregistrer Dette', icon: '📝', href: '/customers', color: 'bg-amber-500' },
      { label: 'Scan Produit', icon: '🔍', href: '/inventory', color: 'bg-blue-500' },
      { label: 'Liste Clients', icon: '👥', href: '/customers', color: 'bg-purple-500' },
    ],
  },
  LOGISTICIEN: {
    BOUTIQUE: [
      { label: 'Ravitaillement', icon: '📦', href: '/logistics', color: 'bg-emerald-500' },
      { label: 'Importation', icon: '✈️', href: '/logistics', color: 'bg-blue-500' },
      { label: 'Scan Colis', icon: '🔍', href: '/inventory', color: 'bg-amber-500' },
      { label: 'Alertes Rupture', icon: '⚠️', href: '/reports', color: 'bg-red-500' },
    ],
    RESTAURANT: [
      { label: 'Réception Marchandise', icon: '📦', href: '/logistics', color: 'bg-emerald-500' },
      { label: 'Gestion Fournisseur', icon: '🚚', href: '/logistics', color: 'bg-blue-500' },
      { label: 'Péremption Ingrédients', icon: '⏳', href: '/inventory', color: 'bg-amber-500' },
      { label: 'Alertes Rupture', icon: '⚠️', href: '/reports', color: 'bg-red-500' },
    ],
    PHARMACIE: [
      { label: 'Ravitaillement', icon: '📦', href: '/logistics', color: 'bg-emerald-500' },
      { label: 'Péremption Médicaments', icon: '⏳', href: '/inventory', color: 'bg-amber-500' },
      { label: 'Scan Code-barres Ordonnance', icon: '🔍', href: '/inventory', color: 'bg-blue-500' },
      { label: 'Alertes Rupture', icon: '⚠️', href: '/reports', color: 'bg-red-500' },
    ],
    EPICERIE: [
      { label: 'Réception Marchandise', icon: '📦', href: '/logistics', color: 'bg-emerald-500' },
      { label: 'Péremption DLC', icon: '⏳', href: '/inventory', color: 'bg-amber-500' },
      { label: 'Scan Palette', icon: '🔍', href: '/inventory', color: 'bg-blue-500' },
      { label: 'Alertes Rupture', icon: '⚠️', href: '/reports', color: 'bg-red-500' },
    ],
    QUINCAILLERIE: [
      { label: 'Réception Marchandise', icon: '📦', href: '/logistics', color: 'bg-emerald-500' },
      { label: 'Gestion Fournisseur', icon: '🚚', href: '/logistics', color: 'bg-blue-500' },
      { label: 'Scan Article Lourd', icon: '🔍', href: '/inventory', color: 'bg-amber-500' },
      { label: 'Alertes Rupture', icon: '⚠️', href: '/reports', color: 'bg-red-500' },
    ],
    BAR: [
      { label: 'Entrée Boissons', icon: '📦', href: '/logistics', color: 'bg-emerald-500' },
      { label: 'Consignes & Vides', icon: '🍾', href: '/inventory', color: 'bg-amber-500' },
      { label: 'Gestion Fournisseur', icon: '🚚', href: '/logistics', color: 'bg-blue-500' },
      { label: 'Alertes Rupture', icon: '⚠️', href: '/reports', color: 'bg-red-500' },
    ],
    GROSSISTE: [
      { label: '🚛 Gérer Chargement', icon: '🚛', href: '/logistics', color: 'bg-emerald-500' },
      { label: '📦 Réception Gros', icon: '📦', href: '/logistics', color: 'bg-blue-500' },
      { label: '👥 Comptes Détaillants', icon: '👥', href: '/customers', color: 'bg-amber-500' },
      { label: '⚠️ Alerte Ravitaillement', icon: '⚠️', href: '/reports', color: 'bg-red-500' },
    ],
    GENERIC: [
      { label: 'Entrée de Stock', icon: '📦', href: '/logistics', color: 'bg-emerald-500' },
      { label: 'Suivi Import & Transit', icon: '✈️', href: '/logistics', color: 'bg-blue-500' },
      { label: 'Scan Réception', icon: '🔍', href: '/inventory', color: 'bg-amber-500' },
      { label: 'Alertes Rupture', icon: '⚠️', href: '/reports', color: 'bg-red-500' },
    ],
  },
  COMPTABLE: {
    BOUTIQUE: [
      { label: 'Clôture de Caisse', icon: '💰', href: '/reports', color: 'bg-emerald-500' },
      { label: 'Enregistrer Dépense', icon: '💸', href: '/expenses', color: 'bg-amber-500' },
      { label: 'Trésorerie', icon: '📊', href: '/reports', color: 'bg-blue-500' },
      { label: 'Export Rapports', icon: '📄', href: '/reports', color: 'bg-purple-500' },
    ],
    RESTAURANT: [
      { label: 'Clôture de Caisse', icon: '💰', href: '/reports', color: 'bg-emerald-500' },
      { label: 'Enregistrer Dépense', icon: '💸', href: '/expenses', color: 'bg-amber-500' },
      { label: 'Chiffre par Table', icon: '📊', href: '/reports', color: 'bg-blue-500' },
      { label: 'Export Rapports', icon: '📄', href: '/reports', color: 'bg-purple-500' },
    ],
    PHARMACIE: [
      { label: 'Clôture de Caisse', icon: '💰', href: '/reports', color: 'bg-emerald-500' },
      { label: 'Enregistrer Dépense', icon: '💸', href: '/expenses', color: 'bg-amber-500' },
      { label: 'Trésorerie', icon: '📊', href: '/reports', color: 'bg-blue-500' },
      { label: 'Export Rapports', icon: '📄', href: '/reports', color: 'bg-purple-500' },
    ],
    EPICERIE: [
      { label: 'Clôture de Caisse', icon: '💰', href: '/reports', color: 'bg-emerald-500' },
      { label: 'Enregistrer Dépense', icon: '💸', href: '/expenses', color: 'bg-amber-500' },
      { label: 'Péremptions & Pertes', icon: '📊', href: '/reports', color: 'bg-blue-500' },
      { label: 'Export Rapports', icon: '📄', href: '/reports', color: 'bg-purple-500' },
    ],
    QUINCAILLERIE: [
      { label: 'Clôture de Caisse', icon: '💰', href: '/reports', color: 'bg-emerald-500' },
      { label: 'Enregistrer Dépense', icon: '💸', href: '/expenses', color: 'bg-amber-500' },
      { label: 'Trésorerie', icon: '📊', href: '/reports', color: 'bg-blue-500' },
      { label: 'Export Rapports', icon: '📄', href: '/reports', color: 'bg-purple-500' },
    ],
    BAR: [
      { label: 'Clôture de Caisse', icon: '💰', href: '/reports', color: 'bg-emerald-500' },
      { label: 'Enregistrer Dépense', icon: '💸', href: '/expenses', color: 'bg-amber-500' },
      { label: 'Consignes & Vides', icon: '🍾', href: '/reports', color: 'bg-blue-500' },
      { label: 'Export Rapports', icon: '📄', href: '/reports', color: 'bg-purple-500' },
    ],
    GROSSISTE: [
      { label: 'Clôture de Caisse', icon: '💰', href: '/reports', color: 'bg-emerald-500' },
      { label: 'Enregistrer Dépense', icon: '💸', href: '/expenses', color: 'bg-amber-500' },
      { label: 'Créances Détaillants', icon: '📊', href: '/reports', color: 'bg-blue-500' },
      { label: 'Export Rapports', icon: '📄', href: '/reports', color: 'bg-purple-500' },
    ],
    GENERIC: [
      { label: 'Clôture de Caisse', icon: '💰', href: '/reports', color: 'bg-emerald-500' },
      { label: 'Enregistrer Dépense', icon: '💸', href: '/expenses', color: 'bg-amber-500' },
      { label: 'Trésorerie', icon: '📊', href: '/reports', color: 'bg-blue-500' },
      { label: 'Export Rapports', icon: '📄', href: '/reports', color: 'bg-purple-500' },
    ],
  },
  GESTIONNAIRE: {
    BOUTIQUE: [
      { label: 'Rapport de Ventes', icon: '📈', href: '/reports', color: 'bg-emerald-500' },
      { label: 'Gestion de Stock', icon: '📦', href: '/inventory', color: 'bg-blue-500' },
      { label: 'Paramètres Store', icon: '⚙️', href: '/settings', color: 'bg-amber-500' },
      { label: 'Gouvernance IA', icon: '🤖', href: '/assistant', color: 'bg-purple-500' },
    ],
    RESTAURANT: [
      { label: 'Rapport de Ventes', icon: '📈', href: '/reports', color: 'bg-emerald-500' },
      { label: 'Gestion Stock Cuisine', icon: '📦', href: '/inventory', color: 'bg-blue-500' },
      { label: 'Paramètres Salle', icon: '⚙️', href: '/settings', color: 'bg-amber-500' },
      { label: 'Gouvernance IA', icon: '🤖', href: '/assistant', color: 'bg-purple-500' },
    ],
    PHARMACIE: [
      { label: 'Rapport de Ventes', icon: '📈', href: '/reports', color: 'bg-emerald-500' },
      { label: 'Gestion de Stock', icon: '📦', href: '/inventory', color: 'bg-blue-500' },
      { label: 'Paramètres Officine', icon: '⚙️', href: '/settings', color: 'bg-amber-500' },
      { label: 'Gouvernance IA', icon: '🤖', href: '/assistant', color: 'bg-purple-500' },
    ],
    EPICERIE: [
      { label: 'Rapport de Ventes', icon: '📈', href: '/reports', color: 'bg-emerald-500' },
      { label: 'Gestion de Stock', icon: '📦', href: '/inventory', color: 'bg-blue-500' },
      { label: 'Paramètres Épicerie', icon: '⚙️', href: '/settings', color: 'bg-amber-500' },
      { label: 'Gouvernance IA', icon: '🤖', href: '/assistant', color: 'bg-purple-500' },
    ],
    QUINCAILLERIE: [
      { label: 'Rapport de Ventes', icon: '📈', href: '/reports', color: 'bg-emerald-500' },
      { label: 'Gestion de Stock', icon: '📦', href: '/inventory', color: 'bg-blue-500' },
      { label: 'Paramètres Magasin', icon: '⚙️', href: '/settings', color: 'bg-amber-500' },
      { label: 'Gouvernance IA', icon: '🤖', href: '/assistant', color: 'bg-purple-500' },
    ],
    BAR: [
      { label: 'Rapport de Ventes', icon: '📈', href: '/reports', color: 'bg-emerald-500' },
      { label: 'Gestion Boissons', icon: '📦', href: '/inventory', color: 'bg-blue-500' },
      { label: 'Paramètres Bar', icon: '⚙️', href: '/settings', color: 'bg-amber-500' },
      { label: 'Gouvernance IA', icon: '🤖', href: '/assistant', color: 'bg-purple-500' },
    ],
    GROSSISTE: [
      { label: 'Rapport de Ventes', icon: '📈', href: '/reports', color: 'bg-emerald-500' },
      { label: 'Gestion Stock Gros', icon: '📦', href: '/inventory', color: 'bg-blue-500' },
      { label: 'Paramètres Dépôt', icon: '⚙️', href: '/settings', color: 'bg-amber-500' },
      { label: 'Gouvernance IA', icon: '🤖', href: '/assistant', color: 'bg-purple-500' },
    ],
    GENERIC: [
      { label: 'Rapport de Ventes', icon: '📈', href: '/reports', color: 'bg-emerald-500' },
      { label: 'Gestion de Stock', icon: '📦', href: '/inventory', color: 'bg-blue-500' },
      { label: 'Paramètres Store', icon: '⚙️', href: '/settings', color: 'bg-amber-500' },
      { label: 'Gouvernance IA', icon: '🤖', href: '/assistant', color: 'bg-purple-500' },
    ],
  },
};

const TENANT_SECTORS = [
  'BOUTIQUE',
  'RESTAURANT',
  'PHARMACIE',
  'EPICERIE',
  'QUINCAILLERIE',
  'BAR',
  'GROSSISTE',
  'GENERIC',
];

function getRoleActions(role: string, sector: string): QuickAction[] {
  const r = (role as HomeRole) ?? 'GESTIONNAIRE';
  const s = (TENANT_SECTORS.includes(sector as HomeSector) ? sector : 'GENERIC') as HomeSector;
  return QUICK_ACTIONS[r]?.[s] ?? QUICK_ACTIONS.GESTIONNAIRE.GENERIC;
}

export default function DashboardPage() {
  const router = useRouter();
  const { role } = usePermissions();
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [printerConnected, setPrinterConnected] = useState(false);
  const [sector, setSector] = useState<HomeSector>('GENERIC');

  useEffect(() => {
    if (!getToken()) { router.replace('/login'); return; }
    const storedSector = typeof window !== 'undefined'
      ? (window.localStorage.getItem('opb_onboarded_sector') as HomeSector) ?? 'GENERIC'
      : 'GENERIC';
    setSector(storedSector);
    api.dashboard().then(setData).catch((e) => {
      const status = (e as { status?: number }).status;
      if (status === 401 || status === 403) { router.replace('/login'); return; }
      setError(e.message);
    });
  }, [router]);

  const connectPrinter = async () => {
    try {
      await bluetoothPrinter.connect();
      setPrinterConnected(true);
    } catch (e) {
      alert((e as Error).message);
    }
  };

  const roleActions = getRoleActions(
    role || (typeof window !== 'undefined' ? window.localStorage.getItem('opb_onboarded_role') ?? 'GESTIONNAIRE' : 'GESTIONNAIRE'),
    sector,
  );

  if (error) return <div className="text-red-500 p-4">Impossible de charger le tableau de bord. ({error})</div>;

  return (
    <div className="space-y-6 pb-24">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs text-gray-400 uppercase tracking-wider">OpaysBiz · {role || 'Gérant'}</p>
          <h1 className="text-2xl font-bold text-opb-primary">Accueil</h1>
        </div>
        <button
          onClick={connectPrinter}
          className={`px-3 py-2 rounded-xl text-xs font-semibold text-white ${printerConnected ? 'bg-emerald-500' : 'bg-gray-500'}`}
        >
          {printerConnected ? '✓ Imprimante' : 'Connecter Imprimante'}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
          <p className="text-xs text-gray-400 uppercase">Ventes du jour</p>
          <p className="text-xl font-bold text-opb-primary mt-1">{data ? formatMoney(data.todaySalesMinor) : '—'}</p>
        </div>
        <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
          <p className="text-xs text-gray-400 uppercase">Transactions</p>
          <p className="text-xl font-bold text-opb-primary mt-1">{data?.todaySalesCount ?? 0}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {roleActions.map((action) => (
          <button
            key={action.label}
            onClick={() => router.push(action.href)}
            className={`${GRADIENT_MAP[action.color] ?? action.color} text-white rounded-[1.5rem] p-5 min-h-[110px] flex flex-col items-start justify-between shadow-sm hover:shadow-lg active:scale-95 transition-transform duration-150`}
          >
            <span className="text-3xl">{action.icon}</span>
            <span className="text-sm font-semibold leading-tight">{action.label}</span>
          </button>
        ))}
      </div>

      <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
        <h2 className="text-sm font-semibold text-opb-primary mb-3">Top produits (30 jours)</h2>
        {!data && <p className="text-gray-400">Chargement…</p>}
        {data?.topProducts.length === 0 && <p className="text-gray-400">Aucune vente récente.</p>}
        {data?.topProducts.map((p) => (
          <div key={p.productId} className="flex justify-between items-center py-2 border-b border-gray-50 last:border-0">
            <span className="text-sm text-gray-700">{p.name}</span>
            <span className="text-sm font-semibold text-opb-primary">{p.quantity}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
