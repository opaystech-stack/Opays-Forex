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

interface QuickAction {
  label: string;
  icon: string;
  href: string;
  color: string;
}

const QUICK_ACTIONS: Record<HomeRole, QuickAction[]> = {
  CAISSIER: [
    { label: 'Nouvelle Vente', icon: '🛒', href: '/sales', color: 'bg-emerald-500' },
    { label: 'Enregistrer Dette', icon: '📝', href: '/customers', color: 'bg-amber-500' },
    { label: 'Scan Produit', icon: '🔍', href: '/inventory', color: 'bg-blue-500' },
    { label: 'Liste Clients', icon: '👥', href: '/customers', color: 'bg-purple-500' },
  ],
  LOGISTICIEN: [
    { label: 'Entrée de Stock', icon: '📦', href: '/inventory', color: 'bg-emerald-500' },
    { label: 'Suivi Import & Transit', icon: '✈️', href: '/reports', color: 'bg-blue-500' },
    { label: 'Scan Réception', icon: '🔍', href: '/inventory', color: 'bg-amber-500' },
    { label: 'Alertes Rupture', icon: '⚠️', href: '/reports', color: 'bg-red-500' },
  ],
  COMPTABLE: [
    { label: 'Clôture de Caisse', icon: '💰', href: '/reports', color: 'bg-emerald-500' },
    { label: 'Enregistrer Dépense', icon: '💸', href: '/expenses', color: 'bg-amber-500' },
    { label: 'Trésorerie', icon: '📊', href: '/reports', color: 'bg-blue-500' },
    { label: 'Export Rapports', icon: '📄', href: '/reports', color: 'bg-purple-500' },
  ],
  GESTIONNAIRE: [
    { label: 'Rapport de Ventes', icon: '📈', href: '/reports', color: 'bg-emerald-500' },
    { label: 'Gestion de Stock', icon: '📦', href: '/inventory', color: 'bg-blue-500' },
    { label: 'Paramètres Store', icon: '⚙️', href: '/settings', color: 'bg-amber-500' },
    { label: 'Gouvernance IA', icon: '🤖', href: '/assistant', color: 'bg-purple-500' },
  ],
};

function getRoleActions(role: string): QuickAction[] {
  const r = role as HomeRole;
  return QUICK_ACTIONS[r] ?? QUICK_ACTIONS.GESTIONNAIRE;
}

export default function DashboardPage() {
  const router = useRouter();
  const { role } = usePermissions();
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [printerConnected, setPrinterConnected] = useState(false);

  useEffect(() => {
    if (!getToken()) { router.replace('/login'); return; }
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
            className={`${action.color} text-white rounded-[1.5rem] p-5 min-h-[110px] flex flex-col items-start justify-between shadow-md active:scale-95 transition-transform`}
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
