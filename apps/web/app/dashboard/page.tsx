'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, formatMoney, getToken } from '../../lib/api';

interface Dashboard {
  todaySalesMinor: number;
  todaySalesCount: number;
  lowStockCount: number;
  topProducts: Array<{ productId: string; name: string; quantity: number }>;
}

export default function DashboardPage() {
  const router = useRouter();
  const [data, setData] = useState<Dashboard | null>(null);
  const [forecast, setForecast] = useState<number[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!getToken()) { router.replace('/login'); return; }
    api.dashboard().then(setData).catch((e) => {
      const status = (e as { status?: number }).status;
      if (status === 401 || status === 403) { router.replace('/login'); return; }
      setError(e.message);
    });
    api.forecast(7).then((f) => setForecast(f.predictions)).catch(() => undefined);
  }, [router]);

  if (error) return <div className="text-red-500 p-4">Impossible de charger le tableau de bord. ({error})</div>;
  if (!data) return <div className="text-gray-400 p-4">Chargement…</div>;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-opb-primary">Tableau de bord</h1>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-100">
          <h3 className="text-xs text-gray-400 uppercase tracking-wider mb-2">Ventes du jour</h3>
          <div className="text-2xl font-bold text-opb-primary">{formatMoney(data.todaySalesMinor)}</div>
        </div>
        <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-100">
          <h3 className="text-xs text-gray-400 uppercase tracking-wider mb-2">Transactions</h3>
          <div className="text-2xl font-bold text-opb-primary">{data.todaySalesCount}</div>
        </div>
        <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-100">
          <h3 className="text-xs text-gray-400 uppercase tracking-wider mb-2">Alertes stock</h3>
          <div className="text-2xl font-bold text-opb-primary">{data.lowStockCount}</div>
        </div>
        <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-100">
          <h3 className="text-xs text-gray-400 uppercase tracking-wider mb-2">Prévision (7j)</h3>
          <div className="text-2xl font-bold text-opb-primary">
            {forecast ? formatMoney(forecast.reduce((a, b) => a + b, 0)) : '—'}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-100">
        <h2 className="text-lg font-semibold text-opb-primary mb-4">Top produits (30 jours)</h2>
        <div className="space-y-2">
          {data.topProducts.length === 0 && <p className="text-gray-400">Aucune vente récente.</p>}
          {data.topProducts.map((p) => (
            <div key={p.productId} className="flex justify-between items-center py-2 border-b border-gray-50 last:border-0">
              <span className="text-gray-700">{p.name}</span>
              <span className="font-semibold text-opb-primary">{p.quantity}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}