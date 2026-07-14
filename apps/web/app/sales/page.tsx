'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, getToken } from '../../lib/api';

interface Sale {
  id: string;
  totalMinor: number;
  currency: string;
  createdAt: string;
}

export default function SalesPage() {
  const router = useRouter();
  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!getToken()) { router.replace('/login'); return; }
    api.sales().then(setSales).catch(() => {}).finally(() => setLoading(false));
  }, [router]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-opb-primary">Ventes</h1>
        <button className="px-4 py-2 rounded-lg bg-opb-accent text-white font-medium text-sm hover:opacity-90 transition-opacity">
          + Nouvelle vente
        </button>
      </div>
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50">
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Date</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">ID</th>
              <th className="text-right px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Montant</th>
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={3} className="px-4 py-8 text-center text-gray-400">Chargement…</td></tr>}
            {!loading && sales.length === 0 && <tr><td colSpan={3} className="px-4 py-8 text-center text-gray-400">Aucune vente pour le moment.</td></tr>}
            {sales.map((s) => (
              <tr key={s.id} className="border-b border-gray-50 last:border-0 hover:bg-gray-50">
                <td className="px-4 py-3 text-sm text-gray-600">{new Date(s.createdAt).toLocaleString('fr-FR')}</td>
                <td className="px-4 py-3 text-sm text-gray-600 font-mono">{s.id.slice(0, 8)}</td>
                <td className="px-4 py-3 text-sm text-right font-semibold text-opb-primary">{(s.totalMinor / 100).toFixed(2)} {s.currency}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}