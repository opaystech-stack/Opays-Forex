'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, getToken } from '../../lib/api';
import { usePermissions } from '../components/usePermissions';
import Modal from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import EmptyState from '../components/EmptyState';
import { formatMoney } from '../../lib/api';
import { bluetoothPrinter } from '../../lib/bluetooth-print';

interface Sale {
  id: string;
  totalMinor: number;
  currency: string;
  createdAt: string;
  customerId?: string | null;
}

interface ProductOption {
  id: string;
  name: string;
  sellingPriceMinor: number;
  currency: string;
}

export default function SalesPage() {
  const router = useRouter();
  const { canWrite } = usePermissions();
  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState('');
  const [qty, setQty] = useState(1);
  const [unitPrice, setUnitPrice] = useState(0);
  const [currency, setCurrency] = useState('USD');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toCancel, setToCancel] = useState<Sale | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const load = () => {
    api.sales().then(setSales).catch(() => {}).finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!getToken()) { router.replace('/login'); return; }
    load();
    api.products().then((p) => { setProducts(p); if (p[0]) { setSelectedProduct(p[0].id); setUnitPrice(p[0].sellingPriceMinor); setCurrency(p[0].currency); } }).catch(() => {});
  }, [router]);

  const onSelectProduct = (id: string) => {
    setSelectedProduct(id);
    const p = products.find((x) => x.id === id);
    if (p) { setUnitPrice(p.sellingPriceMinor); setCurrency(p.currency); }
  };

  const createSale = async () => {
    if (!selectedProduct || qty < 1) return;
    setSaving(true); setError(null);
    try {
      await api.createSale({
        lines: [{ productId: selectedProduct, quantity: qty, unitPriceMinor: unitPrice }],
        currency,
      });
      setModalOpen(false);
      setQty(1);
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const confirmCancel = async () => {
    if (!toCancel) return;
    setCancelling(true);
    try {
      await api.deleteSale(toCancel.id);
      setToCancel(null);
      load();
    } finally {
      setCancelling(false);
    }
  };

  const printSale = async (sale: Sale) => {
    try {
      if (!bluetoothPrinter.isConnected()) {
        await bluetoothPrinter.connect();
      }
      await bluetoothPrinter.printReceipt({
        title: 'REÇU',
        header: [
          `OpaysBiz - ${sale.id.slice(0, 8)}`,
          new Date(sale.createdAt).toLocaleString('fr-FR'),
        ],
        lines: [{ label: 'Vente', value: formatMoney(sale.totalMinor, sale.currency), bold: true }],
        total: formatMoney(sale.totalMinor, sale.currency),
        footer: ['Merci de votre confiance !'],
      });
    } catch (e) {
      alert((e as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-opb-primary">Ventes</h1>
        {canWrite && (
          <button onClick={() => setModalOpen(true)} className="px-4 py-2 rounded-lg bg-opb-accent text-white font-medium text-sm hover:opacity-90 transition-opacity">
            + Nouvelle vente
          </button>
        )}
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50">
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Date</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">ID</th>
              <th className="text-right px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Montant</th>
              {canWrite && <th className="text-right px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={canWrite ? 4 : 3} className="px-4 py-8 text-center text-gray-400">Chargement…</td></tr>}
            {!loading && sales.length === 0 && (
              <tr><td colSpan={canWrite ? 4 : 3}><EmptyState icon="🛒" title="Aucune vente" description="Enregistrez votre première vente pour suivre votre chiffre d'affaires." /></td></tr>
            )}
            {sales.map((s) => (
              <tr key={s.id} className="border-b border-gray-50 last:border-0 hover:bg-gray-50">
                <td className="px-4 py-3 text-sm text-gray-600">{new Date(s.createdAt).toLocaleString('fr-FR')}</td>
                <td className="px-4 py-3 text-sm text-gray-600 font-mono">{s.id.slice(0, 8)}</td>
                <td className="px-4 py-3 text-sm text-right font-semibold text-opb-primary">{formatMoney(s.totalMinor, s.currency)}</td>
                {canWrite && (
                  <td className="px-4 py-3 text-right">
                    <div className="flex gap-2 justify-end">
                      <button onClick={() => printSale(s)} className="px-3 py-1.5 rounded-lg text-sm text-blue-600 bg-blue-50 hover:bg-blue-100">Imprimer 🖨️</button>
                      <button onClick={() => setToCancel(s)} className="px-3 py-1.5 rounded-lg text-sm text-red-600 bg-red-50 hover:bg-red-100">Annuler</button>
                    </div>
                  </td>
                )}
                {!canWrite && (
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => printSale(s)} className="px-3 py-1.5 rounded-lg text-sm text-blue-600 bg-blue-50 hover:bg-blue-100">Imprimer 🖨️</button>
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
        title="Nouvelle vente"
        footer={
          <>
            <button onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl text-sm font-medium text-gray-600 bg-gray-100 hover:bg-gray-200">Annuler</button>
            <button onClick={createSale} disabled={saving || !selectedProduct} className="px-4 py-2 rounded-xl text-sm font-semibold text-white bg-opb-accent hover:opacity-90 disabled:opacity-50">
              {saving ? '…' : 'Enregistrer la vente'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {error && <p className="text-sm text-red-500 bg-red-50 rounded-xl px-3 py-2">{error}</p>}
          <div>
            <label className="block text-sm text-gray-500 mb-1">Produit</label>
            <select value={selectedProduct} onChange={(e) => onSelectProduct(e.target.value)} className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent">
              {products.map((p) => (
                <option key={p.id} value={p.id}>{p.name} — {formatMoney(p.sellingPriceMinor, p.currency)}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm text-gray-500 mb-1">Quantité</label>
              <input type="number" min={1} value={qty} onChange={(e) => setQty(Math.max(1, parseInt(e.target.value) || 1))} className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent" />
            </div>
            <div>
              <label className="block text-sm text-gray-500 mb-1">Prix unitaire (mineur)</label>
              <input type="number" min={0} value={unitPrice} onChange={(e) => setUnitPrice(parseInt(e.target.value) || 0)} className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent" />
            </div>
          </div>
          <p className="text-sm text-gray-500">Total : <strong className="text-opb-primary">{formatMoney(qty * unitPrice, currency)}</strong></p>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!toCancel}
        title="Annuler la vente"
        message={`Voulez-vous vraiment annuler la vente « ${toCancel?.id.slice(0, 8)} » d'un montant de ${toCancel ? formatMoney(toCancel.totalMinor, toCancel.currency) : ''} ? Le stock sera automatiquement restitué.`}
        confirmLabel="Annuler la vente"
        loading={cancelling}
        onConfirm={confirmCancel}
        onCancel={() => setToCancel(null)}
      />
    </div>
  );
}
