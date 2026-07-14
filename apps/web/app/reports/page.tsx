'use client';

import { useRouter } from 'next/navigation';
import { getToken } from '../../lib/api';

export default function ReportsPage() {
  const router = useRouter();
  if (typeof window !== 'undefined' && !getToken()) { router.replace('/login'); return null; }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-opb-primary">Rapports</h1>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-100">
          <h3 className="text-xs text-gray-400 uppercase tracking-wider mb-2">Chiffre d'affaires (30j)</h3>
          <div className="text-2xl font-bold text-opb-primary">—</div>
          <p className="text-sm text-gray-400 mt-1">Chargement des données…</p>
        </div>
        <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-100">
          <h3 className="text-xs text-gray-400 uppercase tracking-wider mb-2">Marge brute (30j)</h3>
          <div className="text-2xl font-bold text-opb-primary">—</div>
          <p className="text-sm text-gray-400 mt-1">Chargement des données…</p>
        </div>
        <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-100">
          <h3 className="text-xs text-gray-400 uppercase tracking-wider mb-2">Top 10 produits</h3>
          <div className="text-2xl font-bold text-opb-primary">—</div>
          <p className="text-sm text-gray-400 mt-1">Chargement des données…</p>
        </div>
      </div>
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-8 text-center text-gray-400">
        <p>Les rapports financiers détaillés seront disponibles une fois les ventes et dépenses synchronisées.</p>
      </div>
    </div>
  );
}