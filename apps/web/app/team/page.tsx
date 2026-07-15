'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, getToken } from '../../lib/api';
import { usePermissions } from '../components/usePermissions';
import Modal from '../components/Modal';
import EmptyState from '../components/EmptyState';

interface TeamMember {
  id: string;
  name: string;
  phone: string;
  role: string;
  isActive: boolean;
  createdAt: string;
}

const ROLES = ['CAISSIER', 'MAGASINIER', 'LOGISTICIEN', 'COMPTABLE', 'GESTIONNAIRE'];

export default function TeamPage() {
  const router = useRouter();
  const { canWrite, role } = usePermissions();
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '', role: 'CAISSIER' });
  const [editing, setEditing] = useState<TeamMember | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!getToken()) { router.replace('/login'); return; }
    // Simulation RBAC côté client : Vendeur/Logisticien/Comptable n'accèdent pas à la gestion d'équipe.
    if (!canWrite) { router.replace('/dashboard'); return; }
    load();
  }, [router, canWrite]);

  const load = () => {
    api.team().then(setMembers).catch(() => {}).finally(() => setLoading(false));
  };

  const invite = async () => {
    setSaving(true); setError(null);
    try {
      await api.inviteTeamMember(form);
      setModalOpen(false);
      setForm({ name: '', phone: '', role: 'CAISSIER' });
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (m: TeamMember) => {
    try {
      await api.updateTeamMember(m.id, { isActive: !m.isActive });
      load();
    } catch (e) {
      alert((e as Error).message);
    }
  };

  const saveEdit = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await api.updateTeamMember(editing.id, { name: editing.name, role: editing.role });
      setEditing(null);
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    if (!confirm('Supprimer ce collaborateur ? Cette action est irréversible.')) return;
    try {
      await api.removeTeamMember(id);
      load();
    } catch (e) {
      alert((e as Error).message);
    }
  };

  if (loading) return <div className="p-6 text-gray-400">Chargement…</div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs text-gray-400 uppercase tracking-wider">Rôle simulé : {role}</p>
          <h1 className="text-2xl font-bold text-opb-primary">Équipe & RH</h1>
        </div>
        {canWrite && (
          <button onClick={() => setModalOpen(true)} className="px-4 py-2 rounded-lg bg-opb-accent text-white font-medium text-sm hover:opacity-90">
            + Inviter
          </button>
        )}
      </div>

      {!members.length && <EmptyState icon="👥" title="Aucun membre" description="Invitez votre premier collaborateur pour simuler la gestion d'équipe." />}

      <div className="grid gap-3">
        {members.map((m) => (
          <div key={m.id} className="bg-white rounded-xl p-4 shadow-sm border border-gray-100 flex items-center justify-between">
            <div>
              <p className="font-semibold text-opb-primary">{m.name} <span className="text-xs font-normal text-gray-400">({m.role})</span></p>
              <p className="text-sm text-gray-500">{m.phone}</p>
              <p className="text-xs mt-1 inline-flex items-center gap-1">
                <span className={`w-2 h-2 rounded-full ${m.isActive ? 'bg-emerald-500' : 'bg-red-500'}`} />
                {m.isActive ? 'Actif' : 'Suspendu'}
              </p>
            </div>
            <div className="flex gap-2">
              <button onClick={() => setEditing(m)} className="px-3 py-1.5 rounded-lg text-sm text-blue-600 bg-blue-50 hover:bg-blue-100">Modifier</button>
              <button onClick={() => toggleActive(m)} className={`px-3 py-1.5 rounded-lg text-sm ${m.isActive ? 'text-amber-600 bg-amber-50 hover:bg-amber-100' : 'text-emerald-600 bg-emerald-50 hover:bg-emerald-100'}`}>
                {m.isActive ? 'Suspendre' : 'Réactiver'}
              </button>
              <button onClick={() => remove(m.id)} className="px-3 py-1.5 rounded-lg text-sm text-red-600 bg-red-50 hover:bg-red-100">Supprimer</button>
            </div>
          </div>
        ))}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Inviter un collaborateur"
        footer={
          <>
            <button onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl text-sm font-medium text-gray-600 bg-gray-100 hover:bg-gray-200">Annuler</button>
            <button onClick={invite} disabled={saving || !form.name || !form.phone} className="px-4 py-2 rounded-xl text-sm font-semibold text-white bg-opb-accent hover:opacity-90 disabled:opacity-50">{saving ? '…' : 'Inviter'}</button>
          </>
        }
      >
        <div className="space-y-4">
          {error && <p className="text-sm text-red-500 bg-red-50 rounded-xl px-3 py-2">{error}</p>}
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Nom complet" className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent" />
          <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="Téléphone" className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent" />
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent">
            {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </div>
      </Modal>

      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        title="Modifier le collaborateur"
        footer={
          <>
            <button onClick={() => setEditing(null)} className="px-4 py-2 rounded-xl text-sm font-medium text-gray-600 bg-gray-100 hover:bg-gray-200">Annuler</button>
            <button onClick={saveEdit} disabled={saving} className="px-4 py-2 rounded-xl text-sm font-semibold text-white bg-opb-accent hover:opacity-90 disabled:opacity-50">{saving ? '…' : 'Enregistrer'}</button>
          </>
        }
      >
        {editing && (
          <div className="space-y-4">
            {error && <p className="text-sm text-red-500 bg-red-50 rounded-xl px-3 py-2">{error}</p>}
            <input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="Nom complet" className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent" />
            <select value={editing.role} onChange={(e) => setEditing({ ...editing, role: e.target.value })} className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent">
              {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>
        )}
      </Modal>
    </div>
  );
}
