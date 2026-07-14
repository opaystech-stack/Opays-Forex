'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, getToken, formatMoney } from '../../lib/api';
import { usePermissions } from '../components/usePermissions';
import Modal from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import EmptyState from '../components/EmptyState';

interface Product {
  id: string;
  name: string;
  sku?: string;
  sellingPriceMinor: number;
  currency: string;
  lowStockThreshold?: number;
}

interface Movement {
  id: string;
  productId: string;
  type: string;
  quantity: number;
  unitCostMinor?: number | null;
  reason?: string | null;
  createdAt: string;
}

const TYPE_LABEL: Record<string, string> = { IN: 'Entrée', OUT: 'Sortie', ADJUSTMENT: 'Ajustement' };
const TYPE_COLOR: Record<string, string> = { IN: 'text-emerald-600 bg-emerald-50', OUT: 'text-red-600 bg-red-50', ADJUSTMENT: 'text-amber-600 bg-amber-50' };

export default function InventoryPage() {
  const router = useRouter();
  const { canWrite } = usePermissions();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [price, setPrice] = useState(0);
  const [currency, setCurrency] = useState('USD');
  const [threshold, setThreshold] = useState(0);
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState(false);
  // Timeline des mouvements
  const [movements, setMovements] = useState<Movement[]>([]);
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [timelineProduct, setTimelineProduct] = useState<Product | null>(null);

  const load = () => {
    api.products().then(setProducts).catch(() => {}).finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!getToken()) { router.replace('/login'); return; }
    load();
  }, [router]);

  const openCreate = () => {
    setEditing(null); setName(''); setSku(''); setPrice(0); setCurrency('USD'); setThreshold(0);
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p); setName(p.name); setSku(p.sku ?? ''); setPrice(p.sellingPriceMinor); setCurrency(p.currency); setThreshold(p.lowStockThreshold ?? 0);
    setModalOpen(true);
  };

  const save = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      const body = { name, sku: sku || undefined, sellingPriceMinor: price, currency, lowStockThreshold: threshold };
      if (editing) await api.updateProduct(editing.id, body);
      else await api.createProduct(body);
      setModalOpen(false);
      load();
    } finally { setSaving(false); }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try { await api.deleteProduct(toDelete.id); setToDelete(null); load(); } finally { setDeleting(false); }
  };

  const openTimeline = async (p: Product) => {
    setTimelineProduct(p);
    setTimelineOpen(true);
    try {
      const m = await api.stockMovements(p.id);
      setMovements(m);
    } catch { setMovements([]); }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-opb-primary">Inventaire</h1>
        {canWrite && (
          <button onClick={openCreate} className="px-4 py-2 rounded-lg bg-opb-accent text-white font-medium text-sm hover:opacity-90 transition-opacity">+ Nouveau produit</button>
        )}
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50">
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Produit</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">SKU</th>
              <th className="text-right px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Prix de vente</th>
              <th className="text-center px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Seuil alerte</th>
              {canWrite && <th className="text-right px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={canWrite ? 5 : 4} className="px-4 py-8 text-center text-gray-400">Chargement…</td></tr>}
            {!loading && products.length === 0 && (
              <tr><td colSpan={canWrite ? 5 : 4}><EmptyState icon="📦" title="Aucun produit" description="Ajoutez vos produits pour suivre le stock et les mouvements." /></td></tr>
            )}
            {products.map((p) => (
              <tr key={p.id} className="border-b border-gray-50 last:border-0 hover:bg-gray-50">
                <td className="px-4 py-3 text-sm font-medium text-opb-primary">{p.name}</td>
                <td className="px-4 py-3 text-sm text-gray-400 font-mono">{p.sku}</td>
                <td className="px-4 py-3 text-sm text-right text-gray-700">{formatMoney(p.sellingPriceMinor, p.currency)}</td>
                <td className="px-4 py-3 text-sm text-center">{(p.lowStockThreshold ?? 0) > 0 ? <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 text-xs">{p.lowStockThreshold}</span> : '—'}</td>
                {canWrite && (
                  <td className="px-4 py-3 text-right">
                    <div className="flex gap-2 justify-end">
                      <button onClick={() => openTimeline(p)} className="px-3 py-1.5 rounded-lg text-sm text-gray-600 bg-gray-100 hover:bg-gray-200">Mouvements</button>
                      <button onClick={() => openEdit(p)} className="px-3 py-1.5 rounded-lg text-sm text-gray-600 bg-gray-100 hover:bg-gray-200">Modifier</button>
                      <button onClick={() => setToDelete(p)} className="px-3 py-1.5 rounded-lg text-sm text-red-600 bg-red-50 hover:bg-red-100">Supprimer</button>
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Modifier le produit' : 'Nouveau produit'}
        footer={
          <>
            <button onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl text-sm font-medium text-gray-600 bg-gray-100 hover:bg-gray-200">Annuler</button>
            <button onClick={save} disabled={saving || !name.trim()} className="px-4 py-2 rounded-xl text-sm font-semibold text-white bg-opb-accent hover:opacity-90 disabled:opacity-50">{saving ? '…' : 'Enregistrer'}</button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm text-gray-500 mb-1">Nom</label>
            <input value={name} onChange={(e) => setName(e.target.value)} className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent" placeholder="Nom du produit" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm text-gray-500 mb-1">SKU</label>
              <input value={sku} onChange={(e) => setSku(e.target.value)} className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent" placeholder="CODE-123" />
            </div>
            <div>
              <label className="block text-sm text-gray-500 mb-1">Seuil alerte</label>
              <input type="number" min={0} value={threshold} onChange={(e) => setThreshold(parseInt(e.target.value) || 0)} className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm text-gray-500 mb-1">Prix de vente (mineur)</label>
              <input type="number" min={0} value={price} onChange={(e) => setPrice(parseInt(e.target.value) || 0)} className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent" />
            </div>
            <div>
              <label className="block text-sm text-gray-500 mb-1">Devise</label>
              <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent">
                <option value="USD">USD</option>
                <option value="CDF">CDF</option>
              </select>
            </div>
          </div>
        </div>
      </Modal>

      <Modal open={timelineOpen} onClose={() => setTimelineOpen(false)} title={`Mouvements — ${timelineProduct?.name ?? ''}`} size="lg">
        <div className="space-y-3 max-h-96 overflow-y-auto">
          {movements.length === 0 && <p className="text-center text-gray-400 py-8">Aucun mouvement de stock pour ce produit.</p>}
          {movements.map((m) => (
            <div key={m.id} className="flex items-start gap-3 p-3 rounded-xl bg-gray-50">
              <span className={`px-2 py-1 rounded-full text-xs font-semibold ${TYPE_COLOR[m.type] ?? 'bg-gray-100 text-gray-600'}`}>{TYPE_LABEL[m.type] ?? m.type}</span>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-opb-primary font-medium">{m.quantity > 0 ? '+' : ''}{m.quantity} unité(s)</p>
                {m.reason && <p className="text-xs text-gray-400 truncate">{m.reason}</p>}
              </div>
              <span className="text-xs text-gray-400 whitespace-nowrap">{new Date(m.createdAt).toLocaleString('fr-FR')}</span>
            </div>
          ))}
        </div>
      </Modal>

      <ConfirmDialog
        open={!!toDelete}
        title="Supprimer le produit"
        message={`Voulez-vous vraiment supprimer « ${toDelete?.name} » ? Cette action est irréversible.`}
        confirmLabel="Supprimer"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}
