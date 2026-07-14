'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, getToken, formatMoney } from '../../lib/api';
import { usePermissions } from '../components/usePermissions';
import Modal from '../components/Modal';
import EmptyState from '../components/EmptyState';

interface Expense {
  id: string;
  storeId: string;
  amountMinor: number;
  currency: string;
  category: string;
  description?: string | null;
  createdAt: string;
}

const CATEGORY_LABELS: Record<string, string> = {
  transport: 'Transport',
  loyer: 'Loyer',
  electricite: 'Électricité',
  salaires: 'Salaires',
  achat_marchandise: 'Achat marchandise',
  divers: 'Divers',
};

export default function ExpensesPage() {
  const router = useRouter();
  const { canManageAccounting, isComptable } = usePermissions();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [storeId, setStoreId] = useState('');
  const [amount, setAmount] = useState(0);
  const [currency, setCurrency] = useState('USD');
  const [category, setCategory] = useState('divers');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [validating, setValidating] = useState<string | null>(null);

  const load = () => {
    api.expenses().then(setExpenses).catch(() => {}).finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!getToken()) { router.replace('/login'); return; }
    load();
  }, [router]);

  const createExpense = async () => {
    if (!storeId.trim() || amount <= 0) { setError('Boutique et montant requis.'); return; }
    setSaving(true); setError(null);
    try {
      await api.createExpense({ storeId, amountMinor: amount, currency, category, description });
      setModalOpen(false);
      setAmount(0); setDescription('');
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally { setSaving(false); }
  };

  const validate = async (id: string) => {
    setValidating(id);
    try { await api.validateExpense(id); load(); } finally { setValidating(null); }
  };

  const total = expenses.reduce((sum, e) => sum + e.amountMinor, 0);
  const displayCurrency = expenses[0]?.currency ?? 'USD';

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-opb-primary">Dépenses</h1>
        {canManageAccounting && (
          <button onClick={() => setModalOpen(true)} className="px-4 py-2 rounded-lg bg-opb-accent text-white font-medium text-sm hover:opacity-90 transition-opacity">+ Nouvelle dépense</button>
        )}
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-5">
        <p className="text-xs text-gray-400 uppercase tracking-wider mb-1">Total des dépenses</p>
        <p className="text-2xl font-bold text-opb-primary">{formatMoney(total, displayCurrency)}</p>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 divide-y divide-gray-50">
        {loading && <div className="p-8 text-center text-gray-400">Chargement…</div>}
        {!loading && expenses.length === 0 && (
          <EmptyState icon="💰" title="Aucune dépense" description="Saisissez vos dépenses et dettes pour suivre votre rentabilité." />
        )}
        {expenses.map((e) => (
          <div key={e.id} className="flex items-center gap-4 p-4 hover:bg-gray-50">
            <div className="w-10 h-10 rounded-full bg-red-50 flex items-center justify-center text-sm font-bold text-red-500">
              {(CATEGORY_LABELS[e.category] ?? e.category).charAt(0)}
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-medium text-opb-primary">{CATEGORY_LABELS[e.category] ?? e.category}</p>
              <p className="text-sm text-gray-400">{e.description ?? `Boutique ${e.storeId.slice(0, 8)}`}</p>
            </div>
            <div className="text-right">
              <p className="font-semibold text-opb-primary">{formatMoney(e.amountMinor, e.currency)}</p>
              <p className="text-xs text-gray-400">{new Date(e.createdAt).toLocaleDateString('fr-FR')}</p>
            </div>
            {isComptable && (
              <button onClick={() => validate(e.id)} disabled={validating === e.id} className="px-3 py-1.5 rounded-lg text-sm text-emerald-600 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50">
                {validating === e.id ? '…' : 'Valider'}
              </button>
            )}
          </div>
        ))}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Nouvelle dépense"
        footer={
          <>
            <button onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl text-sm font-medium text-gray-600 bg-gray-100 hover:bg-gray-200">Annuler</button>
            <button onClick={createExpense} disabled={saving} className="px-4 py-2 rounded-xl text-sm font-semibold text-white bg-opb-accent hover:opacity-90 disabled:opacity-50">{saving ? '…' : 'Enregistrer'}</button>
          </>
        }
      >
        <div className="space-y-4">
          {error && <p className="text-sm text-red-500 bg-red-50 rounded-xl px-3 py-2">{error}</p>}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm text-gray-500 mb-1">Boutique (ID)</label>
              <input value={storeId} onChange={(e) => setStoreId(e.target.value)} className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent" placeholder="ID de la boutique" />
            </div>
            <div>
              <label className="block text-sm text-gray-500 mb-1">Montant (mineur)</label>
              <input type="number" min={1} value={amount} onChange={(e) => setAmount(parseInt(e.target.value) || 0)} className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm text-gray-500 mb-1">Catégorie</label>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent">
                {Object.entries(CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm text-gray-500 mb-1">Devise</label>
              <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent">
                <option value="USD">USD</option>
                <option value="CDF">CDF</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-sm text-gray-500 mb-1">Description</label>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent" placeholder="Note libre" />
          </div>
        </div>
      </Modal>
    </div>
  );
}
