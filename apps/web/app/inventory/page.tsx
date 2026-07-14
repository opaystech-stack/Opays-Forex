'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, getToken } from '../../lib/api';

interface Product {
  id: string;
  name: string;
  sku?: string;
  sellingPriceMinor: number;
  currency: string;
  lowStockThreshold?: number;
}

export default function InventoryPage() {
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!getToken()) { router.replace('/login'); return; }
    api.products().then(setProducts).catch(() => {}).finally(() => setLoading(false));
  }, [router]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-opb-primary">Inventaire</h1>
        <button className="px-4 py-2 rounded-lg bg-opb-accent text-white font-medium text-sm hover:opacity-90 transition-opacity">
          + Nouveau produit
        </button>
      </div>
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50">
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Produit</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">SKU</th>
              <th className="text-right px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Prix de vente</th>
              <th className="text-center px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Seuil alerte</th>
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={4} className="px-4 py-8 text-center text-gray-400">Chargement…</td></tr>}
            {!loading && products.length === 0 && <tr><td colSpan={4} className="px-4 py-8 text-center text-gray-400">Aucun produit en stock.</td></tr>}
            {products.map((p) => (
              <tr key={p.id} className="border-b border-gray-50 last:border-0 hover:bg-gray-50">
                <td className="px-4 py-3 text-sm font-medium text-opb-primary">{p.name}</td>
                <td className="px-4 py-3 text-sm text-gray-400 font-mono">{p.sku}</td>
                <td className="px-4 py-3 text-sm text-right text-gray-700">{(p.sellingPriceMinor / 100).toFixed(2)} {p.currency}</td>
                <td className="px-4 py-3 text-sm text-center">{(p.lowStockThreshold ?? 0) > 0 ? <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 text-xs">{p.lowStockThreshold}</span> : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}