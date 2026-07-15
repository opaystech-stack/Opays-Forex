'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, formatMoney, getToken } from '../../lib/api';
import { usePermissions } from '../components/usePermissions';
import Modal from '../components/Modal';
import EmptyState from '../components/EmptyState';

interface Store {
  id: string;
  name: string;
  location?: string | null;
}

interface Product {
  id: string;
  name: string;
  sellingPriceMinor: number;
  currency: string;
}

interface Transfer {
  id: string;
  productId: string;
  fromStoreId: string;
  toStoreId: string;
  quantity: number;
  status: string;
  unitCostMinor?: number | null;
  createdAt: string;
}

const STATUS_LABEL: Record<string, string> = {
  PENDING: 'En attente',
  IN_TRANSIT: 'Expédié',
  RECEIVED: 'Réceptionné',
  CANCELLED: 'Annulé',
};

const STATUS_COLOR: Record<string, string> = {
  PENDING: 'bg-amber-100 text-amber-700',
  IN_TRANSIT: 'bg-blue-100 text-blue-700',
  RECEIVED: 'bg-emerald-100 text-emerald-700',
  CANCELLED: 'bg-gray-100 text-gray-600',
};

export default function LogisticsPage() {
  const router = useRouter();
  const { role, can } = usePermissions();
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ productId: '', fromStoreId: '', toStoreId: '', quantity: 1 });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!getToken()) { router.replace('/login'); return; }
    // Logisticien / Gérant / Propriétaire autorisés ; autres redirigés.
    if (!can('LOGISTICIEN', 'GESTIONNAIRE', 'PROPRIETAIRE')) {
      router.replace('/dashboard');
      return;
    }
    load();
    api.stores().then(setStores).catch(() => {});
    api.products().then(setProducts).catch(() => {});
  }, [router, can]);

  const load = () => {
    api.transfers().then(setTransfers).catch(() => {}).finally(() => setLoading(false));
  };

  const create = async () => {
    setSaving(true); setError(null);
    try {
      await api.createTransfer(form);
      setModalOpen(false);
      setForm({ productId: '', fromStoreId: '', toStoreId: '', quantity: 1 });
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const action = async (id: string, fn: (id: string) => Promise<unknown>, label: string) => {
    try {
      await fn(id);
      load();
    } catch (e) {
      alert(`${label} : ${(e as Error).message}`);
    }
  };

  const storeName = (id: string) => stores.find((s) => s.id === id)?.name ?? id.slice(0, 8);
  const productName = (id: string) => products.find((p) => p.id === id)?.name ?? id.slice(0, 8);

  if (loading) return <div className="p-6 text-gray-400">Chargement…</div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs text-gray-400 uppercase tracking-wider">Rôle simulé : {role}</p>
          <h1 className="text-2xl font-bold text-opb-primary">Logistique — Transferts inter-boutiques</h1>
        </div>
        <button onClick={() => setModalOpen(true)} className="px-4 py-2 rounded-lg bg-opb-accent text-white font-medium text-sm hover:opacity-90">
          + Nouveau transfert
        </button>
      </div>

      {!transfers.length && <EmptyState icon="🚚" title="Aucun transfert" description="Créez un transfert de stock entre deux boutiques pour simuler la logistique." />}

      <div className="grid gap-3">
        {transfers.map((t) => (
          <div key={t.id} className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <span className={`px-2 py-1 rounded-lg text-xs font-semibold ${STATUS_COLOR[t.status] ?? 'bg-gray-100 text-gray-600'}`}>
                  {STATUS_LABEL[t.status] ?? t.status}
                </span>
                <span className="text-sm text-gray-500">#{t.id.slice(0, 8)}</span>
              </div>
              <span className="text-sm text-gray-400">{new Date(t.createdAt).toLocaleString('fr-FR')}</span>
            </div>
            <p className="font-medium text-opb-primary">{productName(t.productId)} — {t.quantity} unité(s)</p>
            <p className="text-sm text-gray-500">{storeName(t.fromStoreId)} → {storeName(t.toStoreId)}</p>
            {t.unitCostMinor != null && <p className="text-xs text-gray-400 mt-1">Coût unitaire : {formatMoney(t.unitCostMinor, 'USD')}</p>}

            <div className="flex gap-2 mt-3">
              {t.status === 'PENDING' && (
                <>
                  <button onClick={() => action(t.id, api.shipTransfer, 'Expédition')} className="px-3 py-1.5 rounded-lg text-sm text-blue-600 bg-blue-50 hover:bg-blue-100">Expédier</button>
                  <button onClick={() => action(t.id, api.cancelTransfer, 'Annulation')} className="px-3 py-1.5 rounded-lg text-sm text-red-600 bg-red-50 hover:bg-red-100">Annuler</button>
                </>
              )}
              {t.status === 'IN_TRANSIT' && (
                <>
                  <button onClick={() => action(t.id, api.receiveTransfer, 'Réception')} className="px-3 py-1.5 rounded-lg text-sm text-emerald-600 bg-emerald-50 hover:bg-emerald-100">Réceptionner</button>
                  <button onClick={() => action(t.id, api.cancelTransfer, 'Annulation')} className="px-3 py-1.5 rounded-lg text-sm text-red-600 bg-red-50 hover:bg-red-100">Annuler</button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Nouveau transfert"
        footer={
          <>
            <button onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl text-sm font-medium text-gray-600 bg-gray-100 hover:bg-gray-200">Annuler</button>
            <button onClick={create} disabled={saving || !form.productId || !form.fromStoreId || !form.toStoreId || form.quantity < 1} className="px-4 py-2 rounded-xl text-sm font-semibold text-white bg-opb-accent hover:opacity-90 disabled:opacity-50">{saving ? '…' : 'Créer'}</button>
          </>
        }
      >
        <div className="space-y-4">
          {error && <p className="text-sm text-red-500 bg-red-50 rounded-xl px-3 py-2">{error}</p>}
          <div>
            <label className="block text-sm text-gray-500 mb-1">Produit</label>
            <select value={form.productId} onChange={(e) => setForm({ ...form, productId: e.target.value })} className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent">
              <option value="">— Choisir un produit —</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm text-gray-500 mb-1">Source</label>
              <select value={form.fromStoreId} onChange={(e) => setForm({ ...form, fromStoreId: e.target.value })} className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent">
                <option value="">— Magasin —</option>
                {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm text-gray-500 mb-1">Destination</label>
              <select value={form.toStoreId} onChange={(e) => setForm({ ...form, toStoreId: e.target.value })} className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent">
                <option value="">— Magasin —</option>
                {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-sm text-gray-500 mb-1">Quantité</label>
            <input type="number" min={1} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: Math.max(1, parseInt(e.target.value) || 1) })} className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent" />
          </div>
        </div>
      </Modal>
    </div>
  );
}
