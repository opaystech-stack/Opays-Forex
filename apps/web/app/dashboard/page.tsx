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
    if (!getToken()) {
      router.replace('/login');
      return;
    }
    api
      .dashboard()
      .then(setData)
      .catch((e) => {
        const status = (e as { status?: number }).status;
        if (status === 401 || status === 403) {
          router.replace('/login');
          return;
        }
        setError(e.message);
      });
    api
      .forecast(7)
      .then((f) => setForecast(f.predictions))
      .catch(() => undefined);
  }, [router]);

  if (error) {
    return (
      <p className="opb-error">
        Impossible de charger le tableau de bord. ({error})
      </p>
    );
  }

  if (!data) {
    return <p>Chargement…</p>;
  }

  return (
    <section>
      <h1>Tableau de bord</h1>
      <div className="opb-grid">
        <div className="opb-card">
          <h3>Ventes du jour</h3>
          <div className="opb-kpi">{formatMoney(data.todaySalesMinor)}</div>
        </div>
        <div className="opb-card">
          <h3>Transactions</h3>
          <div className="opb-kpi">{data.todaySalesCount}</div>
        </div>
        <div className="opb-card">
          <h3>Alertes stock</h3>
          <div className="opb-kpi">{data.lowStockCount}</div>
        </div>
        <div className="opb-card">
          <h3>Prévision (7 j)</h3>
          <div className="opb-kpi">
            {forecast ? formatMoney(forecast.reduce((a, b) => a + b, 0)) : '—'}
          </div>
        </div>
      </div>

      <h2 style={{ marginTop: 24 }}>Top produits (30 j)</h2>
      <ul className="opb-list">
        {data.topProducts.length === 0 && <li>Aucune vente récente.</li>}
        {data.topProducts.map((p) => (
          <li key={p.productId}>
            <span>{p.name}</span>
            <strong>{p.quantity}</strong>
          </li>
        ))}
      </ul>
    </section>
  );
}
