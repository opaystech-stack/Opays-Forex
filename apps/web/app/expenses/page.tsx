'use client';

import { useRouter } from 'next/navigation';
import { getToken } from '../../lib/api';

export default function ExpensesPage() {
  const router = useRouter();
  if (typeof window !== 'undefined' && !getToken()) { router.replace('/login'); return null; }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-opb-primary">Dépenses</h1>
        <button className="px-4 py-2 rounded-lg bg-opb-accent text-white font-medium text-sm hover:opacity-90 transition-opacity">
          + Nouvelle dépense
        </button>
      </div>
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-8 text-center text-gray-400">
        <p>Aucune dépense enregistrée pour le moment.</p>
        <p className="text-sm mt-1">Les dépenses saisies depuis le mobile s'afficheront ici.</p>
      </div>
    </div>
  );
}