'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, getToken } from '../../lib/api';
import { usePermissions } from '../components/usePermissions';
import Modal from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import EmptyState from '../components/EmptyState';

interface Customer {
  id: string;
  name: string;
  phone: string;
  note?: string;
}

export default function CustomersPage() {
  const router = useRouter();
  const { canWrite } = usePermissions();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState<Customer | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = () => {
    api.customers().then(setCustomers).catch(() => {}).finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!getToken()) { router.replace('/login'); return; }
    load();
  }, [router]);

  const openCreate = () => {
    setEditing(null);
    setName(''); setPhone(''); setNote('');
    setModalOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setName(c.name); setPhone(c.phone); setNote(c.note ?? '');
    setModalOpen(true);
  };

  const save = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      if (editing) {
        await api.updateCustomer(editing.id, { name, phone, note });
      } else {
        await api.createCustomer({ name, phone, note });
      }
      setModalOpen(false);
      load();
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await api.deleteCustomer(toDelete.id);
      setToDelete(null);
      load();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-opb-primary">Clients</h1>
        {canWrite && (
          <button onClick={openCreate} className="px-4 py-2 rounded-lg bg-opb-accent text-white font-medium text-sm hover:opacity-90 transition-opacity">
            + Nouveau client
          </button>
        )}
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 divide-y divide-gray-50">
        {loading && <div className="p-8 text-center text-gray-400">Chargement…</div>}
        {!loading && customers.length === 0 && (
          <EmptyState icon="👥" title="Aucun client" description="Ajoutez votre premier client pour suivre ses achats." />
        )}
        {customers.map((c) => (
          <div key={c.id} className="flex items-center gap-4 p-4 hover:bg-gray-50">
            <div className="w-10 h-10 rounded-full bg-opb-accent/10 flex items-center justify-center text-sm font-bold text-opb-accent">
              {c.name.charAt(0).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-medium text-opb-primary truncate">{c.name}</p>
              <p className="text-sm text-gray-400">{c.phone}</p>
            </div>
            {c.note && <p className="text-xs text-gray-400 max-w-48 truncate hidden md:block">{c.note}</p>}
            {canWrite && (
              <div className="flex gap-2 shrink-0">
                <button onClick={() => openEdit(c)} className="px-3 py-1.5 rounded-lg text-sm text-gray-600 bg-gray-100 hover:bg-gray-200">Modifier</button>
                <button onClick={() => setToDelete(c)} className="px-3 py-1.5 rounded-lg text-sm text-red-600 bg-red-50 hover:bg-red-100">Supprimer</button>
              </div>
            )}
          </div>
        ))}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Modifier le client' : 'Nouveau client'}
        footer={
          <>
            <button onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl text-sm font-medium text-gray-600 bg-gray-100 hover:bg-gray-200">Annuler</button>
            <button onClick={save} disabled={saving || !name.trim()} className="px-4 py-2 rounded-xl text-sm font-semibold text-white bg-opb-accent hover:opacity-90 disabled:opacity-50">
              {saving ? '…' : 'Enregistrer'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm text-gray-500 mb-1">Nom</label>
            <input value={name} onChange={(e) => setName(e.target.value)} className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent" placeholder="Nom du client" />
          </div>
          <div>
            <label className="block text-sm text-gray-500 mb-1">Téléphone</label>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent" placeholder="+243 …" />
          </div>
          <div>
            <label className="block text-sm text-gray-500 mb-1">Note</label>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent" placeholder="Note libre (dette, préférences…)" />
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!toDelete}
        title="Supprimer le client"
        message={`Voulez-vous vraiment supprimer « ${toDelete?.name} » ? Les ventes associées sont conservées.`}
        confirmLabel="Supprimer"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}
