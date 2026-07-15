'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, getToken, formatMoney } from '../../lib/api';
import { usePermissions } from '../components/usePermissions';

interface Sale { id: string; totalMinor: number; currency: string; createdAt: string; }
interface Expense { category: string; amountMinor: number; currency: string; }
interface Product { id: string; name: string; sellingPriceMinor: number; currency: string; }

const CATEGORY_LABELS: Record<string, string> = {
  transport: 'Transport', loyer: 'Loyer', electricite: 'Électricité', salaires: 'Salaires', achat_marchandise: 'Achat marchandise', divers: 'Divers',
};

export default function ReportsPage() {
  const router = useRouter();
  const { hasFeature, role, can } = usePermissions();
  const [sales, setSales] = useState<Sale[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!getToken()) { router.replace('/login'); return; }
    // Simulation RBAC : Trésorerie/Rapports réservés aux rôles financiers.
    if (!can('PROPRIETAIRE', 'GESTIONNAIRE', 'COMPTABLE')) {
      router.replace('/dashboard');
      return;
    }
    Promise.all([
      api.sales().catch(() => [] as Sale[]),
      api.expenses().catch(() => [] as Expense[]),
      api.products().catch(() => [] as Product[]),
    ]).then(([s, e, p]) => {
      setSales(s); setExpenses(e); setProducts(p);
    }).finally(() => setLoading(false));
  }, [router, can]);

  const currency = sales[0]?.currency ?? expenses[0]?.currency ?? 'USD';
  const caTotal = sales.reduce((sum, s) => sum + s.totalMinor, 0);
  const expenseTotal = expenses.reduce((sum, e) => sum + e.amountMinor, 0);
  const net = caTotal - expenseTotal;

  // Top produits (par prix de vente, proxy du CA potentiel)
  const topProducts = [...products].sort((a, b) => b.sellingPriceMinor - a.sellingPriceMinor).slice(0, 5);
  const maxProductPrice = topProducts[0]?.sellingPriceMinor ?? 1;

  // Dépenses par catégorie
  const byCat = new Map<string, number>();
  expenses.forEach((e) => byCat.set(e.category, (byCat.get(e.category) ?? 0) + e.amountMinor));
  const catEntries = [...byCat.entries()].sort((a, b) => b[1] - a[1]);
  const maxCat = catEntries[0]?.[1] ?? 1;

  if (loading) return <div className="text-gray-400 p-4">Chargement…</div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-opb-primary">Rapports</h1>
        <p className="text-xs text-gray-400 uppercase tracking-wider">Rôle simulé : {role}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-100">
          <h3 className="text-xs text-gray-400 uppercase tracking-wider mb-2">Chiffre d'affaires</h3>
          <div className="text-2xl font-bold text-opb-primary">{formatMoney(caTotal, currency)}</div>
          <p className="text-sm text-gray-400 mt-1">{sales.length} vente(s)</p>
        </div>
        <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-100">
          <h3 className="text-xs text-gray-400 uppercase tracking-wider mb-2">Dépenses</h3>
          <div className="text-2xl font-bold text-red-500">{formatMoney(expenseTotal, currency)}</div>
          <p className="text-sm text-gray-400 mt-1">{expenses.length} dépense(s)</p>
        </div>
        <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-100">
          <h3 className="text-xs text-gray-400 uppercase tracking-wider mb-2">Résultat net</h3>
          <div className={`text-2xl font-bold ${net >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>{formatMoney(net, currency)}</div>
          <p className="text-sm text-gray-400 mt-1">CA − dépenses</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-5">
          <h2 className="text-lg font-semibold text-opb-primary mb-4">Top produits (prix de vente)</h2>
          {topProducts.length === 0 ? (
            <p className="text-gray-400 text-sm">Aucun produit.</p>
          ) : topProducts.map((p) => (
            <div key={p.id} className="mb-3">
              <div className="flex justify-between text-sm mb-1">
                <span className="text-gray-700">{p.name}</span>
                <span className="text-gray-500">{formatMoney(p.sellingPriceMinor, p.currency)}</span>
              </div>
              <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                <div className="h-full bg-opb-accent rounded-full" style={{ width: `${(p.sellingPriceMinor / maxProductPrice) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-5">
          <h2 className="text-lg font-semibold text-opb-primary mb-4">Dépenses par catégorie</h2>
          {catEntries.length === 0 ? (
            <p className="text-gray-400 text-sm">Aucune dépense.</p>
          ) : catEntries.map(([cat, amount]) => (
            <div key={cat} className="mb-3">
              <div className="flex justify-between text-sm mb-1">
                <span className="text-gray-700">{CATEGORY_LABELS[cat] ?? cat}</span>
                <span className="text-gray-500">{formatMoney(amount, currency)}</span>
              </div>
              <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                <div className="h-full bg-red-400 rounded-full" style={{ width: `${(amount / maxCat) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {!hasFeature('barcode_scanner') && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-800">
          💡 Activez la fonctionnalité <strong>Scanner de code-barres</strong> (plan Pro) pour rechercher les produits instantanément.
        </div>
      )}
    </div>
  );
}
